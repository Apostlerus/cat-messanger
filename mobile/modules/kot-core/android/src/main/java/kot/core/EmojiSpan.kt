package kot.core

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.Spanned
import android.text.style.ReplacementSpan
import android.view.View
import android.view.ViewGroup
import android.view.inspector.WindowInspector
import android.widget.TextView
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.fabric.FabricUIManager
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.common.UIManagerType
import com.facebook.react.views.text.internal.span.TextEffectSpan
import java.lang.ref.WeakReference
import java.util.WeakHashMap
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Эмодзи картинкой внутри строки. Сам знак или код «:)» остаётся в тексте: его копируют, ищут и читают вслух как были,
 * картинка стоит вместо него только на экране.
 *
 * name — имя картинки Fluent или ICQ и имя колобка. field — эмодзи стоит в поле ввода (FieldView).
 *
 * Размеры и место в строке — как в окне (Emoji.module.css): картинка Fluent в 1,3 высоты шрифта, у колобка на высоту
 * шрифта приходится 14 его точек.
 */
@OptIn(UnstableReactNativeAPI::class)
internal class EmojiSpan(val name: String, private val field: Boolean = false) : ReplacementSpan(), TextEffectSpan {
  private val smiley = if (name.startsWith(ICQ)) EmojiArt.smiley(name.substring(ICQ.length)) else null
  /** Надпись, в которой стоит эмодзи: её и перерисовывать. Находит её EmojiStage. */
  var host: WeakReference<View>? = null

  /** Это колобок: в тексте он записан кодом вроде «:)». */
  val code get() = smiley != null
  val moves get() = smiley != null && smiley.moves && ValueAnimator.areAnimatorsEnabled()
  fun left(now: Long) = smiley?.left(now) ?: Long.MAX_VALUE

  private fun side(em: Float) = (1.3f * em).roundToInt()
  private fun dot(em: Float) = max(1, (em / 14).roundToInt())
  private fun gap(em: Float) = (0.04f * em).roundToInt()
  /** Насколько картинка опускается ниже строки, на которой стоят буквы. */
  private fun drop(em: Float) = ((if (smiley == null) 0.3f else 0.4f) * em).roundToInt()

  override fun getSize(paint: Paint, text: CharSequence?, start: Int, end: Int, fm: Paint.FontMetricsInt?): Int {
    val em = paint.textSize
    val width = if (smiley == null) side(em) else smiley.width * dot(em)
    val height = if (smiley == null) side(em) else smiley.height * dot(em)
    if (fm != null) {
      // Высокому рисунку строка раздвигается, буквам — остаётся, как была
      fm.ascent = min(fm.ascent, drop(em) - height)
      fm.top = min(fm.top, fm.ascent)
      fm.descent = max(fm.descent, drop(em))
      fm.bottom = max(fm.bottom, fm.descent)
    }
    // Пока надпись меряют, картинка успеет распаковаться
    if (smiley == null && !field) EmojiArt.fluent(name, side(em), null)
    return width + 2 * gap(em)
  }

  override fun draw(canvas: Canvas, text: CharSequence?, start: Int, end: Int, x: Float, top: Int, y: Int, bottom: Int, paint: Paint) {
    val em = paint.textSize
    if (smiley == null) {
      val side = side(em)
      val picture = if (field) EmojiArt.load(name, side) else EmojiArt.fluent(name, side) { EmojiStage.show(this) }
      if (picture == null) return
      val left = x + gap(em)
      val floor = (y + drop(em)).toFloat()
      EmojiArt.draw(canvas, picture, RectF(left, floor - side, left + side, floor))
    } else if (!field || !moves) {
      // Подвижного колобка в поле рисует FieldView: перерисовать кусок редактируемого текста Android даёт только вместе
      // с новой раскладкой всех строк
      paint(canvas, x, y, em)
      if (moves) EmojiStage.drawn(this)
    }
  }

  /** Колобок в строке: x — где начинается его место, y — строка, на которой стоят буквы. */
  fun paint(canvas: Canvas, x: Float, y: Int, em: Float) {
    if (smiley == null) return
    val dot = dot(em)
    val now = if (moves) SystemClock.uptimeMillis() else 0
    smiley.draw(canvas, (x + gap(em)).roundToInt(), y + drop(em) - smiley.height * dot, dot, now)
  }

  companion object {
    const val ICQ = "icq/"

    /** Научить надписи React Native эффекту «kot-emoji»: в него окно оборачивает эмодзи (mobile/src/shared/emoji). */
    fun register(context: Context) {
      val manager = UIManagerHelper.getUIManager(context as ReactContext, UIManagerType.FABRIC) as FabricUIManager
      manager.textEffectRegistry.register("kot-emoji") { props -> EmojiSpan(props!!.getString("name")!!) }
    }
  }
}

/**
 * Перерисовывает надписи с колобками ровно к смене их кадров и только те, что видны. Чего на экране нет, то стоит: батарею
 * анимация не ест.
 *
 * Эмодзи рисует сама надпись, и кто она, он не знает: на первом рисунке её ищут в открытых окнах. Всё это — в главном
 * потоке.
 */
internal object EmojiStage {
  /** Чаще не перерисовываем, сколько бы колобков ни было видно. */
  private const val STEP = 40L
  /** Как часто смотрим, не вернулся ли ушедший за край колобок. */
  private const val LOOK = 400L

  private val hand = Handler(Looper.getMainLooper())
  /** Надпись — когда у неё сменится кадр. */
  private val hosts = WeakHashMap<View, Long>()
  private val lost = ArrayList<EmojiSpan>()
  private val edge = Rect()
  private var searching = false
  private var going = false

  /** Колобка нарисовали: дальше он двигается. */
  fun drawn(span: EmojiSpan) {
    val host = span.host?.get()
    if (host == null) find(span) else follow(host)
  }

  /** Картинка распаковалась: показать её. */
  fun show(span: EmojiSpan) {
    val host = span.host?.get()
    if (host == null) find(span) else host.invalidate()
  }

  fun follow(host: View) {
    if (host !in hosts) hosts[host] = 0
    if (!going) go(STEP)
  }

  private fun find(span: EmojiSpan) {
    lost += span
    if (searching) return
    searching = true
    hand.post {
      searching = false
      for (root in WindowInspector.getGlobalWindowViews()) walk(root)
      val found = lost.toList()
      lost.clear()
      for (one in found) {
        val host = one.host?.get() ?: continue
        host.invalidate()
        if (one.moves) follow(host)
      }
    }
  }

  private fun walk(view: View) {
    if (view is TextView) (view.text as? Spanned)?.let { text -> for (one in text.getSpans(0, text.length, EmojiSpan::class.java)) one.host = WeakReference(view) }
    if (view is ViewGroup) for (index in 0 until view.childCount) walk(view.getChildAt(index))
  }

  /** Подвижные колобки надписи: все или только те, что в строках, видных на экране. shown — какая часть надписи видна. */
  private fun moving(host: View, shown: Rect? = null): List<EmojiSpan> {
    if (host is FieldView) return host.moving()
    val text = (host as? TextView)?.text as? Spanned ?: return emptyList()
    val layout = host.layout
    val from = if (shown == null || layout == null) 0 else layout.getLineStart(layout.getLineForVertical(shown.top - host.totalPaddingTop))
    val to = if (shown == null || layout == null) text.length else layout.getLineEnd(layout.getLineForVertical(shown.bottom - host.totalPaddingTop))
    return text.getSpans(from, to, EmojiSpan::class.java).filter { it.moves }
  }

  private fun go(after: Long) {
    going = true
    hand.postDelayed(::step, after)
  }

  private fun step() {
    going = false
    val now = SystemClock.uptimeMillis()
    var wait = Long.MAX_VALUE
    for (host in hosts.keys.toList()) {
      val due = hosts.getValue(host)
      // Кадр ещё не кончился. Видна ли надпись, смотрим только в срок: в панели их десятки, и проверка недешёвая
      if (now < due) {
        wait = min(wait, due - now)
        continue
      }
      if (!host.isAttachedToWindow) {
        hosts.remove(host)
        continue
      }
      // Kot свёрнут или экран погас. Вернутся — надписи нарисуются заново, и drawn снова всё запустит
      if (host.windowVisibility != View.VISIBLE) continue
      if (moving(host).isEmpty()) {
        hosts.remove(host)
        continue
      }
      // Длинное сообщение видно не целиком: пока его колобки за краем, перерисовывать нечего
      val seen = if (host.isShown && host.getLocalVisibleRect(edge)) moving(host, edge) else emptyList()
      if (seen.isNotEmpty()) host.invalidate()
      val left = seen.minOfOrNull { it.left(now) } ?: LOOK
      hosts[host] = now + left
      wait = min(wait, left)
    }
    if (wait != Long.MAX_VALUE) go(max(STEP, wait))
  }
}
