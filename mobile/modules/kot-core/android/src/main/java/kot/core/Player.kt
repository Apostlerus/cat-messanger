package kot.core

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Bundle
import android.os.Handler
import android.os.Looper

/**
 * Проигрыватель голосовых. Звучит одно за раз, и лента ему не нужна: её можно листать. Что сейчас играет, окно узнаёт
 * из tell: { key, playing, at }. Все вызовы — из главного потока.
 */
internal object Player {
  private val main = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null
  private var key = ""
  private var speed = 1f
  private lateinit var app: Context

  var tell: ((Bundle) -> Unit)? = null

  private val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
  private val focus =
    AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes).setOnAudioFocusChangeListener({ if (it < 0) pause() }, main).build()

  /** Выдернули наушники: голосовое не должно заговорить на всю комнату. */
  private val unplugged =
    object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) = pause()
    }

  private val tick =
    object : Runnable {
      override fun run() {
        report()
        main.postDelayed(this, 200)
      }
    }

  /** Взять запись name; прежняя замолкает. bytes — WebM с оглавлением (WebM.indexed). */
  fun open(context: Context, name: String, bytes: ByteArray) {
    stop()
    app = context.applicationContext
    val next = MediaPlayer()
    try {
      next.setAudioAttributes(attributes)
      next.setDataSource(Memory(bytes))
      next.prepare()
    } catch (err: Exception) {
      next.release()
      throw IllegalStateException(Words.say("Запись не удалось прочитать", "The recording could not be read"), err)
    }
    next.setOnCompletionListener {
      quiet()
      next.seekTo(0)
      report(0)
    }
    player = next
    key = name
  }

  fun play() {
    val now = player ?: return
    if (now.isPlaying) return
    if (app.getSystemService(AudioManager::class.java).requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) throw IllegalStateException(Words.say("Сейчас звучит другое: закончите звонок и попробуйте снова", "Something else is playing: finish the call and try again"))
    app.registerReceiver(unplugged, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
    now.start()
    now.playbackParams = now.playbackParams.setSpeed(speed)
    main.post(tick)
  }

  fun pause() {
    val now = player ?: return
    if (!now.isPlaying) return
    now.pause()
    quiet()
    report()
  }

  /** Звук кончился или остановлен: музыке можно играть дальше. */
  private fun quiet() {
    main.removeCallbacks(tick)
    app.getSystemService(AudioManager::class.java).abandonAudioFocusRequest(focus)
    try { app.unregisterReceiver(unplugged) } catch (_: IllegalArgumentException) {}
  }

  fun seek(at: Int) {
    val now = player ?: return
    now.seekTo(at.toLong(), MediaPlayer.SEEK_CLOSEST)
    report(at)
  }

  fun speed(value: Float) {
    speed = value
    // У стоящего проигрывателя новая скорость заодно включила бы звук: её поставит play
    player?.let { if (it.isPlaying) it.playbackParams = it.playbackParams.setSpeed(value) }
  }

  fun stop() {
    val now = player ?: return
    if (now.isPlaying) quiet()
    now.release()
    player = null
    tell?.invoke(Bundle().apply { putString("key", key); putBoolean("playing", false); putInt("at", 0) })
    key = ""
  }

  private fun report(at: Int? = null) {
    val now = player ?: return
    tell?.invoke(Bundle().apply { putString("key", key); putBoolean("playing", now.isPlaying); putInt("at", at ?: now.currentPosition) })
  }
}
