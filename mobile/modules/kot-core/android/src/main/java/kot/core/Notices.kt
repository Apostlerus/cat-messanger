package kot.core

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/** Уведомления о новых сообщениях. Когда и какие показать, решает phone/notices.js: он знает, что уже прочитано. */
internal object Notices {
  const val CHAT = "kot.chat"
  private const val CHANNEL = "messages"
  private const val ID = 2

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  /** Открыть Kot; chat — сразу на этом чате. */
  fun open(context: Context, chat: String?): PendingIntent {
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    if (chat != null) intent.putExtra(CHAT, chat)
    // Номер у каждого чата свой: иначе система посчитала бы все просьбы одной и той же
    return PendingIntent.getActivity(context, chat.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  fun show(context: Context, tag: String, chat: String?, title: String, text: String, count: Int) {
    val channel = NotificationChannel(CHANNEL, "Сообщения", NotificationManager.IMPORTANCE_HIGH)
    manager(context).createNotificationChannel(channel)
    val notice =
      Notification.Builder(context, CHANNEL)
        .setSmallIcon(R.drawable.kot_notice)
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(Notification.BigTextStyle().bigText(text))
        .setCategory(Notification.CATEGORY_MESSAGE)
        .setNumber(count)
        .setAutoCancel(true)
        .setContentIntent(open(context, chat))
        .build()
    manager(context).notify(tag, ID, notice)
  }

  fun hide(context: Context, tag: String) = manager(context).cancel(tag, ID)

  /** Убрать все уведомления о сообщениях. «Kot на связи» остаётся: у него другой номер. */
  fun clear(context: Context) = manager(context).activeNotifications.filter { it.id == ID }.forEach { manager(context).cancel(it.tag, ID) }

  /** Какой чат просит открыть нажатое уведомление. Отвечает один раз. */
  fun take(intent: Intent?): String? = intent?.getStringExtra(CHAT)?.also { intent.removeExtra(CHAT) }
}
