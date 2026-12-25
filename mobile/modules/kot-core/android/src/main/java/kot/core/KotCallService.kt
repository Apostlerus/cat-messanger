package kot.core

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Person
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import org.json.JSONObject

/**
 * Служба на время разговора: без неё Android отнял бы микрофон и камеру, как только Kot свернут. Включается вместе
 * с ними. Отдельная от KotService: та работает всегда, а микрофон ей не нужен.
 *
 * Здесь же уведомления о звонке: входящий, идущий и пропущенный. Что показать, говорит phone/calls.js (call.show):
 *   stage   incoming, calling, ringing, active, missed или null
 *   title   кто звонит; secret — Kot закрыт кодом, и имени не видно
 *   front   Kot открыт на экране: звонок виден в нём самом
 *   video, camera, muted, route, since
 */
class KotCallService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val camera = intent?.getBooleanExtra(CAMERA, false) == true
    try {
      hold(this, camera)
    } catch (err: Exception) {
      // Звонок начали не с экрана: разговор пойдёт, пока Kot не свернут
      Log.w("Kot", "звонок: служба не запустилась", err)
      stopSelf()
    }
    // Процесс убили — разговора уже нет, и запускаться снова незачем
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    release()
    super.onDestroy()
  }

  /** Кнопка в уведомлении. */
  class Press : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      intent.action?.let(::press)
    }
  }

  companion object {
    private const val TALK = 5
    private const val RING = 6
    private const val MISSED = 7
    private const val CAMERA = "camera"

    private val main = Handler(Looper.getMainLooper())

    /** Что сейчас со звонком; null — ничего. Смотрит и экран поверх замка. */
    @Volatile var about: JSONObject? = null
      private set
    /** Экран поверх замка: ему говорят, что что-то изменилось. */
    @Volatile var watcher: (() -> Unit)? = null
    /** Служба держит микрофон: её уведомление можно менять. */
    private var running = false

    fun press(what: String) = KotEngine.call(JSONObject().put("press", what))

    fun stageOf(about: JSONObject?) = if (about == null || about.isNull("stage")) null else about.getString("stage")

    fun nameOf(about: JSONObject?): String = about?.optString("title")?.ifEmpty { null } ?: Words.say("Звонок в Kot", "Kot call")

    @Synchronized
    private fun hold(service: KotCallService, camera: Boolean) {
      if (Build.VERSION.SDK_INT >= 30) {
        val types = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or (if (camera) ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA else 0)
        service.startForeground(TALK, talk(service), types)
      } else service.startForeground(TALK, talk(service))
      running = true
    }

    @Synchronized
    private fun release() {
      running = false
    }

    fun start(context: Context, camera: Boolean) {
      // Не startForegroundService: звонок могли отменить раньше, чем служба проснётся, а за это Android закрывает приложение
      try {
        context.startService(Intent(context, KotCallService::class.java).putExtra(CAMERA, camera))
      } catch (err: IllegalStateException) {
        Log.w("Kot", "звонок: службу не запустить", err)
      }
    }

    fun stop(context: Context) {
      release()
      context.stopService(Intent(context, KotCallService::class.java))
    }

    @Synchronized
    fun show(context: Context, now: JSONObject) {
      Words.language(context)
      val stage = stageOf(now)
      about = if (stage == null) null else now
      val manager = context.getSystemService(NotificationManager::class.java)
      if (stage == "incoming" && !now.optBoolean("front")) {
        val notice = ring(context, now)
        post(manager, RING, notice)
        main.postDelayed({ insist(manager, now, notice) }, 300)
      } else manager.cancel(RING)
      if (stage == "missed") manager.notify(MISSED, missed(context, now)) else manager.cancel(MISSED)
      if (running && stage != null) post(manager, TALK, talk(context))
      watcher?.invoke()
    }

    /**
     * После смены обоев, темы или кнопок Android 16 теряет первое уведомление о звонке: система перечитывает оформление
     * Kot и спотыкается на собственной проверке прав. Второе такое же проходит. Об уведомлении службы она говорит
     * ошибкой, а о входящем молчит (в журнале «Cannot fix notification»): телефон звонил бы с тёмным экраном.
     */
    private fun post(manager: NotificationManager, id: Int, notice: Notification) =
      try {
        manager.notify(id, notice)
      } catch (err: SecurityException) {
        Log.w("Kot", "звонок: уведомление не принято, показываю снова", err)
        manager.notify(id, notice)
      }

    /** Входящий так и не показан — показать ещё раз. За это время его могли принять, отклонить или увидеть в самом Kot. */
    @Synchronized
    private fun insist(manager: NotificationManager, now: JSONObject, notice: Notification) {
      if (about !== now || manager.activeNotifications.any { it.id == RING }) return
      Log.w("Kot", "звонок: уведомление потерялось, показываю снова")
      post(manager, RING, notice)
    }

    private fun channel(context: Context, id: String, name: String, importance: Int): String {
      // Мелодию играет CallSound: у уведомления она прозвучала бы один раз
      val channel = NotificationChannel(id, name, importance).apply { setSound(null, null) }
      context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
      return id
    }

    private fun button(context: Context, what: String): PendingIntent =
      PendingIntent.getBroadcast(context, 0, Intent(context, Press::class.java).setAction(what), PendingIntent.FLAG_IMMUTABLE)

    /** Экран звонка (KotCallActivity) и что на нём сделать сразу. */
    private fun screen(context: Context, action: String): PendingIntent {
      val intent = Intent(context, KotCallActivity::class.java).setAction(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun person(about: JSONObject?) = Person.Builder().setName(nameOf(about)).setImportant(true).build()

    private fun ring(context: Context, about: JSONObject): Notification {
      val text = if (about.optBoolean("video")) Words.say("Видеозвонок", "Video call") else Words.say("Звонит вам", "Is calling you")
      val answer = screen(context, KotCallActivity.ACCEPT)
      val decline = button(context, "decline")
      val builder =
        Notification.Builder(context, channel(context, "calls", Words.say("Звонки", "Calls"), NotificationManager.IMPORTANCE_HIGH))
          .setSmallIcon(R.drawable.kot_notice)
          .setContentTitle(nameOf(about))
          .setContentText(text)
          .setCategory(Notification.CATEGORY_CALL)
          .setOngoing(true)
          .setContentIntent(screen(context, KotCallActivity.OPEN))
          // Телефон заперт или экран погас — вместо плашки сразу экран звонка
          .setFullScreenIntent(screen(context, KotCallActivity.SHOW), true)
          .addPerson(person(about))
      if (Build.VERSION.SDK_INT >= 31) builder.setStyle(Notification.CallStyle.forIncomingCall(person(about), decline, answer))
      else {
        val icon = Icon.createWithResource(context, R.drawable.kot_notice)
        builder.addAction(Notification.Action.Builder(icon, Words.say("Отклонить", "Decline"), decline).build())
        builder.addAction(Notification.Action.Builder(icon, Words.say("Ответить", "Answer"), answer).build())
      }
      return builder.build()
    }

    private fun talk(context: Context): Notification {
      val now = about
      val since = if (now == null || now.isNull("since")) null else now.getLong("since")
      val hangup = button(context, "hangup")
      val builder =
        Notification.Builder(context, channel(context, "talk", Words.say("Идущий звонок", "Ongoing call"), NotificationManager.IMPORTANCE_LOW))
          .setSmallIcon(R.drawable.kot_notice)
          .setContentTitle(nameOf(now))
          .setContentText(if (since == null) Words.say("Звоним…", "Calling…") else Words.say("Идёт разговор", "Call in progress"))
          .setCategory(Notification.CATEGORY_CALL)
          .setOngoing(true)
          .setContentIntent(Notices.open(context, null))
      if (since != null) builder.setWhen(since).setShowWhen(true).setUsesChronometer(true)
      if (Build.VERSION.SDK_INT >= 31) {
        builder.setStyle(Notification.CallStyle.forOngoingCall(person(now), hangup))
        builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
      } else builder.addAction(Notification.Action.Builder(Icon.createWithResource(context, R.drawable.kot_notice), Words.say("Завершить", "Hang up"), hangup).build())
      return builder.build()
    }

    private fun missed(context: Context, about: JSONObject) =
      Notification.Builder(context, channel(context, "missed", Words.say("Пропущенные звонки", "Missed calls"), NotificationManager.IMPORTANCE_DEFAULT))
        .setSmallIcon(R.drawable.kot_notice)
        .setContentTitle(nameOf(about))
        .setContentText(Words.say("Пропущенный звонок", "Missed call"))
        .setCategory(Notification.CATEGORY_MISSED_CALL)
        .setAutoCancel(true)
        .setContentIntent(Notices.open(context, null))
        .build()
  }
}
