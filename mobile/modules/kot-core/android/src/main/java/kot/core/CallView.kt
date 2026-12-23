package kot.core

import android.annotation.SuppressLint
import android.content.Context
import android.view.Gravity
import android.widget.FrameLayout
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import org.webrtc.RendererCommon.ScalingType
import org.webrtc.SurfaceViewRenderer

/** Картинка звонка в окне: собеседник (remote) или своя камера (own). Работает, пока вид на экране. */
@SuppressLint("ViewConstructor")
internal class CallView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val surface = SurfaceViewRenderer(context)
  private var which = "remote"
  private var shown = false

  // Размеры вложенного вида считает Android, а не React Native: они меняются вместе с формой кадра
  override val shouldUseAndroidLayout = true

  init {
    // Кадр сам выбирает себе размер внутри рамки: экран собеседника виден целиком, а не обрезан
    val frame = FrameLayout(context)
    frame.addView(surface, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
    addView(frame, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    fit(false)
  }

  fun which(name: String) {
    if (which == name) return
    if (shown) KotCall.hide(which, surface)
    which = name
    // Своя картинка стоит поверх чужой, а обе рисует система под окном: без этого маленькой не было бы видно
    surface.setZOrderMediaOverlay(name == "own")
    if (shown) KotCall.show(which, surface)
  }

  fun mirror(on: Boolean) = surface.setMirror(on)

  /** Целиком, с полями по краям; иначе — заполнить рамку, но срезать не больше половины. */
  fun fit(whole: Boolean) = surface.setScalingType(if (whole) ScalingType.SCALE_ASPECT_FIT else ScalingType.SCALE_ASPECT_BALANCED)

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (shown) return
    shown = true
    surface.init(KotCall.eglContext, null)
    KotCall.show(which, surface)
  }

  override fun onDetachedFromWindow() {
    if (shown) {
      shown = false
      KotCall.hide(which, surface)
      surface.release()
    }
    super.onDetachedFromWindow()
  }
}
