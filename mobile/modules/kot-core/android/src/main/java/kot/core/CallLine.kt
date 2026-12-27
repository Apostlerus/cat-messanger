package kot.core

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaRecorder
import android.util.Log
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.json.JSONObject
import org.webrtc.AudioTrack
import org.webrtc.AudioTrackSink
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.MediaStreamTrack
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.RtpSender
import org.webrtc.RtpTransceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.VideoFrame
import org.webrtc.VideoSink
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule

/**
 * Звук и видео одного разговора: напрямую между устройствами (WebRTC), зашифровано. То же, что mediaLine.ts
 * на компьютере, и договаривается теми же сообщениями: собеседнику всё равно, телефон у нас или компьютер.
 *
 * У каждого соединения своя фабрика и свой звуковой модуль: только так каждому участнику группового звонка можно
 * слать свой звук. Место под видео есть с самого начала, даже если камеры выключены: включают их без переговоров.
 *
 * Все методы зовёт один поток KotCall. Вести WebRTC приходят из его потоков и переходят туда же (post).
 */
internal class CallLine(
  context: Context,
  private val id: Int,
  egl: EglBase.Context,
  private var group: Boolean,
  private val mixer: () -> CallMixer?,
  private val post: (() -> Unit) -> Unit,
  private val tell: (JSONObject) -> Unit,
  private val onMic: (Boolean) -> Unit,
  /** Кусочек звука из микрофона: слышно ли в нём хоть что-то. */
  private val onSound: (Boolean) -> Unit,
) {
  private val sound =
    JavaAudioDeviceModule.builder(context)
      .setAudioSource(MediaRecorder.AudioSource.VOICE_COMMUNICATION)
      .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
      .setInputSampleRate(CallMixer.RATE)
      .setUseHardwareAcousticEchoCanceler(JavaAudioDeviceModule.isBuiltInAcousticEchoCancelerSupported())
      .setUseHardwareNoiseSuppressor(JavaAudioDeviceModule.isBuiltInNoiseSuppressorSupported())
      // Голоса сводим мы — вместо микрофона сюда идёт общий звук. Микрофон модуля при этом выключен (host)
      .setAudioBufferCallback { buffer, _, channels, rate, _, time ->
        if (hosted) mixer()?.fill(id, buffer, rate, channels) ?: Thread.sleep(10)
        time
      }
      // Микрофон, пока он нужен этому соединению. Под сведёнными голосами сюда шёл бы общий звук
      .setSamplesReadyCallback { if (!hosted) onSound(it.data.any { byte -> byte != ZERO }) }
      .setAudioRecordErrorCallback(
        object : JavaAudioDeviceModule.AudioRecordErrorCallback {
          override fun onWebRtcAudioRecordInitError(message: String) = onMic(false)
          override fun onWebRtcAudioRecordStartError(code: JavaAudioDeviceModule.AudioRecordStartErrorCode, message: String) = onMic(false)
          override fun onWebRtcAudioRecordError(message: String) = onMic(false)
        }
      )
      .createAudioDeviceModule()
  private val factory =
    PeerConnectionFactory.builder()
      .setAudioDeviceModule(sound)
      .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl, true, true))
      .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl))
      .createPeerConnectionFactory()
  private val micSource = factory.createAudioSource(MediaConstraints())
  private val mic = factory.createAudioTrack("mic$id", micSource)
  /** Дорожка для сведённых голосов: без подавления эха и шума. Они сделаны для микрофона, а чужой голос приняли бы за помеху. */
  private val blendSource = factory.createAudioSource(MediaConstraints().apply { for (name in PROCESSING) mandatory.add(MediaConstraints.KeyValuePair(name, "false")) })
  private val blend = factory.createAudioTrack("blend$id", blendSource)
  private var speech: RtpSender? = null
  private val pictureSource = factory.createVideoSource(false)
  private val picture = factory.createVideoTrack("picture$id", pictureSource)
  private val connection: PeerConnection

  @Volatile private var hosted = false
  @Volatile private var closed = false
  /** Место под видео; null — ещё не договорились или собеседник видео не умеет. */
  private var video: RtpSender? = null
  private var voice: AudioTrack? = null
  private var remote: VideoTrack? = null
  /** Включена ли картинка у собеседника. Сказать об этом он может раньше, чем WebRTC отдаст нам саму дорожку. */
  private var theirs = false
  private var theirScreen = false
  /** Что слать на место видео: последнее желание, пока не договорились. */
  private var wanted = false
  private var screen = false
  private var sent: Pair<Boolean, Boolean>? = null

  /** Кому ещё нужна картинка собеседника: экрану и другим участникам. */
  private val watchers = java.util.concurrent.CopyOnWriteArraySet<VideoSink>()
  private val relay = VideoSink { frame -> for (one in watchers) one.onFrame(frame) }
  private val ear = AudioTrackSink { data, _, rate, channels, frames, _ -> mixer()?.heard(id, data, rate, channels, frames) }

  /** Сюда приходит картинка, которую надо слать собеседнику: своя камера или другой участник. */
  val feed = VideoSink { frame: VideoFrame -> if (!closed) pictureSource.capturerObserver.onFrameCaptured(frame) }

  init {
    val config = PeerConnection.RTCConfiguration(ICE.map { PeerConnection.IceServer.builder(it).createIceServer() })
    config.sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
    // Телефон ушёл с Wi-Fi в мобильную сеть: новый адрес уходит собеседнику посреди разговора
    config.continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
    connection = factory.createPeerConnection(config, Watcher())!!
    speech = connection.addTrack(mic, listOf(STREAM))
    pictureSource.capturerObserver.onCapturerStarted(true)
  }

  /** Начать договариваться о пути. Это делает тот, кто звонил. */
  fun offer() = safely {
    preferH264(connection.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO, RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.SEND_RECV, listOf(STREAM))))
    describe()
  }

  /** Сообщение окна собеседника. */
  fun take(data: JSONObject) = safely {
    when (data.optString("type")) {
      "ice" -> {
        val one = data.getJSONObject("candidate")
        // Адрес без описания мог остаться только от прошлого входа в групповой звонок
        if (connection.remoteDescription != null) connection.addIceCandidate(IceCandidate(one.optString("sdpMid", "0"), one.optInt("sdpMLineIndex"), one.optString("candidate")))
      }
      "camera" -> {
        theirs = data.optBoolean("on")
        theirScreen = theirs && data.optBoolean("screen")
        tellPicture()
      }
      "offer" -> {
        await { connection.setRemoteDescription(it, SessionDescription(SessionDescription.Type.OFFER, withShortFrames(data.getString("sdp")))) }
        val place = videoPlace()
        if (place != null) {
          place.direction = RtpTransceiver.RtpTransceiverDirection.SEND_RECV
          place.sender.setStreams(listOf(STREAM))
          preferH264(place)
        }
        describe()
        agreed(place?.sender)
      }
      "answer" -> {
        await { connection.setRemoteDescription(it, SessionDescription(SessionDescription.Type.ANSWER, withShortFrames(data.getString("sdp")))) }
        // Сборка до 0.6.0 место под видео принимает, но своего не предлагает и чужое не показывает
        val place = videoPlace()
        agreed(if (place?.currentDirection == RtpTransceiver.RtpTransceiverDirection.SEND_RECV) place.sender else null)
      }
      // Остальное — от сборки новее нашей: разговору это не мешает
    }
  }

  /** Есть ли что слать на место видео и экран ли это. Сами кадры приходят в feed. */
  fun show(on: Boolean, isScreen: Boolean) = safely {
    wanted = on
    screen = on && isScreen
    apply()
  }

  /** Разговор стал групповым: картинка идёт многим, и каждому скромнее. */
  fun limit() = safely {
    group = true
    video?.let(::limitRate)
  }

  /** Голоса сводим мы (или снова нет): вместо микрофона собеседнику идёт общий звук. */
  fun host(on: Boolean) = safely {
    hosted = on
    sound.setAudioRecordEnabled(!on)
    speech?.setTrack(if (on) blend else mic, false)
    voice?.run { if (on) addSink(ear) else removeSink(ear) }
  }

  fun mute(on: Boolean) = sound.setMicrophoneMute(on)

  fun watch(sink: VideoSink) {
    watchers.add(sink)
  }

  fun unwatch(sink: VideoSink) {
    watchers.remove(sink)
  }

  fun stats(done: (Map<String, Any>) -> Unit) = connection.getStats { report -> done(report.statsMap) }

  fun close() {
    if (closed) return
    closed = true
    watchers.clear()
    runCatching { voice?.removeSink(ear) }
    runCatching { remote?.removeSink(relay) }
    for (step in listOf<() -> Unit>({ connection.dispose() }, { picture.dispose() }, { pictureSource.dispose() }, { mic.dispose() }, { micSource.dispose() }, { blend.dispose() }, { blendSource.dispose() }, { factory.dispose() }, { sound.release() })) {
      runCatching(step).onFailure { Log.w(TAG, "звонок: соединение закрылось не целиком", it) }
    }
  }

  // ---------------------------------------------------------------- внутри

  /** Договорились. Камера, включённая раньше, показывает себя только теперь: сборке без видео его и не шлём. */
  private fun agreed(sender: RtpSender?) {
    video = sender
    tell(JSONObject().put("line", id).put("video", sender != null))
    if (sender != null) limitRate(sender)
    apply()
  }

  private fun apply() {
    val sender = video ?: return
    val now = wanted to screen
    if (now == sent || (sent == null && !wanted)) return
    sent = now
    sender.setTrack(if (wanted) picture else null, false)
    limitRate(sender)
    signal(JSONObject().put("type", "camera").put("on", wanted).apply { if (screen) put("screen", true) })
  }

  private fun limitRate(sender: RtpSender) {
    val parameters = sender.parameters
    val rate = if (!group) VIDEO_RATE else if (screen) GROUP_SCREEN else GROUP_CAMERA
    for (encoding in parameters.encodings) encoding.maxBitrateBps = rate
    // Откажет — видео будет мельче, а разговору это не мешает
    sender.parameters = parameters
  }

  private fun videoPlace() = connection.transceivers.find { it.mediaType == MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO }

  /** H.264 первым: его сжимает отдельная микросхема телефона, и батарея расходуется медленнее. */
  private fun preferH264(place: RtpTransceiver) {
    val codecs = factory.getRtpReceiverCapabilities(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO).codecs
    place.setCodecPreferences(codecs.sortedBy { !it.mimeType.equals("video/H264", ignoreCase = true) })
  }

  private fun describe() {
    await { connection.setLocalDescription(it) }
    val own = connection.localDescription
    signal(JSONObject().put("type", own.type.canonicalForm()).put("sdp", withShortFrames(own.description)))
  }

  private fun tellPicture() = tell(JSONObject().put("line", id).put("picture", theirs && remote != null).put("screen", theirScreen))

  private fun signal(data: JSONObject) = tell(JSONObject().put("line", id).put("signal", data))

  private fun state(state: String) = tell(JSONObject().put("line", id).put("state", state))

  /** Не вышло договориться — звонок кончается, а не всё приложение. */
  private fun safely(step: () -> Unit) {
    if (closed) return
    try {
      step()
    } catch (err: Exception) {
      Log.w(TAG, "звонок: соединение не удалось", err)
      state("failed")
    }
  }

  /** Описание WebRTC ставит в своём потоке, а сообщения собеседника надо разбирать строго по очереди. */
  private fun await(step: (SdpObserver) -> Unit) {
    val done = CompletableFuture<Unit>()
    step(
      object : SdpObserver {
        override fun onCreateSuccess(description: SessionDescription) {}
        override fun onSetSuccess() { done.complete(Unit) }
        override fun onCreateFailure(message: String?) { done.completeExceptionally(IllegalStateException(message)) }
        override fun onSetFailure(message: String?) { done.completeExceptionally(IllegalStateException(message)) }
      }
    )
    done.get(10, TimeUnit.SECONDS)
  }

  private inner class Watcher : PeerConnection.Observer {
    private fun later(step: () -> Unit) = post { if (!closed) step() }

    override fun onIceCandidate(candidate: IceCandidate) {
      val one = JSONObject().put("candidate", candidate.sdp).put("sdpMid", candidate.sdpMid).put("sdpMLineIndex", candidate.sdpMLineIndex)
      later { signal(JSONObject().put("type", "ice").put("candidate", one)) }
    }

    override fun onConnectionChange(now: PeerConnection.PeerConnectionState) {
      val state =
        when (now) {
          PeerConnection.PeerConnectionState.CONNECTED -> "talking"
          PeerConnection.PeerConnectionState.DISCONNECTED -> "lost"
          PeerConnection.PeerConnectionState.FAILED -> "failed"
          else -> return
        }
      later { state(state) }
    }

    override fun onTrack(transceiver: RtpTransceiver) {
      val track = transceiver.receiver.track()
      later {
        if (track is VideoTrack) {
          remote = track.also { it.addSink(relay) }
          if (theirs) tellPicture()
        } else if (track is AudioTrack) voice = track.also { if (hosted) it.addSink(ear) }
      }
    }

    override fun onSignalingChange(state: PeerConnection.SignalingState) {}
    override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) {}
    override fun onIceConnectionReceivingChange(receiving: Boolean) {}
    override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) {}
    override fun onIceCandidatesRemoved(candidates: Array<IceCandidate>) {}
    override fun onAddStream(stream: MediaStream) {}
    override fun onRemoveStream(stream: MediaStream) {}
    override fun onDataChannel(channel: org.webrtc.DataChannel) {}
    override fun onRenegotiationNeeded() {}
    override fun onAddTrack(receiver: RtpReceiver, streams: Array<MediaStream>) {}
  }

  companion object {
    private const val TAG = "Kot"
    private const val STREAM = "kot"
    private const val ZERO: Byte = 0
    private val PROCESSING = listOf("googEchoCancellation", "googNoiseSuppression", "googAutoGainControl", "googHighpassFilter")
    /** Те же, что у компьютера (mediaLine.ts): через них устройство узнаёт свой внешний адрес. */
    private val ICE = listOf("stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478")
    private const val VIDEO_RATE = 2_500_000
    private const val GROUP_CAMERA = 600_000
    private const val GROUP_SCREEN = 1_000_000

    /** Просьба слать звук кусками по 10 мс, а не по 20: доходит раньше. Стоит в звуковом разделе описания. */
    fun withShortFrames(sdp: String): String {
      val clean = sdp.replace(Regex("(?m)^a=ptime:.*\r\n"), "")
      val from = clean.indexOf("m=audio")
      if (from < 0) return clean
      val next = clean.indexOf("\r\nm=", from)
      val at = if (next < 0) clean.length else next + 2
      return clean.substring(0, at) + "a=ptime:10\r\n" + clean.substring(at)
    }
  }
}
