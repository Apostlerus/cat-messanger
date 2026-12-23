package kot.core

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONObject

/**
 * Подготовка картинки к отправке, по тем же правилам, что у компьютера (renderer/src/features/attach-file/lib/prepare.ts).
 *
 * Всё, кроме GIF, перерисовывается заново: вместе с прежним файлом уходят сведения, которые пишет в снимок камера, —
 * место съёмки, модель, время. Заодно снимок поворачивается как надо и уменьшается. GIF идёт как есть: от перерисовки
 * остался бы один кадр.
 */
internal object Pictures {
  /** Столько принимает ядро (core/chat.js, MAX_IMAGE_BYTES). */
  private const val MAX_BYTES = 8 * 1024 * 1024
  private const val MAX_SOURCE = 64L * 1024 * 1024
  /** Длинная сторона после уменьшения, в точках. */
  private const val MAX_SIDE = 2048
  /** PNG крупнее этого уходит как JPEG. */
  private const val PNG_LIMIT = 2 * 1024 * 1024
  private const val QUALITY = 85

  fun prepare(context: Context, uri: Uri): JSONObject {
    val size = context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: 0
    check(size <= MAX_SOURCE) { Words.say("Картинка больше 64 МБ", "The picture is over 64 MB") }
    var kind = ""
    var width = 0
    var height = 0
    val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
      kind = info.mimeType
      width = info.size.width
      height = info.size.height
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      // Цвета — обычные: особые цвета камеры другие программы показали бы блёклыми
      decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
      val scale = min(1f, MAX_SIDE.toFloat() / max(width, height))
      if (scale < 1) decoder.setTargetSize(max(1, (width * scale).roundToInt()), max(1, (height * scale).roundToInt()))
    }
    try {
      if (kind == "image/gif") {
        val bytes = context.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
        check(bytes.size <= MAX_BYTES) { Words.say("GIF больше 8 МБ", "The GIF is over 8 MB") }
        return draft(bytes, kind, width, height, false)
      }
      val reduced = bitmap.width < width
      val png = if (kind == "image/png") encode(bitmap, Bitmap.CompressFormat.PNG).takeIf { it.size <= PNG_LIMIT } else null
      if (png != null) return draft(png, "image/png", bitmap.width, bitmap.height, reduced)
      val jpeg = jpeg(bitmap)
      check(jpeg.size <= MAX_BYTES) { Words.say("Картинка и после сжатия больше 8 МБ", "The picture is over 8 MB even when compressed") }
      return draft(jpeg, "image/jpeg", bitmap.width, bitmap.height, reduced)
    } finally {
      bitmap.recycle()
    }
  }

  /** Картинка в JPEG: ею же готовится превью ссылки (Web.kt). */
  fun jpeg(bitmap: Bitmap, quality: Int = QUALITY) = encode(if (bitmap.hasAlpha()) onWhite(bitmap) else bitmap, Bitmap.CompressFormat.JPEG, quality)

  private fun encode(bitmap: Bitmap, format: Bitmap.CompressFormat, quality: Int = QUALITY) =
    ByteArrayOutputStream().also { check(bitmap.compress(format, quality, it)) { Words.say("Картинку не удалось обработать", "The picture could not be processed") } }.toByteArray()

  /** У JPEG прозрачности нет: под прозрачные места кладётся белый лист. */
  private fun onWhite(bitmap: Bitmap): Bitmap {
    val sheet = Bitmap.createBitmap(bitmap.width, bitmap.height, Bitmap.Config.ARGB_8888)
    Canvas(sheet).apply {
      drawColor(Color.WHITE)
      drawBitmap(bitmap, 0f, 0f, null)
    }
    return sheet
  }

  private fun draft(bytes: ByteArray, mime: String, width: Int, height: Int, reduced: Boolean) =
    JSONObject()
      .put("data", Base64.encodeToString(bytes, Base64.NO_WRAP))
      .put("mime", mime)
      .put("width", width)
      .put("height", height)
      .put("size", bytes.size)
      .put("reduced", reduced)
}
