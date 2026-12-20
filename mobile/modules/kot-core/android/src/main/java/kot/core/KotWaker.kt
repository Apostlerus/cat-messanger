package kot.core

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.util.Log
import org.json.JSONObject

/**
 * Будит Kot, когда пора напомнить и когда в уведомлении о напоминании нажали кнопку. Запоминает, какое смахнули.
 *
 * Пока телефон лежит без дела, процессор спит, и таймеры ядра стоят вместе с ним. Вовремя его поднимает только
 * будильник системы. Процесса к этому времени может и не быть: тогда он запускается заново. О чём напоминание,
 * здесь неизвестно: вне ядра лежит только время.
 */
class KotWaker : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ALARM -> wake(context, "alarm", JSONObject(), ALARM_LIMIT)
      DISMISSED -> Notices.dismissed(context, intent.getStringExtra("tag") ?: return)
      BUTTON -> {
        val params = JSONObject().put("id", intent.getStringExtra("id")).put("msg", intent.getStringExtra("msg")).put("button", intent.getIntExtra("button", -1))
        wake(context, "button", params, BUTTON_LIMIT)
      }
    }
  }

  private fun wake(context: Context, what: String, params: JSONObject, limit: Long) {
    val pending = goAsync()
    val awake = context.getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kot:waker")
    awake.acquire(ALARM_LIMIT)
    try {
      if (KotService.wanted(context) == true) KotService.start(context)
    } catch (err: Exception) {
      // Из фона служба запускается не всегда. Напомнить можно и без неё
      Log.w("Kot", "служба не запустилась", err)
    }
    KotEngine.start(context)
    KotEngine.tell(what, params, limit) {
      if (awake.isHeld) awake.release()
      pending.finish()
    }
  }

  companion object {
    private const val ALARM = "kot.ALARM"
    private const val BUTTON = "kot.BUTTON"
    private const val DISMISSED = "kot.DISMISSED"
    /** Когда сработает следующее напоминание, в миллисекундах. */
    private const val AT = "kot.alarm"
    /** Сколько миллисекунд система ждёт ответа: на будильник — минуту, на кнопку — десять секунд. Берём меньше. */
    private const val ALARM_LIMIT = 50_000L
    private const val BUTTON_LIMIT = 9_000L

    private fun intent(context: Context, action: String) = Intent(context, KotWaker::class.java).setAction(action)

    private fun pending(context: Context, intent: Intent) =
      PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** Нажата кнопка с этим номером в уведомлении о напоминании msg чата id. */
    fun button(context: Context, id: String, msg: String, button: Int): PendingIntent =
      pending(context, intent(context, BUTTON).setIdentifier("$id:$msg:$button").putExtra("id", id).putExtra("msg", msg).putExtra("button", button))

    /** Уведомление о напоминании с этим именем смахнули. */
    fun dismissed(context: Context, tag: String): PendingIntent = pending(context, intent(context, DISMISSED).setIdentifier(tag).putExtra("tag", tag))

    /** Разбудить в это время; null — будить незачем. */
    fun set(context: Context, at: Long?) {
      Prefs.set(context, AT, at?.toString())
      arm(context)
    }

    /** Поставить будильник на записанное время: система забывает его, когда телефон выключают и когда Kot обновляется. */
    fun arm(context: Context) {
      val manager = context.getSystemService(AlarmManager::class.java)
      val ring = pending(context, intent(context, ALARM))
      val at = Prefs.get(context, AT)?.toLongOrNull()
      if (at == null) manager.cancel(ring)
      else if (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()) manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
      else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
    }
  }
}
