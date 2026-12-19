package kot.core

import android.content.Context

/** Настройки этого телефона: тема, служба в фоне. Переписки и ключей здесь нет. Окно видит их как localStorage. */
internal object Prefs {
  private fun store(context: Context) = context.getSharedPreferences("kot", Context.MODE_PRIVATE)

  fun get(context: Context, name: String): String? = store(context).getString(name, null)

  fun set(context: Context, name: String, value: String?) =
    store(context).edit().run { if (value == null) remove(name) else putString(name, value) }.apply()
}
