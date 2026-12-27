package kot.core

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri

/**
 * Какой звук у сообщения (message), звонка (call), видеозвонка (video) и гудков, пока ждут ответа (outgoing). Набор тот
 * же, что в окне на компьютере, и лежит в APK файлами: их делает scripts/phonesounds.js.
 *
 * Пока человек не выбрал сам, сообщения и звонки звучат, как заведено на этом телефоне. Громкостью распоряжается Android.
 */
internal object Sounds {
  /** Как в телефоне: звук, выбранный в настройках Android. */
  const val USUAL = "usual"
  private const val SILENT = "none"
  private const val KEY = "kot.sound."

  fun of(context: Context, kind: String): String = Prefs.get(context, KEY + kind) ?: if (kind == "outgoing") "beep" else USUAL

  fun choose(context: Context, kind: String, id: String) {
    Prefs.set(context, KEY + kind, id)
    if (kind == "message") Notices.retune(context)
  }

  /** Где лежит звук; null — тишина. */
  fun uri(context: Context, kind: String, id: String = of(context, kind)): Uri? {
    if (id == SILENT) return null
    if (id != USUAL) return Uri.parse("android.resource://${context.packageName}/raw/kot_${if (kind == "video") "call" else kind}_$id")
    val type = if (kind == "message") RingtoneManager.TYPE_NOTIFICATION else RingtoneManager.TYPE_RINGTONE
    return RingtoneManager.getActualDefaultRingtoneUri(context, type) ?: RingtoneManager.getDefaultUri(type)
  }

  private var trial: Ringtone? = null

  /** Дать послушать, один раз. false — телефон сейчас без звука, и слышно не будет. */
  @Synchronized
  fun play(context: Context, kind: String, id: String): Boolean {
    hush()
    val uri = uri(context, kind, id) ?: return true
    // Гудки звучат в самом разговоре, выключенный звонок их не глушит
    val usage = when (kind) {
      "message" -> AudioAttributes.USAGE_NOTIFICATION
      "outgoing" -> AudioAttributes.USAGE_MEDIA
      else -> AudioAttributes.USAGE_NOTIFICATION_RINGTONE
    }
    if (kind != "outgoing" && context.getSystemService(AudioManager::class.java).ringerMode != AudioManager.RINGER_MODE_NORMAL) return false
    trial =
      RingtoneManager.getRingtone(context, uri)?.apply {
        audioAttributes = AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        play()
      }
    return true
  }

  @Synchronized
  fun hush() {
    trial?.stop()
    trial = null
  }
}
