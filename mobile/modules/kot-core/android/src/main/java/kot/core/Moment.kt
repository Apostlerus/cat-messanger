package kot.core

import android.R
import android.app.Activity
import android.app.AlertDialog
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.res.Configuration
import android.view.ContextThemeWrapper
import java.util.Calendar
import java.util.Locale
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

/** День и час напоминания — окошками самой системы, по-русски и в цветах темы Kot. */
internal object Moment {
  /** Поменять у времени at день (kind = date) или час с минутами (time). null — передумали. Звать с главного потока. */
  suspend fun pick(activity: Activity, kind: String, at: Long, dark: Boolean): Long? = suspendCancellableCoroutine { wait ->
    val look = ContextThemeWrapper(activity, if (dark) R.style.Theme_DeviceDefault_Dialog_Alert else R.style.Theme_DeviceDefault_Light_Dialog_Alert)
    look.applyOverrideConfiguration(Configuration().apply { setLocale(Locale.forLanguageTag("ru")) })
    val time = Calendar.getInstance().apply { timeInMillis = at }
    var chosen: Long? = null
    val dialog: AlertDialog =
      if (kind == "date") {
        val set = DatePickerDialog.OnDateSetListener { _, year, month, day ->
          time.set(year, month, day)
          chosen = time.timeInMillis
        }
        DatePickerDialog(look, set, time.get(Calendar.YEAR), time.get(Calendar.MONTH), time.get(Calendar.DAY_OF_MONTH)).apply {
          datePicker.minDate = System.currentTimeMillis()
          // Число в шапке календарь пишет на языке телефона, пока ему не скажут о другом
          datePicker.dispatchConfigurationChanged(look.resources.configuration)
        }
      } else {
        val set = TimePickerDialog.OnTimeSetListener { _, hour, minute ->
          time.set(Calendar.HOUR_OF_DAY, hour)
          time.set(Calendar.MINUTE, minute)
          time.set(Calendar.SECOND, 0)
          time.set(Calendar.MILLISECOND, 0)
          chosen = time.timeInMillis
        }
        TimePickerDialog(look, set, time.get(Calendar.HOUR_OF_DAY), time.get(Calendar.MINUTE), true)
      }
    dialog.setOnDismissListener { if (wait.isActive) wait.resume(chosen) }
    wait.invokeOnCancellation { activity.runOnUiThread { dialog.dismiss() } }
    dialog.show()
  }
}
