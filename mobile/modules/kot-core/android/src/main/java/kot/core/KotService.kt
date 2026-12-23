package kot.core

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Служба в фоне: пока она работает, Android не останавливает Kot с закрытым окном, и сообщения приходят сразу.
 * Взамен система требует постоянное уведомление. Выключается в настройках Kot.
 *
 * Одной службы мало: экран погас — процессор засыпает, и ядро вместе с ним. На пакеты собеседника никто не отвечает,
 * через полминуты он теряет связь, а сообщение ждёт у него, пока телефон не возьмут в руки. Сервера, который разбудил
 * бы телефон, у Kot нет, поэтому служба не даёт процессору заснуть (AWAKE), пока есть сеть. В глубоком сне Android
 * слушает эту просьбу, только если Kot разрешено не беречь батарею (askUnrestricted).
 */
class KotService : Service() {
  private lateinit var awake: PowerManager.WakeLock
  /** Без сети ждать нечего: пусть телефон спит. */
  private val network = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) = keepAwake(true)
    override fun onLost(network: Network) = keepAwake(false)
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, AWAKE)
    awake.setReferenceCounted(false)
    getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
  }

  override fun onDestroy() {
    getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
    keepAwake(false)
    super.onDestroy()
  }

  // Сеть сообщает о себе из своего потока, а служба закрывается в главном
  @Synchronized
  private fun keepAwake(on: Boolean) {
    if (on) awake.acquire() else if (awake.isHeld) awake.release()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notice = notice()
    if (Build.VERSION.SDK_INT >= 34) startForeground(ID, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    else startForeground(ID, notice)
    KotEngine.start(this)
    // Остановила система (кончилась память) — она же запустит снова
    return START_STICKY
  }

  private fun notice(): Notification {
    Words.language(this)
    val channel = NotificationChannel(CHANNEL, Words.say("На связи", "Online"), NotificationManager.IMPORTANCE_MIN)
    channel.description = Words.say("Постоянное уведомление: пока оно есть, сообщения приходят и при закрытом Kot", "A permanent notification: while it is there, messages arrive even when Kot is closed")
    channel.setShowBadge(false)
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    return Notification.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.kot_notice)
      .setContentTitle(Words.say("Kot на связи", "Kot is online"))
      .setOngoing(true)
      .setShowWhen(false)
      .setContentIntent(Notices.open(this, null))
      .build()
  }

  companion object {
    private const val ID = 1
    private const val CHANNEL = "online"
    private const val WANTED = "kot.online"
    private const val AWAKE = "kot:online"

    /** Просили ли держать Kot на связи. null — человек ещё не решал. */
    fun wanted(context: Context): Boolean? = Prefs.get(context, WANTED)?.let { it == "yes" }

    fun set(context: Context, on: Boolean) {
      Prefs.set(context, WANTED, if (on) "yes" else "no")
      if (on) start(context) else context.stopService(Intent(context, KotService::class.java))
    }

    fun start(context: Context) {
      context.startForegroundService(Intent(context, KotService::class.java))
    }
  }
}

/** Телефон включили или Kot обновился: будильник напоминаний ставится заново, а служба запускается, если её не выключали. */
class KotStarter : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    KotWaker.arm(context)
    if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) Installer.updated(context)
    if (KotService.wanted(context) == true) KotService.start(context)
  }
}
