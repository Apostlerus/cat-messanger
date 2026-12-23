package kot.core

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.net.Uri
import android.util.Size
import android.view.ViewGroup.LayoutParams
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** QR-код: прочитать с кадра камеры или с картинки, записать картинкой. Ищет код ZXing, прямо на телефоне. */
internal object Qr {
  /** Картинка перед поиском уменьшается до стольких точек по длинной стороне: крупнее — медленнее, а читается не лучше. */
  private const val MAX_SIDE = 1600
  private val HINTS = mapOf(DecodeHintType.TRY_HARDER to true)

  /** null — кода в кадре нет или он не читается. */
  fun find(source: LuminanceSource): String? =
    try {
      QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source)), HINTS).text.takeIf { it.isNotBlank() }
    } catch (_: ReaderException) {
      null
    }

  /** Код с картинки, которую выбрал человек. Светлый на тёмном тоже читается, мелкий — после уменьшения картинки. */
  fun read(context: Context, uri: Uri): String? {
    val picture = open(context, uri)
    val small = Bitmap.createScaledBitmap(picture, max(1, picture.width / 2), max(1, picture.height / 2), true)
    for (sheet in arrayOf(picture, small)) {
      val points = IntArray(sheet.width * sheet.height)
      sheet.getPixels(points, 0, sheet.width, 0, 0, sheet.width, sheet.height)
      val source = RGBLuminanceSource(sheet.width, sheet.height, points)
      return find(source) ?: find(source.invert()) ?: continue
    }
    return null
  }

  private fun open(context: Context, uri: Uri): Bitmap {
    val picture =
      try {
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
          decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
          val (width, height) = info.size.width to info.size.height
          val scale = min(1f, MAX_SIDE.toFloat() / max(width, height))
          if (scale < 1) decoder.setTargetSize(max(1, (width * scale).roundToInt()), max(1, (height * scale).roundToInt()))
        }
      } catch (_: Exception) {
        throw IllegalStateException(Words.say("Эту картинку не открыть", "This picture cannot be opened"))
      }
    if (!picture.hasAlpha()) return picture
    // Под прозрачным — белый лист: иначе тёмный код на прозрачном превратится в чёрный на чёрном
    return Bitmap.createBitmap(picture.width, picture.height, Bitmap.Config.ARGB_8888).also {
      Canvas(it).apply {
        drawColor(Color.WHITE)
        drawBitmap(picture, 0f, 0f, null)
      }
    }
  }

  /** Картинка с кодом для других программ. rows — строки клеток из 0 и 1, вокруг — белая рамка в четыре клетки. */
  fun draw(context: Context, rows: List<String>): File {
    val margin = 4
    val cell = 12
    val side = rows.size + 2 * margin
    val sheet = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    sheet.eraseColor(Color.WHITE)
    for ((y, row) in rows.withIndex()) for ((x, dot) in row.withIndex()) if (dot == '1') sheet.setPixel(x + margin, y + margin, Color.BLACK)
    val file = Outside.temp(context, Words.say("Приглашение в Kot.png", "Invitation to Kot.png"))
    file.outputStream().use { Bitmap.createScaledBitmap(sheet, side * cell, side * cell, false).compress(Bitmap.CompressFormat.PNG, 100, it) }
    return file
  }
}

/** Живой вид с камеры, который ищет в кадрах QR-код. Камера включена, только пока он на экране и Kot открыт. */
@SuppressLint("ViewConstructor")
internal class ScannerView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onRead by EventDispatcher<Map<String, String>>()
  private val onFail by EventDispatcher<Map<String, String>>()
  private val reading = Executors.newSingleThreadExecutor()
  private var camera: ProcessCameraProvider? = null
  private var shown = false
  private var done = false

  private val preview =
    PreviewView(context).apply {
      // Обычный вид, а не отдельное окно под приложением: иначе поверх кадра ничего не нарисовать
      implementationMode = PreviewView.ImplementationMode.COMPATIBLE
      scaleType = PreviewView.ScaleType.FILL_CENTER
    }

  // Размеры вложенного вида считает Android, а не React Native
  override val shouldUseAndroidLayout = true

  init {
    addView(preview, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    shown = true
    val ready = ProcessCameraProvider.getInstance(context)
    ready.addListener({
      try {
        if (shown) start(ready.get())
      } catch (_: Exception) {
        onFail(mapOf("text" to Words.say("Камера не включилась: возможно, она занята другой программой", "The camera did not start: another app may be using it")))
      }
    }, ContextCompat.getMainExecutor(context))
  }

  override fun onDetachedFromWindow() {
    shown = false
    camera?.unbindAll()
    camera = null
    super.onDetachedFromWindow()
  }

  private fun start(provider: ProcessCameraProvider) {
    val owner = appContext.currentActivity as? LifecycleOwner ?: return
    val look = Preview.Builder().build().apply { surfaceProvider = preview.surfaceProvider }
    // Кадра в 1280 точек хватает и длинному ответу на подключение; разбирается только самый свежий
    val size = ResolutionSelector.Builder().setResolutionStrategy(ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build()
    val frames = ImageAnalysis.Builder().setResolutionSelector(size).setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
    frames.setAnalyzer(reading) { frame -> frame.use { search(it) } }
    val side = if (provider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
    provider.unbindAll()
    provider.bindToLifecycle(owner, side, look, frames)
    camera = provider
  }

  private fun search(frame: ImageProxy) {
    if (done) return
    // Первый слой кадра — яркость, и цвета для QR не нужны. Строки в нём бывают длиннее самого кадра
    val plane = frame.planes[0]
    val bytes = ByteArray(plane.rowStride * frame.height)
    plane.buffer.get(bytes, 0, min(plane.buffer.remaining(), bytes.size))
    val text = Qr.find(PlanarYUVLuminanceSource(bytes, plane.rowStride, frame.height, 0, 0, frame.width, frame.height, false)) ?: return
    done = true
    post { if (shown) onRead(mapOf("text" to text)) }
  }
}
