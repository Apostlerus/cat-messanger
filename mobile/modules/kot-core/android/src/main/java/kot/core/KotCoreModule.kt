package kot.core

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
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
  private lateinit var picker: AppContextActivityResultLauncher<Choice, List<Uri>>
  @Volatile private var asked: Bundle? = null
  @Volatile private var given: JSONObject? = null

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
    OnActivityEntersForeground {
      Notices.opened(context)
      KotEngine.visible(true)
    }
    OnActivityEntersBackground {
      KotEngine.visible(false)
      // Свёрнутому приложению Android микрофон не даёт: дальше писалась бы тишина
      Recorder.hold()
    }
    RegisterActivityContracts { picker = registerForActivityResult(PickContract()) { _, _ -> } }
    OnNewIntent { intent ->
      // Окно могло быть заперто кодом и события не услышать: просьба ждёт, пока он не спросит сам (opened, given)
      if (Given.has(intent)) given = Given.take(intent) else asked = Notices.take(intent) ?: return@OnNewIntent
      sendEvent("message", mapOf("json" to "{\"event\":\"open\",\"data\":null}"))
    }

    AsyncFunction("ask") Coroutine { channel: String, method: String, params: String -> KotEngine.ask(channel, method, params) }
    AsyncFunction("copy") { text: String -> Clip.write(context, text, false) }
    AsyncFunction("paste") { -> Clip.read(context) ?: "" }

    // Выбрать к отправке картинки и файлы, хоть сразу несколько. Ответ — ярлыки, и готовят выбранное по одному (prepare):
    // окно видит, как идёт дело. Ненужное забывают (forget)
    AsyncFunction("choose") Coroutine { kind: String -> choose(kind).toString() }
    AsyncFunction("prepare") Coroutine { ticket: String -> withContext(Dispatchers.IO) { Picked.prepare(context, ticket).toString() } }
    Function("forget") { ticket: String -> Picked.forget(ticket) }

    // Картинка для своей гифки (picture) или своего стикера (sticker); null — передумали
    AsyncFunction("pick") Coroutine { kind: String ->
      val uri = ask(kind, null).firstOrNull()
      if (uri == null) null else withContext(Dispatchers.IO) { Picked.own(context, kind, uri).toString() }
    }

    // Своя картинка под лентой: ответ — адрес копии в папке Kot, null — передумали
    AsyncFunction("pickWallpaper") Coroutine { ->
      val uri = ask("picture", null).firstOrNull()
      if (uri == null) null else withContext(Dispatchers.IO) { Pictures.wallpaper(context, uri) }
    }

    // Новая аватарка: выбрать картинку (null — передумали), вырезать квадрат, отпустить
    AsyncFunction("portraitOpen") Coroutine { kind: String -> portrait(kind)?.toString() }
    AsyncFunction("portraitCut") Coroutine { x: Int, y: Int, side: Int -> withContext(Dispatchers.IO) { Portrait.cut(context, x, y, side).toString() } }
    Function("portraitDrop") { -> Portrait.drop() }

    // Картинка под пальцами. picture — её размеры, frame — сторона квадрата, который в ней выбирают
    View(ZoomView::class) {
      Events("onTap", "onCrop")
      Prop("picture") { view: ZoomView, size: List<Float> -> view.picture(size) }
      Prop("frame") { view: ZoomView, side: Float -> view.frame(side) }
    }

    // Рисование пальцем: base — что под рисунком. finish — готовый рисунок ярлыком, как из choose
    View(DrawView::class) {
      Events("onChange", "onFail")
      Prop("base") { view: DrawView, base: Map<String, String> -> view.base(base) }
      Prop("eraser") { view: DrawView, on: Boolean -> view.eraser = on }
      Prop("ink") { view: DrawView, color: String -> view.color = Color.parseColor(color) }
      Prop("brush") { view: DrawView, width: Float -> view.brush = width }
      AsyncFunction("undo") { view: DrawView -> view.undo() }
      AsyncFunction("redo") { view: DrawView -> view.redo() }
      AsyncFunction("fill") { view: DrawView, color: String -> view.fill(Color.parseColor(color)) }
      AsyncFunction("clear") { view: DrawView -> view.clear() }
      AsyncFunction("finish") Coroutine { view: DrawView -> withContext(Dispatchers.IO) { view.finish().toString() } }
    }

    // Эмодзи картинками. emojiNames — для каких они есть. emojiStart — по каким правилам их узнаёт поле ввода, и с этой
    // минуты надписи умеют эффект «kot-emoji». Поле ввода с картинками — FieldView
    Function("emojiNames") { -> EmojiArt.open(context).toList() }
    Function("emojiStart") { codes: String, ids: List<String>, one: String ->
      EmojiRules.set(codes, ids, one)
      EmojiSpan.register(context)
    }
    View(FieldView::class) {
      Events("onPictures", "onFail", "onReady")
      AsyncFunction("setText") { view: FieldView, text: String -> view.setText(text) }
      AsyncFunction("insert") { view: FieldView, piece: String, apart: Boolean -> view.insert(piece, apart) }
      AsyncFunction("replace") { view: FieldView, from: Int, to: Int, piece: String -> view.replace(from, to, piece) }
      AsyncFunction("erase") { view: FieldView -> view.erase() }
      AsyncFunction("hideKeyboard") { view: FieldView -> view.hideKeyboard() }
      AsyncFunction("showKeyboard") { view: FieldView -> view.showKeyboard() }
    }

    // QR-код: живой вид с камеры, который его ищет, и чтение с картинки. null — передумали, "" — кода на ней нет
    View(ScannerView::class) { Events("onRead", "onFail") }
    AsyncFunction("readQr") Coroutine { -> readQr() }

    // Картинка звонка: which — remote (собеседник) или own (своя камера)
    View(CallView::class) {
      Prop("which") { view: CallView, name: String -> view.which(name) }
      Prop("mirror") { view: CallView, on: Boolean -> view.mirror(on) }
      Prop("whole") { view: CallView, on: Boolean -> view.fit(on) }
    }

    // «Поделиться»: текст или картинка с QR-кодом и этот же текст. rows — клетки кода, строки из 0 и 1
    AsyncFunction("share") Coroutine { text: String, rows: List<String>? ->
      val picture = if (rows == null) null else withContext(Dispatchers.IO) { Qr.draw(context, rows) }
      withContext(Dispatchers.Main) { Outside.send(context, text, picture) }
    }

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

    // На каком языке говорит Kot (now) и что выбрал человек (choice). chooseLanguage: true — язык стал другим
    Function("language") { -> mapOf("now" to Words.language(context), "choice" to Words.choice(context)) }
    AsyncFunction("chooseLanguage") { choice: String ->
      Words.choose(context, choice).also {
        if (it) {
          KotEngine.language(Words.language(context))
          Notices.rename(context)
          if (KotService.wanted(context) == true) KotService.start(context)
        }
      }
    }

    // Что открыть: нажали на уведомление
    Function("opened") { ->
      val open = asked ?: Notices.take(appContext.currentActivity?.intent)
      asked = null
      open
    }
    // Что отдала другая программа через «Поделиться»; null — ничего
    Function("given") { ->
      val gift = given ?: Given.first(appContext.currentActivity)
      given = null
      gift?.toString()
    }

    // День или час напоминания
    AsyncFunction("pickMoment") Coroutine { kind: String, at: Double, dark: Boolean ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      withContext(Dispatchers.Main) { Moment.pick(activity, kind, at.toLong(), dark)?.toDouble() }
    }

    // На экране пароль: ни снимка экрана, ни картинки в списке недавних программ
    AsyncFunction("secure") { on: Boolean ->
      appContext.currentActivity?.window?.run { if (on) addFlags(WindowManager.LayoutParams.FLAG_SECURE) else clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }.runOnQueue(Queues.MAIN)

    // Включён код-пароль: в списке недавних программ на месте Kot пусто, а не последний открытый чат. Так умеет
    // Android 13 и новее; на прежних снимок остаётся, а запрещать ради него снимки экрана было бы слишком
    AsyncFunction("hideRecents") { on: Boolean ->
      if (Build.VERSION.SDK_INT >= 33) appContext.currentActivity?.setRecentsScreenshotEnabled(!on)
    }.runOnQueue(Queues.MAIN)

    // Служба в фоне: держать ли Kot на связи с закрытым окном
    Function("online") { -> KotService.wanted(context) }
    Function("setOnline") { on: Boolean -> KotService.set(context, on) }

    // Уведомления: не выключил ли их человек в настройках Android, и сами эти настройки
    Function("noticesAllowed") { -> Notices.allowed(context) }
    Function("openNotices") { ->
      val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    // Звуки: что выбрано, выбрать, дать послушать и замолчать (Sounds.kt)
    Function("sound") { kind: String -> Sounds.of(context, kind) }
    Function("chooseSound") { kind: String, id: String -> Sounds.choose(context, kind, id) }
    Function("playSound") { kind: String, id: String -> Sounds.play(context, kind, id) }
    Function("hushSound") { -> Sounds.hush() }

    // Звонок во весь экран, когда телефон заперт: с Android 14 это можно запретить в настройках
    Function("callScreenAllowed") { -> Build.VERSION.SDK_INT < 34 || context.getSystemService(NotificationManager::class.java).canUseFullScreenIntent() }
    Function("openCallScreen") { ->
      if (Build.VERSION.SDK_INT >= 34) context.startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    // Разрешение работать, когда телефон лежит без дела: без него Android на это время отключает сеть и службе
    Function("unrestricted") { -> context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName) }
    Function("askUnrestricted") { -> askUnrestricted() }
  }

  /** Окно выбора самой системы. Пусто — человек передумал. */
  private suspend fun ask(kind: String, shot: String?): List<Uri> =
    try {
      picker.launch(Choice(kind, shot))
    } catch (_: ActivityNotFoundException) {
      throw IllegalStateException(if (kind == "camera") Words.say("На телефоне нет программы камеры", "This phone has no camera app") else Words.say("На телефоне нет программы для выбора файлов", "This phone has no app for choosing files"))
    }

  /** Снимок камеры, который не понадобился, убираем сразу; нужный — когда он готов (Picked.prepare, Portrait.drop). */
  private suspend fun choose(kind: String): JSONObject {
    val shot = if (kind == "camera") Picked.shot(context) else null
    val uris = ask(kind, shot?.path)
    if (uris.isEmpty()) shot?.delete()
    return Picked.offer(uris, kind, shot)
  }

  private suspend fun portrait(kind: String): JSONObject? {
    val shot = if (kind == "camera") Picked.shot(context) else null
    val uri = ask(if (shot == null) "picture" else kind, shot?.path).firstOrNull()
    if (uri == null) {
      shot?.delete()
      return null
    }
    return withContext(Dispatchers.IO) { Portrait.open(context, uri, shot) }
  }

  private suspend fun readQr(): String? {
    val uri = ask("picture", null).firstOrNull() ?: return null
    return withContext(Dispatchers.Default) { Qr.read(context, uri) ?: "" }
  }

  // В магазине Google такая просьба разрешена не всем, но Kot раздаётся не через магазин, а без неё сообщения
  // на лежащем телефоне приходили бы раз в несколько часов
  @SuppressLint("BatteryLife")
  private fun askUnrestricted() {
    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + context.packageName))
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }
}
