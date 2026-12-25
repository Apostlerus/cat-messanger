package kot.core

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.util.Base64
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt
import org.json.JSONObject

/**
 * Новая аватарка: открыть выбранную картинку, показать её окну и вырезать квадрат, который в ней выбрали.
 *
 * Правила те же, что у компьютера (renderer/src/features/edit-profile/lib/avatar.ts): неподвижная картинка — квадрат до
 * 512 точек, анимация до 2 МБ — как есть, вместе с выбранным квадратом: от перерисовки остался бы один кадр. Режется сам
 * файл, а не то, что видно на экране: лицо в углу большого снимка остаётся чётким.
 */
internal object Portrait {
  /** Столько принимает ядро (core/profiles.js, MAX_AVATAR). Анимация больше — останется первый кадр. */
  private const val MAX_ANIMATION = 2 * 1024 * 1024
  private const val SIDE = 512
  private const val QUALITY = 90
  /** Больше точек сразу не раскрываем: узкая панорама при сильном увеличении заняла бы сотни мегабайт памяти. */
  private const val MAX_POINTS = 24_000_000.0

  /** shot — снимок камеры: он живёт, пока выбирают квадрат. moving — анимация, она пойдёт как есть. */
  private class Source(val uri: Uri, val mime: String, val width: Int, val height: Int, val moving: ByteArray?, val shot: File?)

  private var source: Source? = null

  /** Открытая картинка для окна: { data, mime, width, height, animated, flattened }. Размеры — у самого файла. */
  @Synchronized
  fun open(context: Context, uri: Uri, shot: File?): JSONObject {
    drop()
    val shown = Pictures.show(context, uri)
    val moves = shown.kind == "image/gif" || (shown.kind == "image/webp" && shown.animated)
    val whole = if (moves) Pictures.whole(context, uri, MAX_ANIMATION) else null
    source = Source(uri, shown.kind, shown.width, shown.height, whole, shot)
    return JSONObject()
      .put("data", Base64.encodeToString(whole ?: shown.bytes, Base64.NO_WRAP))
      .put("mime", if (whole == null) shown.mime else shown.kind)
      .put("width", shown.width)
      .put("height", shown.height)
      .put("animated", whole != null)
      .put("flattened", moves && whole == null)
  }

  /** Вырезать квадрат: он в точках самого файла. Ответ — аватарка, готовая для ядра: { data, mime, width, height, crop }. */
  @Synchronized
  fun cut(context: Context, x: Int, y: Int, side: Int): JSONObject {
    val from = source ?: throw IllegalStateException(Words.say("Картинка больше не выбрана: выберите её ещё раз", "The picture is no longer selected: choose it again"))
    val square = side.coerceIn(1, min(from.width, from.height))
    val left = x.coerceIn(0, from.width - square)
    val top = y.coerceIn(0, from.height - square)
    if (from.moving != null) return ready(from.moving, from.mime, from.width, from.height).put("crop", JSONObject().put("x", left).put("y", top).put("side", square))
    val scale = min(min(1.0, SIDE.toDouble() / square), sqrt(MAX_POINTS / from.width / from.height))
    val size = max(1, (square * scale).roundToInt())
    val wide = max(size, (from.width * scale).roundToInt())
    val tall = max(size, (from.height * scale).roundToInt())
    // Квадрат берём сами: setCrop на Android 10 вырезает из снимка, сделанного стоя, не то место, и часть квадрата черна
    val whole = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, from.uri)) { decoder, _, _ ->
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
      decoder.setTargetSize(wide, tall)
    }
    val bitmap = Bitmap.createBitmap(whole, (left * scale).roundToInt().coerceIn(0, wide - size), (top * scale).roundToInt().coerceIn(0, tall - size), size, size)
    if (bitmap !== whole) whole.recycle()
    try {
      // WebP хранит прозрачность. Перерисовка заодно убирает из снимка то, что пишет в него камера: место, время, модель
      @Suppress("DEPRECATION") val format = if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
      return ready(Pictures.encode(bitmap, format, QUALITY), "image/webp", size, size).put("crop", JSONObject.NULL)
    } finally {
      bitmap.recycle()
    }
  }

  private fun ready(bytes: ByteArray, mime: String, width: Int, height: Int) =
    JSONObject().put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)).put("mime", mime).put("width", width).put("height", height)

  /** Больше не нужна: поставили или передумали. */
  @Synchronized
  fun drop() {
    source?.shot?.delete()
    source = null
  }
}
