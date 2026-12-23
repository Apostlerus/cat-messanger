package kot.core

import android.content.Context
import android.content.res.Resources
import java.io.File

/**
 * На каком языке говорит Kot на этом телефоне. Выбор человека лежит в настройках; пока его нет — как в системе:
 * русский, если он в ней первый, иначе английский. Окно и ядро узнают язык отсюда.
 * Кто пользовался Kot до 0.27.0, когда он говорил только по-русски, остаётся с русским и на английском телефоне.
 *
 * Своих надписей у Kotlin мало, поэтому оба языка стоят прямо в коде: say("Файл пустой", "The file is empty").
 */
internal object Words {
  private const val CHOICE = "language"
  /** Решается один раз за запуск: сменили язык телефона — Kot перейдёт на него, когда запустится снова. */
  @Volatile private var now: String? = null

  fun choice(context: Context): String = Prefs.get(context, CHOICE) ?: first(context)

  /** Первый запуск версии с двумя языками. Записывается и «как в системе»: иначе второй запуск принял бы нового за прежнего. */
  private fun first(context: Context): String {
    val used = File(context.filesDir, "kot/identity.secret").exists()
    return (if (used) "ru" else "system").also { Prefs.set(context, CHOICE, it) }
  }

  @Synchronized
  fun language(context: Context): String = now ?: pick(context).also { now = it }

  /** true — язык стал другим. */
  @Synchronized
  fun choose(context: Context, choice: String): Boolean {
    val before = language(context)
    Prefs.set(context, CHOICE, if (choice == "ru" || choice == "en") choice else "system")
    now = pick(context)
    return now != before
  }

  /** До первого language(context) — по-русски: зовут его всё, с чего начинается процесс. */
  fun say(ru: String, en: String): String = if (now == "en") en else ru

  private fun pick(context: Context): String {
    val choice = choice(context)
    if (choice != "system") return choice
    val system = Testing.options(context)?.optString("systemLanguage")?.ifEmpty { null } ?: Resources.getSystem().configuration.locales[0].language
    return if (system == "ru") "ru" else "en"
  }
}
