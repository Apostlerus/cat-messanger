package kot.core

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.util.Log
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sin

/**
 * Сводит голоса группового звонка, который держит телефон: каждому участнику — наш микрофон и все остальные, кроме него
 * самого, иначе он слышал бы себя с опозданием. Заодно смотрит, кто говорит. То же, что voiceMixer.ts на компьютере.
 *
 * Микрофон здесь свой, один на всех: у каждого соединения собственный звуковой модуль WebRTC, а открыть микрофон
 * несколько раз сразу Android не даёт. Самих участников проигрывают их соединения.
 *
 * tone — для проверок: ровный тон вместо микрофона, настоящий при этом не включается.
 */
internal class CallMixer(private val tone: Int, private val onSound: (heard: Boolean) -> Unit, private val onSpeaking: (lines: List<Int>, own: Boolean) -> Unit) {
  private class Voice {
    /** Что пришло от человека и ещё не ушло другим. Больше трёх кусков не копим: лишнее стало бы задержкой. */
    val heard = ArrayBlockingQueue<ShortArray>(3)
    /** Что ему слать. */
    val out = ArrayBlockingQueue<ShortArray>(3)
    @Volatile var loudAt = 0L
    /** Сколько кусков пришло: нужно замерам. */
    @Volatile var count = 0
  }

  private val voices = ConcurrentHashMap<Int, Voice>()
  @Volatile private var muted = false
  @Volatile private var closed = false
  private var ownLoudAt = 0L
  private var told: Pair<List<Int>, Boolean>? = null
  private val worker = thread(name = "kot-mixer") { run() }

  fun add(line: Int) {
    voices[line] = Voice()
  }

  fun remove(line: Int) {
    voices.remove(line)
  }

  fun mute(on: Boolean) {
    muted = on
  }

  fun count(line: Int) = voices[line]?.count ?: 0

  fun close() {
    closed = true
    worker.join(500)
  }

  /** Пришли 10 миллисекунд голоса собеседника. */
  fun heard(line: Int, data: ByteBuffer, rate: Int, channels: Int, frames: Int) {
    val voice = voices[line] ?: return
    val from = data.duplicate().order(ByteOrder.nativeOrder()).asShortBuffer()
    // WebRTC отдаёт звук с той скоростью, с какой его играет. Скорость другая — берём ближайшие отсчёты
    val piece = ShortArray(FRAME) { from.get((it.toLong() * frames / FRAME).toInt() * channels) }
    voice.count++
    if (loud(piece)) voice.loudAt = System.currentTimeMillis()
    while (!voice.heard.offer(piece)) voice.heard.poll()
  }

  /** Заполняет буфер тем, что слать этому собеседнику. Ждёт, пока наберётся: этим же задаётся и ход времени. */
  fun fill(line: Int, to: ByteBuffer, rate: Int, channels: Int) {
    val piece = voices[line]?.out?.poll(WAIT, TimeUnit.MILLISECONDS)
    val out = to.duplicate().order(ByteOrder.nativeOrder())
    out.clear()
    val samples = out.asShortBuffer()
    val frames = samples.capacity() / channels
    for (i in 0 until frames) {
      val sample = if (piece == null) 0 else piece[(i.toLong() * FRAME / frames).toInt()]
      for (channel in 0 until channels) samples.put(i * channels + channel, sample)
    }
  }

  private fun run() {
    android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_AUDIO)
    val source = if (tone > 0) Tone(tone) else open()
    val own = ShortArray(FRAME)
    try {
      while (!closed) {
        if (source == null) Thread.sleep(10) else if (!source.read(own)) own.fill(0)
        if (tone == 0) onSound(own.any { it.toInt() != 0 })
        if (muted) own.fill(0)
        if (loud(own)) ownLoudAt = System.currentTimeMillis()
        mix(own)
        tell()
      }
    } finally {
      source?.close()
    }
  }

  private fun mix(own: ShortArray) {
    val now = voices.entries.map { (line, voice) -> Triple(line, voice, voice.heard.poll()) }
    val sum = IntArray(FRAME) { own[it].toInt() }
    for ((_, _, piece) in now) if (piece != null) for (i in 0 until FRAME) sum[i] += piece[i]
    for ((_, voice, piece) in now) {
      val out = ShortArray(FRAME) { i -> (sum[i] - (piece?.get(i) ?: 0)).coerceIn(-32768, 32767).toShort() }
      while (!voice.out.offer(out)) voice.out.poll()
    }
  }

  private fun tell() {
    val now = System.currentTimeMillis()
    val speaking = voices.entries.filter { now - it.value.loudAt < PAUSE }.map { it.key }.sorted() to (now - ownLoudAt < PAUSE)
    if (speaking == told) return
    told = speaking
    onSpeaking(speaking.first, speaking.second)
  }

  private fun loud(piece: ShortArray) = piece.any { abs(it.toInt()) > SPEECH }

  private interface Source {
    fun read(to: ShortArray): Boolean
    fun close()
  }

  // Разрешение спрашивает окно, до начала звонка
  @SuppressLint("MissingPermission")
  private fun open(): Source? {
    val size = max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), FRAME * 4)
    val record = AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size)
    if (record.state != AudioRecord.STATE_INITIALIZED) {
      Log.w("Kot", "звонок: микрофон не открылся")
      record.release()
      return null
    }
    val echo = if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(record.audioSessionId)?.apply { enabled = true } else null
    val noise = if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(record.audioSessionId)?.apply { enabled = true } else null
    record.startRecording()
    return object : Source {
      override fun read(to: ShortArray): Boolean {
        var at = 0
        while (at < to.size) {
          val count = record.read(to, at, to.size - at)
          // Микрофон отобрали: дальше идёт тишина, но с той же скоростью
          if (count <= 0) {
            Thread.sleep(10)
            return false
          }
          at += count
        }
        return true
      }

      override fun close() {
        echo?.release()
        noise?.release()
        record.release()
      }
    }
  }

  private class Tone(private val frequency: Int) : Source {
    private var at = 0L
    private val from = System.nanoTime()

    override fun read(to: ShortArray): Boolean {
      for (i in to.indices) to[i] = (sin(2 * PI * frequency * at++ / RATE) * 8000).toInt().toShort()
      val ahead = at * 1000 / RATE - (System.nanoTime() - from) / 1_000_000
      if (ahead > 0) Thread.sleep(ahead)
      return true
    }

    override fun close() {}
  }

  companion object {
    const val RATE = 48000
    /** 10 миллисекунд: такими кусками звук отдаёт и берёт WebRTC. */
    private const val FRAME = RATE / 100
    private const val WAIT = 40L
    /** Громче этого — человек говорит: −40 дБ, как на компьютере. */
    private const val SPEECH = 328
    /** Столько держится отметка «говорит» после последнего громкого звука: иначе она мигала бы между словами. */
    private const val PAUSE = 500L
  }
}
