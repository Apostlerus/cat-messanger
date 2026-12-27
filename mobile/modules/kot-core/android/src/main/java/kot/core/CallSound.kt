package kot.core

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log

/**
 * Куда идёт звук звонка: к уху, в динамик, в наушники или в Bluetooth. Здесь же мелодия входящего и гудки.
 *
 * Пока идёт разговор, Android считает телефон занятым звонком: музыка замолкает, а кнопки громкости меняют громкость
 * разговора. У уха экран гаснет, чтобы щека ничего не нажала.
 */
internal class CallSound(private val context: Context, private val onRoute: (now: String, all: List<String>) -> Unit) {
  private val audio = context.getSystemService(AudioManager::class.java)
  private val main = Handler(Looper.getMainLooper())
  private val near: PowerManager.WakeLock? =
    context.getSystemService(PowerManager::class.java).run {
      if (isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "kot:call").apply { setReferenceCounted(false) } else null
    }
  private val focus =
    AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
      .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
      .setOnAudioFocusChangeListener {}
      .build()
  /** Подключили или вынули наушники. */
  private val devices =
    object : AudioDeviceCallback() {
      override fun onAudioDevicesAdded(added: Array<AudioDeviceInfo>) = changed(added.any { it.isSink && kindOf(it) in HEADSETS })
      override fun onAudioDevicesRemoved(removed: Array<AudioDeviceInfo>) = changed(false)
    }

  private var on = false
  private var route = EAR
  private var video = false
  private var ringing = false
  private var melody: Ringtone? = null
  private var beeps: MediaPlayer? = null

  @Synchronized
  fun open(withVideo: Boolean) {
    if (on) return
    on = true
    video = withVideo
    audio.requestAudioFocus(focus)
    audio.mode = AudioManager.MODE_IN_COMMUNICATION
    choose(best())
    audio.registerAudioDeviceCallback(devices, main)
  }

  @Synchronized
  fun close() {
    if (!on) return
    on = false
    audio.unregisterAudioDeviceCallback(devices)
    if (Build.VERSION.SDK_INT >= 31) audio.clearCommunicationDevice()
    else {
      stopBluetooth()
      @Suppress("DEPRECATION")
      audio.isSpeakerphoneOn = false
    }
    audio.mode = AudioManager.MODE_NORMAL
    audio.abandonAudioFocusRequest(focus)
    blank()
  }

  /** Камеру включили или выключили. На телефон с картинкой смотрят, к уху его не подносят. */
  @Synchronized
  fun video(now: Boolean) {
    if (video == now) return
    video = now
    if (now && route == EAR) choose(SPEAKER) else blank()
  }

  @Synchronized
  fun choose(to: String) {
    if (!on) return
    val all = routes()
    val next = if (to in all) to else best()
    if (Build.VERSION.SDK_INT >= 31) {
      val device = audio.availableCommunicationDevices.find { kindOf(it) == next }
      if (device != null && !audio.setCommunicationDevice(device)) Log.w("Kot", "звонок: звук не переключился на $next")
    } else {
      if (next == BLUETOOTH) startBluetooth() else stopBluetooth()
      @Suppress("DEPRECATION")
      audio.isSpeakerphoneOn = next == SPEAKER
    }
    route = next
    Log.i("Kot", "звонок: звук $route")
    blank()
    onRoute(route, all)
  }

  @Synchronized
  private fun changed(headset: Boolean) {
    if (!on) return
    // Надели наушники — звук сразу в них. Сняли те, что звучали, — туда, куда шёл бы без них
    if (headset || route !in routes()) choose(best()) else onRoute(route, routes())
  }

  private fun routes(): List<String> {
    val found = if (Build.VERSION.SDK_INT >= 31) audio.availableCommunicationDevices else audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).toList()
    val kinds = found.mapNotNull(::kindOf).distinct()
    // С проводными наушниками к уху телефон не подносят: Android сам его и не предлагает
    return ORDER.filter { it in kinds && !(it == EAR && WIRED in kinds) }
  }

  private fun best(): String {
    val all = routes()
    return listOf(BLUETOOTH, WIRED, if (video) SPEAKER else EAR, SPEAKER).firstOrNull { it in all } ?: SPEAKER
  }

  private fun kindOf(device: AudioDeviceInfo) =
    when (device.type) {
      AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> EAR
      AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> SPEAKER
      AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET -> WIRED
      AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET -> BLUETOOTH
      else -> null
    }

  @Suppress("DEPRECATION")
  private fun startBluetooth() {
    audio.startBluetoothSco()
    audio.isBluetoothScoOn = true
  }

  @Suppress("DEPRECATION")
  private fun stopBluetooth() {
    if (!audio.isBluetoothScoOn) return
    audio.isBluetoothScoOn = false
    audio.stopBluetoothSco()
  }

  private fun blank() {
    val near = near ?: return
    if (on && route == EAR && !video) near.acquire() else if (near.isHeld) near.release(PowerManager.RELEASE_FLAG_WAIT_FOR_NO_PROXIMITY)
  }

  // ---------------------------------------------------------------- мелодия и гудки

  /** Входящий: выбранная мелодия (Sounds) и вибрация. Телефон без звука — звонок тоже. */
  @Synchronized
  fun ring(video: Boolean) {
    if (ringing) return
    ringing = true
    val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    if (audio.ringerMode != AudioManager.RINGER_MODE_SILENT) {
      @Suppress("DEPRECATION")
      context.getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createWaveform(longArrayOf(0, 800, 1200), 0), attributes)
    }
    melody =
      Sounds.uri(context, if (video) "video" else "call")?.let { RingtoneManager.getRingtone(context, it) }?.apply {
        audioAttributes = attributes
        isLooping = true
        if (audio.ringerMode == AudioManager.RINGER_MODE_NORMAL) play()
      }
  }

  /** Гудки: у собеседника звонит. */
  @Synchronized
  fun beep() {
    if (beeps != null) return
    val uri = Sounds.uri(context, "outgoing") ?: return
    val player = MediaPlayer()
    beeps = player
    // Звуковой выход бывает занят, и гудков тогда нет: звонку это не мешает
    runCatching {
        player.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        player.setDataSource(context, uri)
        player.isLooping = true
        player.prepare()
        player.start()
      }
      .onFailure { Log.w("Kot", "звонок: гудков не будет", it) }
  }

  @Synchronized
  fun hush() {
    melody?.stop()
    if (ringing) context.getSystemService(Vibrator::class.java).cancel()
    ringing = false
    melody = null
    beeps?.release()
    beeps = null
  }

  companion object {
    const val EAR = "ear"
    const val SPEAKER = "speaker"
    const val WIRED = "wired"
    const val BLUETOOTH = "bluetooth"
    private val ORDER = listOf(EAR, SPEAKER, WIRED, BLUETOOTH)
    private val HEADSETS = listOf(WIRED, BLUETOOTH)
  }
}
