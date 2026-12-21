package kot.core

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Служба в фоне: пока она работает, Android не останавливает Kot с закрытым окном, и сообщения приходят сразу.
 * Взамен система требует постоянное уведомление. Выключается в настройках Kot.
 */
class KotService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notice = notice()
    if (Build.VERSION.SDK_INT >= 34) startForeground(ID, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    else startForeground(ID, notice)
    KotEngine.start(this)
    // Остановила система (кончилась память) — она же запустит снова
    return START_STICKY
  }

  private fun notice(): Notification {
    val channel = NotificationChannel(CHANNEL, "На связи", NotificationManager.IMPORTANCE_MIN)
    channel.description = "Постоянное уведомление: пока оно есть, сообщения приходят и при закрытом Kot"
    channel.setShowBadge(false)
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    return Notification.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.kot_notice)
      .setContentTitle("Kot на связи")
      .setOngoing(true)
      .setShowWhen(false)
      .setContentIntent(Notices.open(this, null))
      .build()
  }

  companion object {
    private const val ID = 1
    private const val CHANNEL = "online"
    private const val WANTED = "kot.online"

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
