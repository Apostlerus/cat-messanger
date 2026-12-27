package kot.core

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.CapturerObserver
import org.webrtc.EglBase
import org.webrtc.PeerConnectionFactory
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoFrame
import org.webrtc.VideoSink

/**
 * Звук, камера и соединения звонка. Когда что включить, решает phone/calls.js: оттуда приходят просьбы call.*,
 * туда уходят вести (tell). Окно в этом не участвует: его закроют, а разговор продолжится, пока жива служба KotCallService.
 *
 * Всё делает один поток и строго по очереди: просьба закрыть не обгонит просьбу открыть.
 */
@SuppressLint("StaticFieldLeak") // app — контекст приложения, он и так живёт столько же
internal object KotCall {
  private const val TAG = "Kot"
  private val MEASURED = setOf("packetsReceived", "packetsSent", "audioLevel", "totalAudioEnergy", "framesDecoded", "framesEncoded", "frameWidth", "frameHeight")
  private const val OWN = "own"

  private val thread = Executors.newSingleThreadExecutor { Thread(it, "kot-call") }
  private val egl: EglBase by lazy { EglBase.create() }
  private lateinit var app: Context
  private lateinit var sound: CallSound
  private lateinit var hush: Hush
  private var ready = false

  private val lines = HashMap<Int, CallLine>()
  /** Чья картинка идёт этому соединению: OWN, номер другого соединения или null. */
  private val fed = HashMap<Int, Any?>()
  private var mixer: CallMixer? = null
  private var camera: Camera? = null
  @Volatile private var muted = false
  /** Чья картинка сейчас крупно на своём экране. */
  private var stage: Int? = null

  /** Экраны: собеседник (REMOTE) и своя камера (OWN). Их может не быть — окно закрыто. */
  private val screens = mapOf("remote" to CopyOnWriteArraySet<VideoSink>(), OWN to CopyOnWriteArraySet())
  private val onStage = VideoSink { frame -> for (one in screens.getValue("remote")) one.onFrame(frame) }
  private val onOwn = VideoSink { frame -> for (one in screens.getValue(OWN)) one.onFrame(frame) }

  val eglContext: EglBase.Context
    get() = egl.eglBaseContext

  fun show(which: String, sink: VideoSink) = screens.getValue(which).add(sink)

  fun hide(which: String, sink: VideoSink) = screens.getValue(which).remove(sink)

  /** Просьба ядра. Ответ приходит, когда до неё дойдёт очередь. */
  fun ask(context: Context, what: String, params: JSONObject, done: (Result<Any?>) -> Unit) = thread.execute { done(runCatching { answer(context, what, params) }) }

  private fun answer(context: Context, what: String, params: JSONObject): Any? {
    prepare(context)
    when (what) {
      "call.open" -> return open(params.getBoolean("video"))
      "call.close" -> close()
      "call.line" -> line(params.getInt("line"), params.getBoolean("offer"), params.getBoolean("group"), params.getBoolean("video"))
      "call.take" -> lines[params.getInt("line")]?.take(params.getJSONObject("data"))
      "call.send" -> feed(params.getInt("line"), if (params.isNull("from")) null else params.get("from"), params.getBoolean("screen"))
      "call.limit" -> lines[params.getInt("line")]?.limit()
      "call.host" -> host(params.getBoolean("on"))
      "call.stage" -> stage(if (params.isNull("line")) null else params.get("line"))
      "call.drop" -> drop(params.getInt("line"))
      "call.mute" -> mute(params.getBoolean("on"))
      "call.camera" -> return if (params.getBoolean("on")) JSONObject().put("front", film()) else stopFilming()
      "call.flip" -> camera?.flip()
      "call.route" -> sound.choose(params.getString("to"))
      "call.show" -> show(params)
      else -> throw IllegalArgumentException("Неизвестная просьба: $what")
    }
    return null
  }

  private fun prepare(context: Context) {
    if (ready) return
    app = context.applicationContext
    PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(app).createInitializationOptions())
    sound = CallSound(app) { now, all -> tell(JSONObject().put("route", now).put("routes", JSONArray(all))) }
    hush = Hush(app) { now -> tell(JSONObject().put("silent", now)) }
    ready = true
  }

  private fun tell(news: JSONObject) = KotEngine.call(news)

  private fun allowed(permission: String) = app.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  private fun tone() = Testing.options(app)?.optInt("tone", 0) ?: 0

  // ---------------------------------------------------------------- микрофон и камера

  private fun open(video: Boolean): JSONObject {
    if (!allowed(Manifest.permission.RECORD_AUDIO)) throw IllegalStateException(Words.say("Kot не разрешён микрофон: без него не позвонить", "Kot is not allowed to use the microphone, so it cannot call"))
    if (video) needCamera()
    muted = false
    KotCallService.start(app, video)
    sound.open(video)
    hush.reset()
    return JSONObject().put("front", if (video) film() else true)
  }

  private fun close() {
    for (line in lines.keys.toList()) drop(line)
    host(false)
    stopFilming()
    sound.close()
    KotCallService.stop(app)
  }

  private fun mute(on: Boolean) {
    muted = on
    mixer?.mute(on)
    for (line in lines.values) line.mute(on)
  }

  private fun needCamera() {
    if (!allowed(Manifest.permission.CAMERA)) throw IllegalStateException(Words.say("Kot не разрешена камера", "Kot is not allowed to use the camera"))
  }

  private fun film(): Boolean {
    needCamera()
    val now = camera ?: Camera().also { it.open() }
    camera = now
    KotCallService.start(app, true)
    sound.video(true)
    for ((line, from) in fed) if (from == OWN) now.sinks.add(lines.getValue(line).feed)
    return now.front
  }

  private fun stopFilming(): Any? {
    val now = camera ?: return null
    camera = null
    now.close()
    sound.video(false)
    return null
  }

  private class Camera : CameraVideoCapturer.CameraEventsHandler, CapturerObserver {
    private val cameras = Camera2Enumerator(app)
    private val texture = SurfaceTextureHelper.create("kot-camera", eglContext)
    private val opened = CompletableFuture<Unit>()
    val sinks = CopyOnWriteArraySet<VideoSink>(listOf(onOwn))
    var front = true
      private set
    private lateinit var source: CameraVideoCapturer

    fun open() {
      val names = cameras.deviceNames
      val name = names.find(cameras::isFrontFacing) ?: names.firstOrNull() ?: throw IllegalStateException(Words.say("Камера не найдена", "No camera found"))
      front = cameras.isFrontFacing(name)
      source = cameras.createCapturer(name, this)
      source.initialize(texture, app, this)
      source.startCapture(1280, 720, 30)
      try {
        opened.get(8, TimeUnit.SECONDS)
      } catch (err: Exception) {
        close()
        throw IllegalStateException(Words.say("Камера не включается: она занята другой программой или отключена", "The camera will not turn on: another app is using it, or it is switched off"), err)
      }
    }

    fun flip() {
      val names = cameras.deviceNames
      val name = names.find { cameras.isFrontFacing(it) != front } ?: return
      source.switchCamera(
        object : CameraVideoCapturer.CameraSwitchHandler {
          override fun onCameraSwitchDone(isFront: Boolean) {
            front = isFront
            tell(JSONObject().put("camera", JSONObject().put("front", isFront)))
          }

          override fun onCameraSwitchError(error: String?) = Unit.also { Log.w(TAG, "звонок: камера не сменилась: $error") }
        },
        name
      )
    }

    fun close() {
      sinks.clear()
      runCatching { source.stopCapture() }
      source.dispose()
      texture.dispose()
    }

    private fun lost(why: String) {
      Log.w(TAG, "звонок: камера: $why")
      if (!opened.completeExceptionally(IllegalStateException(why))) tell(JSONObject().put("camera", JSONObject.NULL))
    }

    override fun onFrameCaptured(frame: VideoFrame) {
      for (one in sinks) one.onFrame(frame)
    }

    override fun onCapturerStarted(ok: Boolean) {
      if (ok) opened.complete(Unit) else opened.completeExceptionally(IllegalStateException("камера не началась"))
    }

    override fun onCapturerStopped() {}
    override fun onCameraError(error: String?) = lost(error ?: "ошибка")
    override fun onCameraDisconnected() = lost("её отобрали")
    override fun onCameraFreezed(error: String?) = lost(error ?: "замерла")
    override fun onCameraOpening(name: String?) {}
    override fun onFirstFrameAvailable() {}
    override fun onCameraClosed() {}
  }

  // ---------------------------------------------------------------- соединения

  /** Кусочек звука из микрофона. Когда человек сам его выключил, ноль ничего не значит. */
  private fun listen(heard: Boolean) = hush.take(heard || muted)

  private fun line(id: Int, offer: Boolean, group: Boolean, video: Boolean) {
    val line = CallLine(app, id, eglContext, group, { mixer }, { thread.execute(it) }, ::tell, { on -> tell(JSONObject().put("mic", on)) }, ::listen)
    lines[id] = line
    line.mute(muted)
    mixer?.add(id)
    // Для проверок: вместо микрофона тон, и сводим мы его сами, даже когда говорят вдвоём
    if (mixer == null && tone() > 0) host(true) else line.host(mixer != null)
    if (video) feed(id, OWN, false)
    if (offer) line.offer()
    startMeasuring()
  }

  private fun drop(id: Int) {
    val line = lines.remove(id) ?: return
    if (stage == id) stage(null)
    // Картинку ушедшего смотрели другие: что показать вместо неё, решит ядро
    for ((other, from) in fed.toMap()) if (from == id) feed(other, null, false)
    feed(id, null, false, line)
    mixer?.remove(id)
    line.close()
  }

  private fun host(on: Boolean) {
    if (on == (mixer != null)) return
    if (on) {
      val now = CallMixer(tone(), ::listen) { speaking, own -> tell(JSONObject().put("speaking", JSONArray(speaking)).put("own", own)) }
      now.mute(muted)
      for (id in lines.keys) now.add(id)
      mixer = now
    }
    for (line in lines.values) line.host(on)
    if (!on) {
      mixer?.close()
      mixer = null
    }
  }

  private fun feed(id: Int, from: Any?, screen: Boolean, gone: CallLine? = null) {
    val line = gone ?: lines[id] ?: return
    when (val before = fed.remove(id)) {
      OWN -> camera?.sinks?.remove(line.feed)
      is Int -> lines[before]?.unwatch(line.feed)
    }
    if (gone != null) return
    if (from != null) fed[id] = from
    when (from) {
      OWN -> camera?.sinks?.add(line.feed)
      is Int -> lines[from]?.watch(line.feed)
    }
    line.show(from != null, screen)
  }

  private fun stage(next: Any?) {
    stage?.let { lines[it]?.unwatch(onStage) }
    stage = next as? Int
    stage?.let { lines[it]?.watch(onStage) }
  }

  // ---------------------------------------------------------------- что видно и слышно

  private fun show(about: JSONObject) {
    when (if (about.isNull("stage")) null else about.getString("stage")) {
      "incoming" -> sound.ring(about.optBoolean("video"))
      "ringing" -> sound.beep()
      else -> sound.hush()
    }
    KotCallService.show(app, about)
  }

  /** Для проверок (Testing.kt): раз в две секунды замер в журнал, пока есть соединения. */
  private var measuring = false

  private fun measure() {
    if (lines.isEmpty()) {
      measuring = false
      return
    }
    // По строке на соединение: длинную журнал обрезает
    for (id in lines.keys) Log.i(TAG, "звонок: замер ${runCatching { stats(id) }.getOrNull()}")
    Handler(Looper.getMainLooper()).postDelayed({ thread.execute(::measure) }, 2000)
  }

  private fun startMeasuring() {
    if (measuring || tone() == 0) return
    measuring = true
    measure()
  }

  /** Для проверок: сколько звука и видео дошло. */
  private fun stats(id: Int): JSONObject {
    val done = CompletableFuture<JSONObject>()
    val out = JSONObject().put("line", id).put("mixed", mixer?.count(id) ?: 0)
    lines[id]?.stats { items ->
      for (item in items.values) {
        val one = item as org.webrtc.RTCStats
        if (one.type != "inbound-rtp" && one.type != "outbound-rtp") continue
        val name = one.type.substringBefore('-') + "-" + one.members["kind"]
        out.put(name, JSONObject(one.members.filterKeys { it in MEASURED }))
      }
      done.complete(out)
    }
    return done.get(5, TimeUnit.SECONDS)
  }
}
