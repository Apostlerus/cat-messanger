package kot.core

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/** Мост к окну на React Native. Всё, что окно может попросить у программы, идёт через ask. */
class KotCoreModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("KotCore")
    Events("message")

    OnCreate {
      KotEngine.window = { json -> sendEvent("message", mapOf("json" to json)) }
      KotEngine.start(context)
    }
    OnDestroy { KotEngine.window = null }
    OnActivityEntersForeground { KotEngine.visible(true) }
    OnActivityEntersBackground { KotEngine.visible(false) }
    OnNewIntent { intent ->
      val chat = Notices.take(intent)
      if (chat != null) sendEvent("message", mapOf("json" to JSONObject().put("event", "open").put("data", JSONObject().put("id", chat)).toString()))
    }

    AsyncFunction("ask") Coroutine { channel: String, method: String, params: String -> KotEngine.ask(channel, method, params) }
    AsyncFunction("copy") { text: String -> Clip.write(context, text, false) }
    AsyncFunction("paste") { -> Clip.read(context) }

    // Настройки этого телефона
    Function("pref") { name: String -> Prefs.get(context, name) }
    Function("setPref") { name: String, value: String? -> Prefs.set(context, name, value) }

    // Какой чат открыть: Kot запустили нажатием на уведомление
    Function("opened") { -> Notices.take(appContext.currentActivity?.intent) }

    // Служба в фоне: держать ли Kot на связи с закрытым окном
    Function("online") { -> KotService.wanted(context) }
    Function("setOnline") { on: Boolean -> KotService.set(context, on) }

    // Разрешение работать, когда телефон лежит без дела: без него Android на это время отключает сеть и службе
    Function("unrestricted") { -> context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName) }
    Function("askUnrestricted") { -> askUnrestricted() }
  }

  // В магазине Google такая просьба разрешена не всем, но Kot раздаётся не через магазин, а без неё сообщения
  // на лежащем телефоне приходили бы раз в несколько часов
  @SuppressLint("BatteryLife")
  private fun askUnrestricted() {
    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + context.packageName))
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }
}
