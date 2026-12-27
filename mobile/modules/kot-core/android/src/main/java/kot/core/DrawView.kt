package kot.core

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.net.Uri
import android.view.MotionEvent
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import kotlin.concurrent.thread
import kotlin.math.max
import kotlin.math.min
import org.json.JSONObject

/**
 * Рисование пальцем: чистый лист или картинка, а поверх — слой штрихов. Правила те же, что у окна на компьютере
 * (renderer/src/features/draw-picture/lib/sheet.ts): ластик стирает только штрихи, картинку и цвет листа не трогает, а
 * всё сделанное лежит списком, по которому слой собирается заново после «Отменить» и «Вернуть».
 *
 * Рисует сам Android: через JS линия отставала бы от пальца. Кнопки, цвета и вопросы — у окна (features/draw-picture).
 */
internal class DrawView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  /** Что сделано: { done, undone, drawn } — сколько действий, сколько отменённых и есть ли что отправить. */
  private val onChange by EventDispatcher<Map<String, Any>>()
  private val onFail by EventDispatcher<Map<String, Any>>()

  private sealed interface Step
  /** Штрих. color null — это ластик. */
  private class Stroke(val color: Int?, val width: Float, x: Float, y: Float) : Step {
    /** Где палец и до какого места линия уже легла на слой. */
    var x = x
      private set
    var y = y
      private set
    var fromX = x
      private set
    var fromY = y
      private set
    /** Отрезок нулевой длины с круглыми концами — точка. */
    val path = Path().apply { moveTo(x, y); lineTo(x + 0.01f, y) }

    fun go(x: Float, y: Float, fromX: Float, fromY: Float) {
      this.x = x
      this.y = y
      this.fromX = fromX
      this.fromY = fromY
    }
  }
  private class Fill(val color: Int) : Step
  private object Clear : Step

  private val done = ArrayList<Step>()
  private val undone = ArrayList<Step>()
  private var now: Stroke? = null

  /** Картинка под рисунком; null — чистый лист. ready — уже ясно, что под рисунком и какого он размера. */
  private var base: Bitmap? = null
  private var ready = false
  private var asked: String? = null
  private var blank = false
  private var sheet = Color.WHITE
  private var strokes = 0
  private lateinit var layer: Bitmap
  private lateinit var pen: Canvas

  var eraser = false
  var color = Color.BLACK
  /** Толщина кисти на листе в 1280 точек: на картинке побольше растёт вместе с ней. */
  var brush = 10f

  private val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  private val smooth = Paint(Paint.FILTER_BITMAP_FLAG)
  /** Где рисунок внутри вида. */
  private val place = RectF()

  init {
    setWillNotDraw(false)
  }

  /** Что под рисунком: ticket — выбранная к отправке картинка, path — файл, пусто — чистый лист. */
  fun base(what: Map<String, String>) {
    val name = what.toString()
    if (name == asked) return
    asked = name
    blank = what.isEmpty()
    if (blank) {
      if (width > 0) start(null)
      return
    }
    thread {
      val opened = runCatching { Pictures.under(context, what["path"]?.let { Uri.fromFile(File(it)) } ?: Picked.uri(what.getValue("ticket"))) }
      post { opened.onSuccess(::start).onFailure { onFail(mapOf("text" to Words.say("Картинку не удалось открыть", "The picture could not be opened"))) } }
    }
  }

  private fun start(picture: Bitmap?) {
    base = picture
    // Лист — четыре к трём, как на компьютере, но лежит так же, как телефон
    val (w, h) = if (picture != null) picture.width to picture.height else if (height > width) SHORT to LONG else LONG to SHORT
    if (!ready || layer.width != w) {
      layer = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      pen = Canvas(layer)
    }
    ready = true
    fit()
    tell()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    // Пока на листе ничего нет, он ложится заново: окно раскладывается не с первого раза, да и телефон могут повернуть
    if (blank && w > 0 && done.isEmpty() && undone.isEmpty() && now == null) start(null)
    fit()
    // От края экрана начинают и штрих, а не только жест «Назад». Больше, чем Android разрешает, он не отдаст и сам
    systemGestureExclusionRects = listOf(Rect(0, 0, w, h))
  }

  private fun fit() {
    if (!ready || width == 0) return
    val scale = min(width.toFloat() / layer.width, height.toFloat() / layer.height)
    val (w, h) = layer.width * scale to layer.height * scale
    place.set((width - w) / 2, (height - h) / 2, (width + w) / 2, (height + h) / 2)
    invalidate()
  }

  // ---------------------------------------------------------------- штрихи

  private fun paintOf(stroke: Stroke) = ink.apply {
    strokeWidth = stroke.width
    color = stroke.color ?: Color.BLACK
    blendMode = if (stroke.color == null) BlendMode.CLEAR else BlendMode.SRC_OVER
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!ready) return true
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        parent?.requestDisallowInterceptTouchEvent(true)
        val scale = max(layer.width, layer.height) / LONG.toFloat()
        val stroke = Stroke(if (eraser) null else color, brush * scale * (if (eraser) ERASER_SCALE else 1f), sheetX(event.x), sheetY(event.y))
        now = stroke
        pen.drawPath(stroke.path, paintOf(stroke))
      }
      MotionEvent.ACTION_MOVE -> {
        for (i in 0 until event.historySize) go(event.getHistoricalX(0, i), event.getHistoricalY(0, i))
        go(event.x, event.y)
      }
      // Ведёт первый палец: подняли его — штрих кончился, что бы ни делали остальные. Где подняли, там и конец линии
      MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> if (event.actionIndex == 0) {
        go(event.x, event.y)
        end()
      }
      MotionEvent.ACTION_CANCEL -> end()
    }
    invalidate()
    return true
  }

  private fun sheetX(x: Float) = (x - place.left) * layer.width / place.width()
  private fun sheetY(y: Float) = (y - place.top) * layer.height / place.height()

  /** Точки пальца редкие: между их серединами линия идёт дугой, и углов на ней не видно. */
  private fun go(screenX: Float, screenY: Float) {
    val stroke = now ?: return
    val (x, y) = sheetX(screenX) to sheetY(screenY)
    if (x == stroke.x && y == stroke.y) return
    val (midX, midY) = (stroke.x + x) / 2 to (stroke.y + y) / 2
    val piece = Path().apply { moveTo(stroke.fromX, stroke.fromY); quadTo(stroke.x, stroke.y, midX, midY) }
    stroke.path.quadTo(stroke.x, stroke.y, midX, midY)
    stroke.go(x, y, midX, midY)
    pen.drawPath(piece, paintOf(stroke))
  }

  private fun end() {
    val stroke = now ?: return
    now = null
    stroke.path.lineTo(stroke.x, stroke.y)
    pen.drawLine(stroke.fromX, stroke.fromY, stroke.x, stroke.y, paintOf(stroke))
    push(stroke)
  }

  // ---------------------------------------------------------------- действия

  private fun push(step: Step) {
    done.add(step)
    undone.clear()
    if (step is Stroke) {
      // Он уже на слое
      strokes++
      tell()
    } else rebuild()
  }

  fun undo() {
    undone.add(done.removeLastOrNull() ?: return)
    rebuild()
  }

  fun redo() {
    done.add(undone.removeLastOrNull() ?: return)
    rebuild()
  }

  fun fill(color: Int) = push(Fill(color))
  fun clear() = push(Clear)

  /** Слой заново, по списку: видно то, что сделано после последнего «Очистить». */
  private fun rebuild() {
    now = null
    layer.eraseColor(Color.TRANSPARENT)
    sheet = Color.WHITE
    strokes = 0
    for (step in done.drop(done.indexOfLast { it is Clear } + 1)) {
      when (step) {
        is Stroke -> pen.drawPath(step.path, paintOf(step)).also { strokes++ }
        is Fill -> sheet = step.color
        is Clear -> {}
      }
    }
    tell()
    invalidate()
  }

  private fun tell() = onChange(mapOf("done" to done.size, "undone" to undone.size, "drawn" to (strokes > 0 || (base == null && sheet != Color.WHITE))))

  // ---------------------------------------------------------------- картинка

  private fun compose(canvas: Canvas, to: RectF) {
    val picture = base
    if (picture == null) canvas.drawRect(to, Paint().apply { color = sheet }) else canvas.drawBitmap(picture, null, to, smooth)
    canvas.drawBitmap(layer, null, to, smooth)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (!ready) return
    compose(canvas, place)
    // От последней середины до пальца линия ещё не дорисована: на экране она прямая
    val stroke = now ?: return
    if (stroke.color == null) return
    canvas.save()
    canvas.clipRect(place)
    canvas.translate(place.left, place.top)
    canvas.scale(place.width() / layer.width, place.height() / layer.height)
    canvas.drawLine(stroke.fromX, stroke.fromY, stroke.x, stroke.y, paintOf(stroke))
    canvas.restore()
  }

  /** Готовый рисунок — выбранной к отправке картинкой: ярлыки, как у Picked.offer. Зовут не из главного потока. */
  fun finish(): JSONObject {
    check(ready) { Words.say("Рисунок не удалось сохранить", "The drawing could not be saved") }
    val whole = Bitmap.createBitmap(layer.width, layer.height, Bitmap.Config.ARGB_8888)
    try {
      compose(Canvas(whole), RectF(0f, 0f, whole.width.toFloat(), whole.height.toFloat()))
      val file = Picked.shot(context, ".png")
      file.outputStream().use { whole.compress(Bitmap.CompressFormat.PNG, 100, it) }
      return Picked.offer(listOf(Uri.fromFile(file)), "drawing", file)
    } finally {
      whole.recycle()
    }
  }

  private companion object {
    const val LONG = 1280
    const val SHORT = 960
    const val ERASER_SCALE = 2f
  }
}
