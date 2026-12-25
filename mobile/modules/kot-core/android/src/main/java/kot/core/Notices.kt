package kot.core

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import org.json.JSONArray
import org.json.JSONObject

/**
 * Уведомления о новых сообщениях и напоминания. Когда и какие показать, решает ядро: о сообщениях — core/notices.js,
 * о напоминаниях — phone/host.js. Что Kot обновился, говорит Installer.
 */
internal object Notices {
  private const val CHAT = "kot.chat"
  private const val MSG = "kot.msg"
  /** О каких напоминаниях уже звонили: имя уведомления, время напоминания и смахнул ли его человек. */
  private const val RUNG = "kot.rung"

  /** Вид уведомления. Номер у каждого свой: у «Kot на связи» (KotService) он первый. */
  private enum class Kind(val id: Int, val channel: String, val title: () -> String, val category: String) {
    MESSAGE(2, "messages", { Words.say("Сообщения", "Messages") }, Notification.CATEGORY_MESSAGE),
    REMINDER(3, "reminders", { Words.say("Напоминания", "Reminders") }, Notification.CATEGORY_REMINDER),
    UPDATE(4, "updates", { Words.say("Обновления", "Updates") }, Notification.CATEGORY_STATUS)
  }

  private fun kindOf(notice: JSONObject) = if (notice.getString("kind") == "reminder") Kind.REMINDER else Kind.MESSAGE

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  /** Открыть Kot; chat — сразу на этом чате (guests — на списке, где просьбы о чате), msg — на этом сообщении. */
  fun open(context: Context, chat: String?, msg: String? = null): PendingIntent {
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    if (chat != null) intent.putExtra(CHAT, chat).putExtra(MSG, msg)
    // Имя у каждой просьбы своё: иначе система посчитала бы все одной и той же
    intent.identifier = "$chat:$msg"
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun rung(context: Context) = JSONObject(Prefs.get(context, RUNG) ?: "{}")

  private fun remember(context: Context, rung: JSONObject) = Prefs.set(context, RUNG, if (rung.length() == 0) null else rung.toString())

  /** Видны ли человеку уведомления о сообщениях: в настройках Android можно выключить и все сразу, и только их. */
  fun allowed(context: Context): Boolean {
    val channel = manager(context).getNotificationChannel(Kind.MESSAGE.channel)
    return manager(context).areNotificationsEnabled() && channel?.importance != NotificationManager.IMPORTANCE_NONE
  }

  /**
   * notice: kind, tag, title, text и silent — без звука; у сообщения — chat и count, у напоминания — id чата, msg, at
   * и подписи кнопок actions. again — вслед за прежним, из той же пачки: пока то на экране, второй раз не звоним.
   */
  @Synchronized
  fun show(context: Context, notice: JSONObject) {
    val kind = kindOf(notice)
    val tag = notice.getString("tag")
    // Процесс запустился заново, а напоминание всё ещё ждёт. Второй раз оно не звонит, а смахнутое и не показывается:
    // о нём говорит полоса в самом Kot
    var silent = notice.optBoolean("silent")
    if (notice.has("at")) {
      val rung = rung(context)
      val before = rung.optJSONObject(tag)
      if (before != null && before.getLong("at") == notice.getLong("at")) {
        if (before.optBoolean("gone")) return
        silent = true
      } else remember(context, rung.put(tag, JSONObject().put("at", notice.getLong("at"))))
    }
    val chat = notice.optString(if (kind == Kind.REMINDER) "id" else "chat").ifEmpty { null }
    val msg = notice.optString("msg").ifEmpty { null }
    manager(context).createNotificationChannel(NotificationChannel(kind.channel, kind.title(), NotificationManager.IMPORTANCE_HIGH))
    val text = notice.getString("text")
    val builder =
      Notification.Builder(context, kind.channel)
        .setSmallIcon(R.drawable.kot_notice)
        .setContentTitle(notice.getString("title"))
        .setContentText(text)
        .setStyle(Notification.BigTextStyle().bigText(text))
        .setCategory(kind.category)
        .setNumber(notice.optInt("count"))
        .setAutoCancel(true)
        .setOnlyAlertOnce(notice.optBoolean("again"))
        .setContentIntent(open(context, chat, msg))
    // Так молчит и NotificationCompat: звенеть за всю группу поручено общему уведомлению, а его нет
    if (silent) builder.setGroup("silent").setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY)
    if (kind == Kind.REMINDER) builder.setDeleteIntent(KotWaker.dismissed(context, tag))
    val actions = notice.optJSONArray("actions") ?: JSONArray()
    for (i in 0 until actions.length()) {
      val press = KotWaker.button(context, chat!!, msg!!, i)
      builder.addAction(Notification.Action.Builder(null, actions.getString(i), press).build())
    }
    manager(context).notify(tag, kind.id, builder.build())
  }

  /** Что об этом напоминании уже звонили, остаётся: его убирает и замок. У следующего срабатывания время другое. */
  fun hide(context: Context, notice: JSONObject) = manager(context).cancel(notice.getString("tag"), kindOf(notice).id)

  /** Человек смахнул уведомление о напоминании. */
  @Synchronized
  fun dismissed(context: Context, tag: String) {
    val rung = rung(context)
    remember(context, rung.put(tag, (rung.optJSONObject(tag) ?: return).put("gone", true)))
  }

  /** Kot обновился по просьбе человека и потому закрылся: нажмите, чтобы вернуться. */
  fun updated(context: Context, version: String) {
    val kind = Kind.UPDATE
    Words.language(context)
    // Плашкой поверх экрана, но без звука: человек сам только что нажал «Обновить»
    manager(context).createNotificationChannel(NotificationChannel(kind.channel, kind.title(), NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null) })
    val notice =
      Notification.Builder(context, kind.channel)
        .setSmallIcon(R.drawable.kot_notice)
        .setContentTitle(Words.say("Kot обновлён до $version", "Kot updated to $version"))
        .setContentText(Words.say("Нажмите, чтобы открыть", "Tap to open"))
        .setCategory(kind.category)
        .setAutoCancel(true)
        .setContentIntent(open(context, null))
        .build()
    manager(context).notify(kind.id, notice)
  }

  /** Язык сменился: названия видов уведомлений в настройках Android — тоже. Те, которых ещё не было, не появляются. */
  fun rename(context: Context) {
    for (kind in Kind.entries) {
      val channel = manager(context).getNotificationChannel(kind.channel) ?: continue
      channel.name = kind.title()
      manager(context).createNotificationChannel(channel)
    }
  }

  /** Kot открыли: звать обратно незачем. */
  fun opened(context: Context) = manager(context).cancel(Kind.UPDATE.id)

  /** Убрать всё о переписке: «Kot на связи» и слово об обновлении остаются. */
  fun clear(context: Context) = remove(context) { (kind) -> kind != Kind.UPDATE }

  /** Из напоминаний оставить только эти. */
  @Synchronized
  fun keep(context: Context, tags: JSONArray) {
    val wanted = (0 until tags.length()).map(tags::getString)
    remove(context) { (kind, tag) -> kind == Kind.REMINDER && tag !in wanted }
    val rung = rung(context)
    rung.keys().asSequence().toList().filter { it !in wanted }.forEach(rung::remove)
    remember(context, rung)
  }

  private fun remove(context: Context, test: (Pair<Kind, String?>) -> Boolean) {
    for (shown in manager(context).activeNotifications) {
      val kind = Kind.entries.find { it.id == shown.id } ?: continue
      if (test(kind to shown.tag)) manager(context).cancel(shown.tag, shown.id)
    }
  }

  /** Что просит открыть нажатое уведомление: { id, msg }. Отвечает один раз. */
  fun take(intent: Intent?): Bundle? {
    val chat = intent?.getStringExtra(CHAT) ?: return null
    val asked = Bundle().apply {
      putString("id", chat)
      putString("msg", intent.getStringExtra(MSG))
    }
    intent.removeExtra(CHAT)
    return asked
  }
}
