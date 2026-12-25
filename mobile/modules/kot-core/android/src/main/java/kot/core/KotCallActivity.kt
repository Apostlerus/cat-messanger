package kot.core

import android.Manifest
import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.Button
import android.widget.Chronometer
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Space
import android.widget.TextView
import org.json.JSONObject

/**
 * Экран звонка поверх замка телефона: кто звонит, «Ответить» и «Отклонить», а в разговоре — микрофон, динамик
 * и «Завершить». Больше здесь ничего нет намеренно: телефон заперт, и переписку поверх замка показывать нельзя.
 *
 * Телефон не заперт — после ответа сразу открывается обычное окно Kot. Kot закрыт кодом — ответить можно только там.
 */
class KotCallActivity : Activity() {
  private lateinit var name: TextView
  private lateinit var status: TextView
  private lateinit var clock: Chronometer
  private lateinit var ringing: View
  private lateinit var talking: View
  private lateinit var mute: Button
  private lateinit var speaker: Button
  private lateinit var page: View
  private val density by lazy { resources.displayMetrics.density }
  private val locked
    get() = getSystemService(KeyguardManager::class.java).isKeyguardLocked

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    Words.language(this)
    setShowWhenLocked(true)
    setTurnScreenOn(true)
    setContentView(build())
    if (state == null) asked(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    asked(intent)
  }

  override fun onStart() {
    super.onStart()
    KotCallService.watcher = { runOnUiThread(::draw) }
    draw()
  }

  override fun onStop() {
    KotCallService.watcher = null
    super.onStop()
  }

  // Телефон повернули: поля вокруг кнопок теперь другие
  override fun onConfigurationChanged(now: Configuration) {
    super.onConfigurationChanged(now)
    page.requestApplyInsets()
  }

  private fun asked(intent: Intent) {
    when (intent.action) {
      ACCEPT -> accept()
      // Нажали на само уведомление. Телефон не заперт — всё о звонке есть в обычном окне
      OPEN -> if (!locked) openKot()
    }
  }

  private fun accept() {
    val about = KotCallService.about ?: return finish()
    when {
      about.optBoolean("secret") -> openKot()
      checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED -> requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 1)
      else -> {
        KotCallService.press("accept")
        if (!locked) openKot()
      }
    }
  }

  // Отказали — звонок ждёт дальше: можно передумать или отклонить
  override fun onRequestPermissionsResult(code: Int, names: Array<out String>, results: IntArray) {
    if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) accept()
  }

  /** Обычное окно Kot. Телефон заперт — сначала его отпирают. */
  private fun openKot() {
    val open = { startActivity(packageManager.getLaunchIntentForPackage(packageName)).also { finish() } }
    if (!locked) return open()
    getSystemService(KeyguardManager::class.java)
      .requestDismissKeyguard(
        this,
        object : KeyguardManager.KeyguardDismissCallback() {
          override fun onDismissSucceeded() = open()
        }
      )
  }

  private fun draw() {
    val about = KotCallService.about
    val stage = KotCallService.stageOf(about)
    if (about == null || stage == null || stage == "missed") return finish()
    val incoming = stage == "incoming"
    val since = if (about.isNull("since")) null else about.getLong("since")
    name.text = KotCallService.nameOf(about)
    ringing.visibility = if (incoming) View.VISIBLE else View.GONE
    talking.visibility = if (incoming) View.GONE else View.VISIBLE
    status.visibility = if (since == null) View.VISIBLE else View.GONE
    status.text =
      when {
        incoming && about.optBoolean("video") -> Words.say("Видеозвонок", "Video call")
        incoming -> Words.say("Звонит вам", "Is calling you")
        else -> Words.say("Соединяем…", "Connecting…")
      }
    clock.visibility = if (since == null) View.GONE else View.VISIBLE
    if (since != null) {
      clock.base = SystemClock.elapsedRealtime() - (System.currentTimeMillis() - since)
      clock.start()
    } else clock.stop()
    paint(mute, if (about.optBoolean("muted")) ON else OFF)
    mute.text = if (about.optBoolean("muted")) Words.say("Включить микрофон", "Unmute") else Words.say("Выключить микрофон", "Mute")
    paint(speaker, if (about.optString("route") == CallSound.SPEAKER) ON else OFF)
  }

  // ---------------------------------------------------------------- вид

  private fun dp(value: Int) = (value * density).toInt()

  private fun build(): View {
    name = text(28f, Color.WHITE)
    status = text(17f, SOFT)
    clock = Chronometer(this).apply { style(17f, SOFT) }
    mute = button(Words.say("Выключить микрофон", "Mute"), OFF) { KotCallService.press("mute") }
    speaker = button(Words.say("Динамик", "Speaker"), OFF) { KotCallService.press("speaker") }
    ringing =
      row(button(Words.say("Отклонить", "Decline"), RED) { KotCallService.press("decline") }, button(Words.say("Ответить", "Answer"), GREEN) { accept() })
    talking = column(row(mute, speaker), row(button(Words.say("Завершить", "Hang up"), RED) { KotCallService.press("hangup") }, button(Words.say("Открыть Kot", "Open Kot"), OFF) { openKot() }))
    page = column(Space(this).apply { layoutParams = LinearLayout.LayoutParams(1, 0, 1f) }, name, status, clock, Space(this).apply { layoutParams = LinearLayout.LayoutParams(1, 0, 2f) }, ringing, talking)
    page.setOnApplyWindowInsetsListener { _, insets -> insets.also(::margins) }
    // На совсем маленьком экране с крупным шрифтом всё не помещается: тогда экран листается
    return ScrollView(this).apply {
      isFillViewport = true
      setBackgroundColor(BACK)
      addView(page)
    }
  }

  // Поля вокруг. На боку высоты мало, поэтому сверху и снизу они узкие, а кнопки Android стоят сбоку. С Android 15 окно
  // лежит и под ними, а раньше система сама его туда не пускает
  private fun margins(insets: WindowInsets) {
    val lying = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    val bars = if (Build.VERSION.SDK_INT >= 30) insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()) else null
    page.setPadding(
      dp(20) + (bars?.left ?: 0),
      if (lying) dp(8) + (bars?.top ?: 0) else dp(48),
      dp(20) + (bars?.right ?: 0),
      if (lying) dp(8) + (bars?.bottom ?: 0) else dp(56)
    )
  }

  private fun TextView.style(size: Float, color: Int) {
    textSize = size
    setTextColor(color)
    gravity = Gravity.CENTER
    setPadding(0, dp(4), 0, dp(4))
  }

  private fun text(size: Float, color: Int) = TextView(this).apply { style(size, color) }

  private fun column(vararg views: View) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    for (view in views) if (view.layoutParams == null) addView(view, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)) else addView(view)
  }

  // Кнопки ряда одной высоты и растут вместе с надписью: на небольшом экране или с крупным шрифтом она в две строки.
  // По первой строке ряд их не ровняет: двухстрочная съехала бы вниз, и низ у неё срезался бы
  private fun row(vararg views: View) = LinearLayout(this).apply {
    isBaselineAligned = false
    for (view in views) addView(view, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply { setMargins(dp(6), dp(6), dp(6), dp(6)) })
  }

  private fun button(label: String, color: Int, press: () -> Unit) = Button(this).apply {
    text = label
    textSize = 15f
    isAllCaps = false
    stateListAnimator = null
    minHeight = dp(60)
    setPadding(dp(6), dp(8), dp(6), dp(8))
    setTextColor(Color.WHITE)
    paint(this, color)
    setOnClickListener { press() }
  }

  private fun paint(button: Button, color: Int) {
    val shape = GradientDrawable().apply { cornerRadius = 30 * density; setColor(color) }
    button.background = RippleDrawable(ColorStateList.valueOf(0x40FFFFFF), shape, null)
  }

  companion object {
    const val SHOW = "kot.call.show"
    const val OPEN = "kot.call.open"
    const val ACCEPT = "kot.call.accept"
    private const val BACK = 0xFF17212B.toInt()
    private const val SOFT = 0xFF9FB3C8.toInt()
    private const val OFF = 0xFF2B3A4A.toInt()
    private const val ON = 0xFF3E88C7.toInt()
    private const val RED = 0xFFD64545.toInt()
    private const val GREEN = 0xFF3DA35D.toInt()
  }
}
