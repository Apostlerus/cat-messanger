package kot.core

import android.content.Context
import android.os.Build
import android.util.Log
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import to.holepunch.bare.kit.Ipc
import to.holepunch.bare.kit.Worklet

/**
 * Движок Bare с ядром Kot (phone/main.js). Один на всё приложение и не зависит от окна: окно можно закрыть, а ядро,
 * пока его держит служба (KotService), остаётся на связи.
 *
 * С движком говорим строками. Из приложения — JSON (что в нём, описано в phone/main.js). Из движка — слово, номер
 * и JSON: большие ответы (картинки) здесь не разбираются, а уходят в окно как есть:
 *   r <номер> <json>          ответ окну
 *   e <json>                  событие окну
 *   a <номер> <что> <json>    просьба к системе
 *   s ready | s stopped       ядро поднялось; хранилища закрыты
 */
internal object KotEngine {
  private const val TAG = "Kot"

  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val nextId = AtomicLong(1)
  private val waiting = ConcurrentHashMap<Long, CompletableDeferred<String>>()
  /** Что отправить движку. Пишет один поток и строго по очереди: иначе строки перемешались бы. */
  private val outbox = Channel<String>(Channel.UNLIMITED)
  private var worklet: Worklet? = null
  private lateinit var app: Context

  /** Окно: ему уходят события ядра. Нет окна — события пропадают: открывшись, оно спросит всё заново. */
  @Volatile var window: ((String) -> Unit)? = null

  @Synchronized
  fun start(context: Context) {
    if (worklet != null) return
    app = context.applicationContext
    Picked.clean(app)
    val engine = Worklet(app)
    val link = Ipc(engine)
    worklet = engine
    engine.start("kot.bundle")
    scope.launch { listen(link) }
    scope.launch { for (line in outbox) deliver(link, line) }
    send("{\"start\":${options()}}")
  }

  private fun options(): JSONObject {
    val version = app.packageManager.getPackageInfo(app.packageName, 0).versionName
    val dir = File(app.filesDir, "kot").apply { mkdirs() }
    val options = JSONObject().put("dir", dir.path).put("cache", File(app.cacheDir, "out").path).put("version", version).put("deviceName", deviceName()).put("apk", app.applicationInfo.sourceDir).put("language", Words.language(app))
    Testing.options(app)?.let { for (name in it.keys()) options.put(name, it.get(name)) }
    return options
  }

  private fun deviceName(): String {
    val maker = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }
    return (if (Build.MODEL.startsWith(Build.MANUFACTURER, ignoreCase = true)) Build.MODEL else "$maker ${Build.MODEL}").take(64)
  }

  private fun send(line: String) {
    outbox.trySend(line)
  }

  private suspend fun deliver(link: Ipc, line: String) {
    try {
      link.write((line + "\n").toByteArray())
    } catch (err: Exception) {
      Log.e(TAG, "движок не принял сообщение", err)
    }
  }

  /** Вопрос окна. Ответ — готовый JSON { ok, result } или { ok, error }. */
  suspend fun ask(channel: String, method: String, params: String): String =
    request("\"channel\":${JSONObject.quote(channel)},\"method\":${JSONObject.quote(method)},\"params\":$params")

  private suspend fun request(body: String): String {
    val id = nextId.getAndIncrement()
    val answer = CompletableDeferred<String>()
    waiting[id] = answer
    send("{\"id\":$id,$body}")
    return answer.await()
  }

  /** Сообщить ядру, что случилось в системе: alarm, button или install (phone/host.js). done — готово или вышло время limit. */
  fun tell(what: String, params: JSONObject, limit: Long, done: () -> Unit) {
    scope.launch {
      try {
        val reply = withTimeoutOrNull(limit) { request("\"system\":\"$what\",\"params\":$params") }
        if (reply == null || !JSONObject(reply).getBoolean("ok")) Log.w(TAG, "«$what»: ${reply ?: "ядро не ответило"}")
      } finally {
        done()
      }
    }
  }

  /** Весть о звонке (phone/calls.js). Идут строго по очереди и ответа не ждут. */
  fun call(news: JSONObject) = send("{\"call\":$news}")

  fun visible(on: Boolean) = send("{\"visible\":$on}")

  fun language(now: String) = send("{\"language\":\"$now\"}")

  private suspend fun listen(link: Ipc) {
    val rest = ByteArrayOutputStream()
    link.data.collect { data ->
      var from = 0
      for (i in data.indices) {
        if (data[i] != '\n'.code.toByte()) continue
        rest.write(data, from, i - from)
        from = i + 1
        val line = rest.toString("UTF-8")
        rest.reset()
        try {
          onLine(line)
        } catch (err: Exception) {
          Log.e(TAG, "сообщение движка не разобрано", err)
        }
      }
      rest.write(data, from, data.size - from)
    }
    Log.w(TAG, "движок остановился")
    waiting.values.forEach { it.complete("{\"ok\":false,\"error\":\"${Words.say("Ядро остановилось. Перезапустите Kot", "The core has stopped. Restart Kot")}\"}") }
    waiting.clear()
  }

  private fun onLine(line: String) {
    when (line[0]) {
      'e' -> window?.invoke(line.substring(2))
      'r' -> {
        val end = line.indexOf(' ', 2)
        waiting.remove(line.substring(2, end).toLong())?.complete(line.substring(end + 1))
      }
      'a' -> {
        val (id, what, params) = line.substring(2).split(' ', limit = 3)
        // Файл из облака система открывает долго, обновление долго читает, а страницу загружает из сети: остальные
        // просьбы их не ждут. Порядок между ними важен. У звонка своя очередь
        if (what.startsWith("call.")) return KotCall.ask(app, what, JSONObject(params)) { done -> reply(id, what, done) }
        if (what.startsWith("file.") || what.startsWith("update.") || what.startsWith("web.")) scope.launch { answer(id, what, JSONObject(params)) } else answer(id, what, JSONObject(params))
      }
      's' -> Log.i(TAG, "ядро: " + line.substring(2))
    }
  }

  private fun answer(id: String, what: String, params: JSONObject) =
    reply(
      id,
      what,
      runCatching<Any?> {
          when (what) {
            "seal" -> Vault.seal(params.getString("text"))
            "open" -> Vault.open(params.getString("data"))
            "clipboard.read" -> Clip.read(app)
            "clipboard.write" -> Clip.write(app, params.getString("text"), params.optBoolean("secret")).let { null }
            "clipboard.picture" -> Clip.picture(app, params.getString("path")).let { null }
            "clipboard.clear" -> Clip.clear(app).let { null }
            "notice.show" -> Notices.show(app, params).let { null }
            "notice.hide" -> Notices.hide(app, params).let { null }
            "notice.clear" -> Notices.clear(app).let { null }
            "notice.keep" -> Notices.keep(app, params.getJSONArray("tags")).let { null }
            "alarm.set" -> KotWaker.set(app, if (params.isNull("at")) null else params.getLong("at")).let { null }
            "file.open" -> Picked.open(app, params.getString("ticket"))
            "file.forget" -> Picked.forget(params.getString("ticket")).let { null }
            "file.create" -> Outside.create(app, params.getString("where"), params.getString("name"))
            "file.finish" -> Outside.finish(app, params.getString("uri"), params.getBoolean("ok"))
            "file.show" -> Outside.show(app, params.getString("path"), params.getBoolean("share")).let { null }
            "web.page" -> Web.page(params.getString("url"))
            "web.picture" -> Web.picture(params.getString("url"))
            "update.metered" -> Installer.metered(app)
            "update.fit" -> Installer.fit(app, params.getString("path"))
            "update.allowed" -> Installer.allowed(app)
            "update.allow" -> Installer.ask(app).let { null }
            "update.install" -> Installer.install(app, params.getString("path"), params.getString("version")).let { null }
            else -> throw IllegalArgumentException("Неизвестная просьба: $what")
          }
      }
    )

  private fun reply(id: String, what: String, done: Result<Any?>) {
    val err = done.exceptionOrNull()
    if (err != null) Log.e(TAG, "просьба «$what» не выполнена", err)
    val reply = JSONObject().put("answer", id.toLong())
    if (err == null) reply.put("result", done.getOrNull() ?: JSONObject.NULL) else reply.put("error", err.message ?: err.javaClass.simpleName)
    send(reply.toString())
  }
}
