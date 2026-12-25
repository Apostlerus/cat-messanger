package kot.core

import android.app.Activity
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONObject

/**
 * «Поделиться» в другой программе, а там — Kot: сюда приходит то, что она отдала, — текст, ссылка, фото или файлы.
 * Само оно никуда не уходит: окно спросит, в какой чат, и положит отданное к полю ввода, а «Отправить» нажмёт человек.
 *
 * Прислать такое может любая программа, поэтому берём только файлы, которые она открыла нам сама (content://). По
 * адресу file:// Kot прочёл бы и то, что закрыто для всех, кроме него: свою же переписку.
 */
internal object Given {
  /** Столько букв бывает в сообщении (core/chat.js, MAX_TEXT). */
  private const val MAX_TEXT = 16 * 1024

  /** В каком окне уже забрали то, с чем его открыли. */
  private const val TAKEN = "kot.given"

  private val ASKS = setOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)

  fun has(intent: Intent?) = intent != null && intent.action in ASKS

  /**
   * То, с чем Kot запустили. Android хранит эту просьбу, пока окно есть в списке недавних программ, и повторяет её, когда
   * создаёт окно заново: сменили размер шрифта, система закрыла Kot и его открыли снова. Поделились при этом один раз,
   * поэтому запоминаем, в каком окне просьбу уже взяли: номер у него свой, а после перезагрузки номера идут заново.
   */
  fun first(activity: Activity?): JSONObject? {
    if (activity == null || !has(activity.intent)) return null
    val again = activity.intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
    val window = Settings.Global.getInt(activity.contentResolver, Settings.Global.BOOT_COUNT, 0).toString() + ":" + activity.taskId
    if (again || Prefs.get(activity, TAKEN) == window) return null
    Prefs.set(activity, TAKEN, window)
    return take(activity.intent)
  }

  /** Что отдали: { text, tickets, left, cut }; null — не отдавали. */
  fun take(intent: Intent?): JSONObject? {
    if (intent == null || !has(intent)) return null
    val uris = files(intent).filter { it.scheme == ContentResolver.SCHEME_CONTENT }
    // У ссылки из браузера тема — это заголовок страницы: в сообщении он лишний, его покажет превью
    val text = (intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim() ?: "").ifEmpty { if (uris.isEmpty()) intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim() ?: "" else "" }
    intent.action = Intent.ACTION_MAIN
    return Picked.offer(uris, "given").put("text", cut(text)).put("cut", text.length > MAX_TEXT)
  }

  /** Начало длинного текста. Смайлик из двух знаков пополам не режем. */
  private fun cut(text: String): String {
    val start = text.take(MAX_TEXT)
    return if (start.isNotEmpty() && start.last().isHighSurrogate()) start.dropLast(1) else start
  }

  private fun files(intent: Intent): List<Uri> {
    if (intent.action == Intent.ACTION_SEND) return listOfNotNull(if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else old(intent))
    return (if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java) else olds(intent))?.filterNotNull() ?: emptyList()
  }

  @Suppress("DEPRECATION") private fun old(intent: Intent): Uri? = intent.getParcelableExtra(Intent.EXTRA_STREAM)

  @Suppress("DEPRECATION") private fun olds(intent: Intent): ArrayList<Uri?>? = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
}
