package kot.core

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import java.io.File

/** Буфер обмена. Пароль помечается секретным: Android не показывает его в подсказке о скопированном. */
internal object Clip {
  private fun manager(context: Context) = context.getSystemService(ClipboardManager::class.java)

  fun write(context: Context, text: String, secret: Boolean) {
    val clip = ClipData.newPlainText("Kot", text)
    if (secret) {
      val name = if (Build.VERSION.SDK_INT >= 33) ClipDescription.EXTRA_IS_SENSITIVE else "android.content.extra.IS_SENSITIVE"
      clip.description.extras = PersistableBundle().apply { putBoolean(name, true) }
    }
    manager(context).setPrimaryClip(clip)
  }

  /** Картинка: другой программе Android откроет её, когда человек вставит скопированное. */
  fun picture(context: Context, path: String) = manager(context).setPrimaryClip(ClipData.newUri(context.contentResolver, "Kot", Outside.uri(context, File(path))))

  /** null — буфер пуст или Kot не на экране: тогда Android его не показывает, хотя стереть позволяет. */
  fun read(context: Context): String? = manager(context).primaryClip?.run { getItemAt(0)?.text?.toString() ?: "" }

  fun clear(context: Context) = manager(context).clearPrimaryClip()
}
