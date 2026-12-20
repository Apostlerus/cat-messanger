package kot.core

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import android.util.Base64
import android.view.WindowManager
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Мост к окну на React Native. Всё, что окно может попросить у программы, идёт через ask. */
class KotCoreModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private lateinit var picker: AppContextActivityResultLauncher<Choice, Uri?>

  override fun definition() = ModuleDefinition {
    Name("KotCore")
    Events("message", "voice")

    OnCreate {
      KotEngine.window = { json -> sendEvent("message", mapOf("json" to json)) }
      Player.tell = { state -> sendEvent("voice", state) }
      KotEngine.start(context)
    }
    OnDestroy {
      KotEngine.window = null
      Player.tell = null
    }
    OnActivityEntersForeground { KotEngine.visible(true) }
    OnActivityEntersBackground {
      KotEngine.visible(false)
      // Свёрнутому приложению Android микрофон не даёт: дальше писалась бы тишина
      Recorder.hold()
    }
    RegisterActivityContracts { picker = registerForActivityResult(PickContract()) { _, _ -> } }
    OnNewIntent { intent ->
      val chat = Notices.take(intent)
      if (chat != null) sendEvent("message", mapOf("json" to JSONObject().put("event", "open").put("data", JSONObject().put("id", chat)).toString()))
    }

    AsyncFunction("ask") Coroutine { channel: String, method: String, params: String -> KotEngine.ask(channel, method, params) }
    AsyncFunction("copy") { text: String -> Clip.write(context, text, false) }
    AsyncFunction("paste") { -> Clip.read(context) }

    // Выбрать картинку или файл к отправке; null — передумали
    AsyncFunction("pick") Coroutine { kind: String -> pick(kind) }

    // Голосовое: записать
    AsyncFunction("recordStart") { -> Recorder.start(context) }
    Function("recordState") { -> Recorder.state() }
    Function("recordHold") { -> Recorder.hold() }
    AsyncFunction("recordFinish") { -> Recorder.finish(context).toString() }
    AsyncFunction("recordCancel") { -> Recorder.cancel(context) }
    AsyncFunction("keepScreen") { on: Boolean ->
      appContext.currentActivity?.window?.run { if (on) addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }.runOnQueue(Queues.MAIN)

    // Голосовое: послушать. Что сейчас звучит, говорит событие voice
    AsyncFunction("voiceOpen") Coroutine { key: String, data: String ->
      val bytes = withContext(Dispatchers.Default) { WebM.indexed(Base64.decode(data, Base64.DEFAULT)) }
      withContext(Dispatchers.Main) { Player.open(context, key, bytes) }
    }
    AsyncFunction("voicePlay") { -> Player.play() }.runOnQueue(Queues.MAIN)
    AsyncFunction("voicePause") { -> Player.pause() }.runOnQueue(Queues.MAIN)
    AsyncFunction("voiceSeek") { at: Int -> Player.seek(at) }.runOnQueue(Queues.MAIN)
    AsyncFunction("voiceSpeed") { value: Float -> Player.speed(value) }.runOnQueue(Queues.MAIN)
    AsyncFunction("voiceStop") { -> Player.stop() }.runOnQueue(Queues.MAIN)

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

  private suspend fun pick(kind: String): String? {
    val shot = if (kind == "camera") Picked.shot(context) else null
    try {
      val uri =
        try {
          picker.launch(Choice(kind, shot?.path)) ?: return null
        } catch (_: ActivityNotFoundException) {
          throw IllegalStateException(if (kind == "camera") "На телефоне нет программы камеры" else "На телефоне нет программы для выбора файлов")
        }
      return withContext(Dispatchers.IO) { Picked.take(context, kind, uri).toString() }
    } finally {
      shot?.delete()
    }
  }

  // В магазине Google такая просьба разрешена не всем, но Kot раздаётся не через магазин, а без неё сообщения
  // на лежащем телефоне приходили бы раз в несколько часов
  @SuppressLint("BatteryLife")
  private fun askUnrestricted() {
    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + context.packageName))
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }
}
