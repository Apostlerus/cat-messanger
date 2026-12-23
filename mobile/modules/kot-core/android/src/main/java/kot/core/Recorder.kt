package kot.core

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaCodecList
import android.media.MediaFormat
import android.media.MediaRecorder
import android.os.Bundle
import android.util.Base64
import android.util.Log
import io.github.jaredmdobson.concentus.OpusApplication
import io.github.jaredmdobson.concentus.OpusEncoder
import java.nio.ByteOrder
import java.util.Collections
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import org.json.JSONArray
import org.json.JSONObject

/**
 * Запись голосового: микрофон -> Opus -> WebM, всё в памяти. Заодно считается полоска громкости: её видят сразу, ещё
 * до того, как запись скачается. Одна запись за раз.
 *
 * Запись сама останавливается (held), когда свернули Kot, позвонили или прошло пятнадцать минут. Записанное при этом
 * цело: отправить его или нет, решает человек.
 */
internal object Recorder {
  private const val RATE = WebM.RATE
  /** 20 миллисекунд: столько звука в одном кадре Opus. */
  private const val FRAME = RATE / 50
  /** Громкость меряем чаще, по пять миллисекунд: у коротких записей долей полоски больше, чем кадров. */
  private const val BLOCK = RATE / 200
  private const val MAX_SAMPLES = 15L * 60 * RATE
  private const val BIT_RATE = 32000
  private const val MAX_BARS = 100
  private const val MIN_BARS = 24

  private interface Source {
    /** Заполняет буфер целиком; false — звука больше нет. */
    fun read(to: ShortArray): Boolean
    fun close()
  }

  private class Take(val source: Source, val focus: AudioFocusRequest) {
    val frames: MutableList<Frame> = Collections.synchronizedList(ArrayList())
    val power = ArrayList<Float>()
    @Volatile var samples = 0L
    @Volatile var level = 0f
    @Volatile var stopping = false
    var failed: Exception? = null
    lateinit var thread: Thread
  }

  private var take: Take? = null

  @Synchronized
  fun start(context: Context) {
    cancel(context)
    val tone = Testing.options(context)?.optInt("tone", 0) ?: 0
    val source = if (tone > 0) tone(tone) else microphone()
    val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    // Музыка и видео на время записи замолкают. Звук забрали у нас (позвонили) — запись останавливается
    val focus =
      AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes).setOnAudioFocusChangeListener { if (it < 0) hold() }.build()
    context.getSystemService(AudioManager::class.java).requestAudioFocus(focus)
    val now = Take(source, focus)
    take = now
    now.thread = thread(name = "kot-voice") {
      try {
        run(now)
      } catch (err: Exception) {
        Log.e("Kot", "запись прервалась", err)
        now.failed = err
      } finally {
        now.stopping = true
        now.level = 0f
        source.close()
      }
    }
  }

  // Разрешение спрашивает окно, до начала записи
  @SuppressLint("MissingPermission")
  private fun microphone(): Source {
    val size = max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE)
    val record = AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size)
    if (record.state != AudioRecord.STATE_INITIALIZED) {
      record.release()
      throw IllegalStateException(Words.say("Микрофон недоступен", "The microphone is not available"))
    }
    record.startRecording()
    if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
      record.release()
      throw IllegalStateException(Words.say("Микрофон занят другой программой", "Another app is using the microphone"))
    }
    return object : Source {
      override fun read(to: ShortArray): Boolean {
        var at = 0
        while (at < to.size) {
          val count = record.read(to, at, to.size - at)
          if (count <= 0) return false
          at += count
        }
        return true
      }

      override fun close() = record.release()
    }
  }

  /** Для проверок: ровный тон с той же скоростью, с какой говорит микрофон. Настоящий микрофон не включается. */
  private fun tone(frequency: Int): Source =
    object : Source {
      private var at = 0L
      private val from = System.nanoTime()

      override fun read(to: ShortArray): Boolean {
        for (i in to.indices) to[i] = (sin(2 * PI * frequency * at++ / RATE) * 12000).roundToInt().toShort()
        val ahead = at * 1000 / RATE - (System.nanoTime() - from) / 1_000_000
        if (ahead > 0) Thread.sleep(ahead)
        return true
      }

      override fun close() {}
    }

  private fun run(take: Take) {
    var encoded = 0L
    val encoder =
      encoder { data ->
        take.frames.add(Frame(encoded * 1000 / RATE, data))
        encoded += WebM.lengthOf(data)
      }
    try {
      val pcm = ShortArray(FRAME)
      while (!take.stopping && take.samples < MAX_SAMPLES && take.source.read(pcm)) {
        measure(take, pcm)
        encoder.encode(pcm)
        take.samples += FRAME
      }
      encoder.finish()
    } finally {
      encoder.close()
    }
  }

  /** Сжимает звук в Opus, кадр за кадром; готовое отдаёт сам, иногда с опозданием. */
  private interface Encoder {
    fun encode(pcm: ShortArray)
    /** Звука больше не будет: отдать, что осталось. */
    fun finish()
    fun close()
  }

  /** Кодировщик телефона, а если такого нет — свой. Не оказалось его в эмуляторе с Android 10, может не быть и на телефонах. */
  private fun encoder(ready: (ByteArray) -> Unit): Encoder {
    val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_OPUS, RATE, 1)
    if (MediaCodecList(MediaCodecList.REGULAR_CODECS).findEncoderForFormat(format) == null) return plainEncoder(ready)
    format.setInteger(MediaFormat.KEY_BIT_RATE, BIT_RATE)
    format.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, FRAME * 2)
    return systemEncoder(format, ready)
  }

  private fun plainEncoder(ready: (ByteArray) -> Unit): Encoder {
    val opus = OpusEncoder(RATE, 1, OpusApplication.OPUS_APPLICATION_VOIP)
    opus.setBitrate(BIT_RATE)
    val out = ByteArray(1500)
    return object : Encoder {
      override fun encode(pcm: ShortArray) = ready(out.copyOf(opus.encode(pcm, 0, FRAME, out, 0, out.size)))
      override fun finish() {}
      override fun close() {}
    }
  }

  private fun systemEncoder(format: MediaFormat, ready: (ByteArray) -> Unit): Encoder {
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_OPUS)
    try {
      codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      codec.start()
    } catch (err: Exception) {
      codec.release()
      throw err
    }
    return object : Encoder {
      private val info = MediaCodec.BufferInfo()
      private var samples = 0L

      override fun encode(pcm: ShortArray) {
        feed { index ->
          codec.getInputBuffer(index)!!.order(ByteOrder.nativeOrder()).asShortBuffer().put(pcm)
          codec.queueInputBuffer(index, 0, pcm.size * 2, samples * 1_000_000 / RATE, 0)
        }
        samples += pcm.size
        drain(0)
      }

      override fun finish() {
        feed { index -> codec.queueInputBuffer(index, 0, 0, samples * 1_000_000 / RATE, MediaCodec.BUFFER_FLAG_END_OF_STREAM) }
        drain(500_000)
        codec.stop()
      }

      override fun close() = codec.release()

      private fun feed(fill: (index: Int) -> Unit) {
        while (true) {
          val index = codec.dequeueInputBuffer(10_000)
          if (index >= 0) return fill(index)
          drain(0)
        }
      }

      private fun drain(wait: Long) {
        while (true) {
          val index = codec.dequeueOutputBuffer(info, wait)
          if (index == MediaCodec.INFO_TRY_AGAIN_LATER) return
          if (index < 0) continue
          if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
            val data = ByteArray(info.size)
            val buffer = codec.getOutputBuffer(index)!!
            buffer.position(info.offset)
            buffer.get(data)
            ready(data)
          }
          codec.releaseOutputBuffer(index, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
        }
      }
    }
  }

  private fun measure(take: Take, pcm: ShortArray) {
    var whole = 0.0
    for (from in 0 until FRAME step BLOCK) {
      var sum = 0.0
      for (i in from until from + BLOCK) (pcm[i] / 32768.0).let { sum += it * it }
      synchronized(take.power) { take.power.add((sum / BLOCK).toFloat()) }
      whole += sum
    }
    take.level = min(1.0, sqrt(whole / FRAME) * 4).toFloat()
  }

  /** Для окна: сколько записано, громкость сейчас и не остановилась ли запись сама. */
  @Synchronized
  fun state(): Bundle {
    val now = take
    return Bundle().apply {
      putDouble("elapsed", if (now == null) 0.0 else now.samples * 1000.0 / RATE)
      putDouble("level", now?.level?.toDouble() ?: 0.0)
      putBoolean("held", now == null || now.stopping)
    }
  }

  /** Остановиться, записанное оставить. */
  fun hold() {
    take?.stopping = true
  }

  /** Записанное — готовым сообщением: { data, mime, duration, wave }. */
  @Synchronized
  fun finish(context: Context): JSONObject {
    val now = checkNotNull(end(context)) { Words.say("Запись не идёт", "Nothing is being recorded") }
    val frames = synchronized(now.frames) { now.frames.toList() }
    now.failed?.let { if (frames.isEmpty()) throw it }
    val duration = now.samples * 1000 / RATE
    val bytes = WebM.write(WebM.head(1), 1, frames, duration)
    return JSONObject().put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)).put("mime", "audio/webm").put("duration", duration).put("wave", JSONArray(wave(now.power, duration)))
  }

  @Synchronized
  fun cancel(context: Context) {
    end(context)
  }

  private fun end(context: Context): Take? {
    val now = take ?: return null
    now.stopping = true
    now.thread.join(3000)
    context.getSystemService(AudioManager::class.java).abandonAudioFocusRequest(now.focus)
    take = null
    return now
  }

  /** Громкость по долям записи, от 0 до 31 относительно самой громкой: как у компьютера (features/record-voice/lib/wave.ts). */
  private fun wave(power: List<Float>, duration: Long): List<Int> {
    val bars = max(MIN_BARS, min(MAX_BARS, (duration / 150.0).roundToInt()))
    val step = max(1, power.size / bars)
    val levels = (0 until bars).map { bar -> power.subList(min(power.size, bar * step), min(power.size, (bar + 1) * step)).let { if (it.isEmpty()) 0.0 else sqrt(it.average()) } }
    val loudest = max(levels.max(), 1e-6)
    return levels.map { (it / loudest * 31).roundToInt() }
  }
}
