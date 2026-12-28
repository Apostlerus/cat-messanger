package kot.core

import android.content.Context
import android.media.AudioManager
import android.os.SystemClock

/**
 * Слышно ли человека в разговоре. Микрофон включён, а Android отдаёт из него тишину: его взяла программа поважнее,
 * например обычный звонок, или он выключен в шторке. Программе Android об этом не говорит, а собеседник ничего не слышит.
 *
 * Тишина — ровный ноль: в живом микрофоне всегда есть хотя бы слабый шум, по нему судит и компьютер (loudness.ts). Но
 * телефон вырезает шум между словами и сам, поэтому заодно спрашиваем Android, не отобрал ли он микрофон.
 */
internal class Hush(context: Context, private val report: (Boolean) -> Unit) {
  private val audio = context.getSystemService(AudioManager::class.java)
  private var heardAt = 0L
  private var askedAt = 0L
  private var silent = false

  /** Начинается новый разговор. */
  @Synchronized
  fun reset() {
    heardAt = SystemClock.elapsedRealtime()
    silent = false
  }

  /** Пришёл кусочек звука из микрофона. heard — есть ли в нём хоть что-то или судить по нему нельзя. */
  @Synchronized
  fun take(heard: Boolean) {
    val now = SystemClock.elapsedRealtime()
    if (heard) {
      heardAt = now
      say(false)
    } else if (now - heardAt >= SILENCE && now - askedAt >= AGAIN) {
      askedAt = now
      say(audio.activeRecordingConfigurations.any { it.isClientSilenced })
    }
  }

  private fun say(now: Boolean) {
    if (now == silent) return
    silent = now
    report(now)
  }

  companion object {
    /** Столько же ждёт и компьютер. */
    private const val SILENCE = 3000L
    /** Как часто спрашивать Android, пока в микрофоне ноль. */
    private const val AGAIN = 1000L
  }
}
