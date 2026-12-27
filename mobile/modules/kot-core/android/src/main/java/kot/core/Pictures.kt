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
import java.io.File
import java.util.UUID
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
  /** Свой стикер (core/stickers.js, renderer/src/features/pick-emoji/lib/readPicture.ts): сколько весит и какой стороны. */
  private const val STICKER_BYTES = 2 * 1024 * 1024
  private const val STICKER_SIDE = 512
  private const val STICKER_QUALITY = 90
  /** Своя картинка под лентой (renderer/src/features/choose-wallpaper/lib/shrink.ts). */
  private const val WALLPAPER_SIDE = 1920
  private const val WALLPAPER_QUALITY = 82
  /** Короткая сторона картинки в полоске над полем ввода, в точках. */
  const val THUMB_SIDE = 240

  /** Картинка, готовая к отправке. thumb — она же маленькая, строкой base64. */
  class Ready(val bytes: ByteArray, val mime: String, val width: Int, val height: Int, val reduced: Boolean, val thumb: String?) {
    /** Что о ней знает окно; сами байты — только если их просят (whole). */
    fun json(whole: Boolean): JSONObject {
      val json = JSONObject().put("mime", mime).put("width", width).put("height", height).put("size", bytes.size).put("reduced", reduced)
      return if (whole) json.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)) else json
    }
  }

  /** Картинка из файла, уже уменьшенная до side. kind, animated и размеры — какими они были в файле. */
  private class Opened(val bitmap: Bitmap, val kind: String, val animated: Boolean, val width: Int, val height: Int)

  private fun open(context: Context, uri: Uri, side: Int): Opened {
    val size = context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: 0
    check(size <= MAX_SOURCE) { Words.say("Картинка больше 64 МБ", "The picture is over 64 MB") }
    var kind = ""
    var animated = false
    var width = 0
    var height = 0
    val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
      kind = info.mimeType
      animated = info.isAnimated
      width = info.size.width
      height = info.size.height
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      // Цвета — обычные: особые цвета камеры другие программы показали бы блёклыми
      decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
      val scale = min(1f, side.toFloat() / max(width, height))
      if (scale < 1) decoder.setTargetSize(max(1, (width * scale).roundToInt()), max(1, (height * scale).roundToInt()))
    }
    return Opened(bitmap, kind, animated, width, height)
  }

  /** То же, но если файл не картинка, отказ словами. */
  private fun mustOpen(context: Context, uri: Uri, side: Int) =
    try {
      open(context, uri, side)
    } catch (_: ImageDecoder.DecodeException) {
      throw IllegalStateException(Words.say("Файл не открывается как картинка", "The file does not open as a picture"))
    }

  /** Картинка, чтобы показать её окну: bytes и mime — уменьшенная копия, остальное — о самом файле. */
  class Shown(val bytes: ByteArray, val mime: String, val kind: String, val animated: Boolean, val width: Int, val height: Int)

  fun show(context: Context, uri: Uri): Shown {
    val opened = mustOpen(context, uri, MAX_SIDE)
    try {
      val clear = clear(opened.bitmap)
      return Shown(if (clear) encode(opened.bitmap, Bitmap.CompressFormat.PNG) else jpeg(opened.bitmap), if (clear) "image/png" else "image/jpeg", opened.kind, opened.animated, opened.width, opened.height)
    } finally {
      opened.bitmap.recycle()
    }
  }

  /** Файл как есть: у движущейся картинки от перерисовки остался бы один кадр. null — он больше, чем most байтов. */
  fun whole(context: Context, uri: Uri, most: Int): ByteArray? {
    val out = ByteArrayOutputStream()
    context.contentResolver.openInputStream(uri)!!.use { input ->
      val buffer = ByteArray(1 shl 16)
      while (true) {
        val count = input.read(buffer)
        if (count < 0) return out.toByteArray()
        if (out.size() + count > most) return null
        out.write(buffer, 0, count)
      }
    }
  }

  /** Картинка для своего стикера: небольшая, прозрачный фон цел. У снимка его нет, и он уходит как JPEG. */
  fun sticker(context: Context, uri: Uri): Ready {
    val opened = mustOpen(context, uri, STICKER_SIDE)
    val bitmap = opened.bitmap
    try {
      if (opened.kind == "image/gif") {
        val bytes = whole(context, uri, STICKER_BYTES) ?: throw IllegalStateException(Words.say("GIF больше 2 МБ: такой стикер не добавляется", "The GIF is over 2 MB: a sticker this big can't be added"))
        return Ready(bytes, opened.kind, opened.width, opened.height, false, null)
      }
      val clear = clear(bitmap)
      val bytes = if (clear) encode(bitmap, Bitmap.CompressFormat.PNG) else jpeg(bitmap, STICKER_QUALITY)
      return Ready(bytes, if (clear) "image/png" else "image/jpeg", bitmap.width, bitmap.height, bitmap.width < opened.width, null)
    } finally {
      bitmap.recycle()
    }
  }

  /**
   * Своя картинка под лентой: уменьшенная копия в закрытой папке Kot, прежней больше нет. Ответ — её адрес. Имя каждый
   * раз новое: картинку с прежним окно показало бы из памяти.
   */
  fun wallpaper(context: Context, uri: Uri): String {
    val opened = mustOpen(context, uri, WALLPAPER_SIDE)
    val bytes = try { jpeg(opened.bitmap, WALLPAPER_QUALITY) } finally { opened.bitmap.recycle() }
    val place = File(context.filesDir, "wallpaper").apply { mkdirs() }
    val before = place.listFiles() ?: emptyArray()
    val file = place.resolve(UUID.randomUUID().toString() + ".jpg").apply { writeBytes(bytes) }
    before.forEach { it.delete() }
    return Uri.fromFile(file).toString()
  }

  /** Картинка, поверх которой рисуют (DrawView): не крупнее, чем уйдёт потом. */
  fun under(context: Context, uri: Uri): Bitmap = mustOpen(context, uri, MAX_SIDE).bitmap

  /** Есть ли в картинке прозрачные места. */
  private fun clear(bitmap: Bitmap): Boolean {
    if (!bitmap.hasAlpha()) return false
    val row = IntArray(bitmap.width)
    for (y in 0 until bitmap.height) {
      bitmap.getPixels(row, 0, row.size, 0, y, row.size, 1)
      if (row.any { Color.alpha(it) < 255 }) return true
    }
    return false
  }

  /** Картинка для сообщения. */
  fun prepare(context: Context, uri: Uri): Ready {
    val opened = open(context, uri, MAX_SIDE)
    val bitmap = opened.bitmap
    val kind = opened.kind
    try {
      if (kind == "image/gif") {
        val bytes = whole(context, uri, MAX_BYTES) ?: throw IllegalStateException(Words.say("GIF больше 8 МБ", "The GIF is over 8 MB"))
        return Ready(bytes, kind, opened.width, opened.height, false, thumb(bitmap))
      }
      val reduced = bitmap.width < opened.width
      val png = if (kind == "image/png") encode(bitmap, Bitmap.CompressFormat.PNG).takeIf { it.size <= PNG_LIMIT } else null
      if (png != null) return Ready(png, "image/png", bitmap.width, bitmap.height, reduced, thumb(bitmap))
      val jpeg = jpeg(bitmap)
      check(jpeg.size <= MAX_BYTES) { Words.say("Картинка и после сжатия больше 8 МБ", "The picture is over 8 MB even when compressed") }
      return Ready(jpeg, "image/jpeg", bitmap.width, bitmap.height, reduced, thumb(bitmap))
    } finally {
      bitmap.recycle()
    }
  }

  /** Она же маленькая: столько видно в полоске над полем ввода. */
  fun thumb(bitmap: Bitmap): String {
    val scale = min(1f, THUMB_SIDE.toFloat() / min(bitmap.width, bitmap.height))
    val small = if (scale < 1) Bitmap.createScaledBitmap(bitmap, max(1, (bitmap.width * scale).roundToInt()), max(1, (bitmap.height * scale).roundToInt()), true) else bitmap
    return Base64.encodeToString(jpeg(small), Base64.NO_WRAP)
  }

  /** Картинка в JPEG: ею же готовится превью ссылки (Web.kt). */
  fun jpeg(bitmap: Bitmap, quality: Int = QUALITY) = encode(if (bitmap.hasAlpha()) onWhite(bitmap) else bitmap, Bitmap.CompressFormat.JPEG, quality)

  fun encode(bitmap: Bitmap, format: Bitmap.CompressFormat, quality: Int = QUALITY) =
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
}
