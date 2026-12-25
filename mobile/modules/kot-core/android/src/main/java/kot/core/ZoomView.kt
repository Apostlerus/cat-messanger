package kot.core

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.animation.DecelerateInterpolator
import android.widget.OverScroller
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * Картинка под пальцами: двумя её увеличивают и уменьшают, одним двигают, двойным нажатием приближают и возвращают.
 *
 * Внутри лежит обычная картинка React Native во весь вид (resizeMode contain): её одну и двигаем, средствами самого
 * Android. Через JS каждый шаг отставал бы от пальцев.
 *
 * Без рамки картинку показывают целиком, и за край экрана она не уходит. С рамкой (frame) выбирают квадрат посередине:
 * картинка закрывает его всегда, а какой её кусок в нём сейчас, говорит onCrop.
 *
 * Все места считаются от середины вида: у нетронутой картинки сдвиг нулевой.
 */
internal class ZoomView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onTap by EventDispatcher<Map<String, Any>>()
  private val onCrop by EventDispatcher<Map<String, Double>> { 0 }

  private var picture = 0f to 0f
  /** Сторона рамки в точках экрана; 0 — рамки нет. */
  private var frame = 0f

  /** Размер картинки, когда она вписана в вид целиком. */
  private var wide = 0f
  private var tall = 0f
  /** Во сколько раз её можно увеличить: меньше least она не бывает, near — сколько даёт двойное нажатие. */
  private var least = 1f
  private var near = 2f
  private var most = 4f

  private var zoom = 1f
  private var moveX = 0f
  private var moveY = 0f

  /** Где были пальцы в прошлый раз: место между ними и расстояние до него. raw — увеличение, которого просят пальцы. */
  private var heldX = 0f
  private var heldY = 0f
  private var held = 0f
  private var raw = 1f
  private var moving = false
  /** Это касание — второе нажатие подряд: картинка уже едет сама, и палец её не ведёт. */
  private var twice = false

  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val fling = ViewConfiguration.get(context).scaledMinimumFlingVelocity
  private val fastest = ViewConfiguration.get(context).scaledMaximumFlingVelocity.toFloat()
  private var speed: VelocityTracker? = null
  private val roller = OverScroller(context)
  private var animator: ValueAnimator? = null

  private val roll =
    object : Runnable {
      override fun run() {
        if (!roller.computeScrollOffset()) return
        put(zoom, roller.currX.toFloat(), roller.currY.toFloat())
        postOnAnimation(this)
      }
    }

  private val taps =
    GestureDetector(
      context,
      object : GestureDetector.SimpleOnGestureListener() {
        // Увеличенную картинку нажатием не закрыть: её скорее задели, чем попросили убрать
        override fun onSingleTapConfirmed(event: MotionEvent): Boolean {
          if (frame == 0f && zoom <= least * 1.01f) onTap(emptyMap())
          return true
        }

        override fun onDoubleTap(event: MotionEvent): Boolean {
          if (event.pointerCount > 1) return false
          val x = event.x - width / 2f
          val y = event.y - height / 2f
          twice = true
          go(if (zoom > least * 1.05f) least else near, x, y)
          return true
        }
      }
    )

  /** Размеры самой картинки: по ним видно, где она внутри вида на самом деле. */
  fun picture(size: List<Float>) {
    val next = size[0] to size[1]
    if (next == picture) return
    picture = next
    fit()
  }

  /** Рамка: сторона квадрата, в единицах вёрстки. */
  fun frame(side: Float) {
    frame = side * resources.displayMetrics.density
    fit()
  }

  // Новый размер вида или другая картинка: всё начинается сначала
  private fun fit() {
    val (w, h) = picture
    if (width == 0 || height == 0 || w <= 0 || h <= 0) return
    val scale = min(width / w, height / h)
    wide = w * scale
    tall = h * scale
    if (frame > 0) {
      least = max(frame / wide, frame / tall)
      near = least * 2
      most = least * 5
    } else {
      // Двойное нажатие закрывает картинкой весь экран, а если она и так почти во весь — просто приближает
      val full = max(width / wide, height / tall)
      least = 1f
      near = if (full >= 2) full else 2.5f
      most = max(4f, near * 2)
    }
    stop()
    put(least, 0f, 0f)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    fit()
  }

  // Картинку React Native вставляет уже после размеров
  override fun onViewAdded(child: View) {
    super.onViewAdded(child)
    put(zoom, moveX, moveY)
  }

  /** На сколько картинку можно увести в сторону, чтобы за её краем не показалось пустого места. */
  private fun room(size: Float, zoom: Float, across: Int) = max(0f, (size * zoom - (if (frame > 0) frame else across.toFloat())) / 2)

  private fun put(zoom: Float, x: Float, y: Float) {
    this.zoom = zoom
    moveX = x
    moveY = y
    getChildAt(0)?.apply {
      scaleX = zoom
      scaleY = zoom
      translationX = x
      translationY = y
    }
    if (frame > 0 && wide > 0) {
      // Сколько точек экрана в одной точке картинки
      val scale = wide / picture.first * zoom
      onCrop(mapOf("x" to (picture.first / 2 - (frame / 2 + x) / scale).toDouble(), "y" to (picture.second / 2 - (frame / 2 + y) / scale).toDouble(), "side" to (frame / scale).toDouble()))
    }
  }

  private fun stop() {
    animator?.cancel()
    animator = null
    roller.forceFinished(true)
    removeCallbacks(roll)
  }

  /** Плавно увеличить или уменьшить до goal так, чтобы то, что под точкой (x, y), под ней и осталось, если есть куда. */
  private fun go(goal: Float, x: Float, y: Float) {
    stop()
    val grow = goal / zoom
    val (fromZoom, fromX, fromY) = Triple(zoom, moveX, moveY)
    val roomX = room(wide, goal, width)
    val roomY = room(tall, goal, height)
    val toX = (x - (x - moveX) * grow).coerceIn(-roomX, roomX)
    val toY = (y - (y - moveY) * grow).coerceIn(-roomY, roomY)
    animator =
      ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 220
        interpolator = DecelerateInterpolator(1.6f)
        addUpdateListener {
          val part = it.animatedValue as Float
          // В конце — ровно туда, куда ехали: из-за округления иначе казалось бы, что она всё ещё мимо
          if (part == 1f) put(goal, toX, toY)
          else put(fromZoom + (goal - fromZoom) * part, fromX + (toX - fromX) * part, fromY + (toY - fromY) * part)
        }
        start()
      }
  }

  /** За пределами дозволенного картинка тянется, но нехотя. */
  private fun bend(value: Float, power: Float) =
    when {
      value < least -> least * (value / least).pow(power)
      value > most -> most * (value / most).pow(power)
      else -> value
    }

  /** Где сейчас пальцы, кроме того, который поднимают (gone). */
  private fun hold(event: MotionEvent, gone: Int = -1) {
    val fingers = (0 until event.pointerCount).filter { it != gone }
    heldX = fingers.map { event.getX(it) }.average().toFloat() - width / 2f
    heldY = fingers.map { event.getY(it) }.average().toFloat() - height / 2f
    held = if (fingers.size < 2) 0f else fingers.map { hypot(event.getX(it) - width / 2f - heldX, event.getY(it) - height / 2f - heldY) }.average().toFloat().coerceAtLeast(slop.toFloat())
  }

  // Нажатия по самой картинке React Native не нужны: всё, что попало сюда, разбирает этот вид
  override fun onInterceptTouchEvent(event: MotionEvent) = true

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (wide == 0f) return false
    if (event.actionMasked == MotionEvent.ACTION_DOWN) speed = speed ?: VelocityTracker.obtain()
    speed?.addMovement(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        stop()
        moving = false
        twice = false
        hold(event)
      }
      MotionEvent.ACTION_POINTER_DOWN -> {
        stop()
        moving = true
        twice = false
        raw = bend(zoom, 1 / SOFT)
        hold(event)
      }
      MotionEvent.ACTION_MOVE -> follow(event)
      MotionEvent.ACTION_POINTER_UP -> {
        raw = bend(zoom, 1 / SOFT)
        hold(event, event.actionIndex)
        speed?.clear()
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> release(event.actionMasked == MotionEvent.ACTION_UP)
    }
    // После своего: двойное нажатие запускает движение, и остановить его должно только следующее касание
    taps.onTouchEvent(event)
    return true
  }

  private fun follow(event: MotionEvent) {
    if (twice) return
    val (oldX, oldY) = heldX to heldY
    val before = held
    hold(event)
    if (!moving) {
      // Палец дрогнул, а не повёл
      if (hypot(heldX - oldX, heldY - oldY) < slop) {
        heldX = oldX
        heldY = oldY
        return
      }
      moving = true
      return
    }
    if (held > 0 && before > 0) {
      raw *= held / before
      val next = bend(raw, SOFT)
      val grow = next / zoom
      put(next, heldX - (oldX - moveX) * grow, heldY - (oldY - moveY) * grow)
    } else put(zoom, drag(moveX, heldX - oldX, room(wide, zoom, width)), drag(moveY, heldY - oldY, room(tall, zoom, height)))
  }

  /** Одним пальцем за край не увести. После щипка картинка бывает уже за ним: тогда её можно вести только обратно. */
  private fun drag(at: Float, step: Float, room: Float) = (at + step).coerceIn(min(at, -room), max(at, room))

  private fun release(lifted: Boolean) {
    val goal = zoom.coerceIn(least, most)
    val roomX = room(wide, goal, width)
    val roomY = room(tall, goal, height)
    val tracker = speed
    speed = null
    tracker?.computeCurrentVelocity(1000, fastest)
    val velocityX = tracker?.xVelocity ?: 0f
    val velocityY = tracker?.yVelocity ?: 0f
    tracker?.recycle()
    if (twice) return
    if (goal != zoom || abs(moveX) > roomX + 0.5f || abs(moveY) > roomY + 0.5f) go(goal, heldX, heldY)
    else if (lifted && moving && hypot(velocityX, velocityY) > fling && (roomX > 0 || roomY > 0)) {
      roller.fling(moveX.toInt(), moveY.toInt(), velocityX.toInt(), velocityY.toInt(), -roomX.toInt(), roomX.toInt(), -roomY.toInt(), roomY.toInt())
      postOnAnimation(roll)
    }
  }

  override fun onDetachedFromWindow() {
    stop()
    speed?.recycle()
    speed = null
    super.onDetachedFromWindow()
  }

  private companion object {
    /** Насколько нехотя: чем меньше, тем туже. */
    const val SOFT = 0.4f
  }
}
