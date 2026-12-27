package kot.core

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.system.Os
import android.system.OsConstants
import android.util.Size
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.File
import java.io.Serializable
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min
import org.json.JSONArray
import org.json.JSONObject

/**
 * Что человек выбрал к отправке. Окну достаются ярлыки, и по каждому оно просит выбранное подготовить: картинка
 * уменьшается, у файла узнаются имя и размер. Байты по ярлыку берёт ядро, когда сообщение уходит (phone/files.js).
 * Разрешений на чужие файлы Kot не просит: система показывает свой выбор и пускает только к выбранному.
 */
internal object Picked {
  private const val MAX_BYTES = 2L * 1024 * 1024 * 1024
  /** Столько отправляется за один раз. */
  const val MOST = 30

  /**
   * Выбрано, но ещё не готово. kind — откуда: gallery, camera, file, drawing (нарисовано), pasted (вставлено в поле) или
   * given (дала другая программа). shot — снимок камеры, рисунок или копия вставленного: после подготовки он не нужен.
   */
  private class Raw(val uri: Uri, val kind: String, val shot: File?)
  private class One(val uri: Uri, val name: String, val mime: String, val size: Long, val copy: File?)

  private val raw = ConcurrentHashMap<String, Raw>()
  private val files = ConcurrentHashMap<String, One>()

  /** Куда программа камеры положит снимок, а DrawView — рисунок. */
  fun shot(context: Context, kind: String = ".jpg") = File(context.cacheDir, "camera").apply { mkdirs() }.resolve(UUID.randomUUID().toString() + kind)

  /** Где лежит подготовленная картинка: на ней рисуют. */
  fun uri(ticket: String): Uri = files[ticket]?.uri ?: throw IllegalStateException(gone())

  /** Ярлыки выбранному, для окна: { tickets, left }. Больше MOST за раз не отправить; left — сколько осталось лишнего. */
  fun offer(uris: List<Uri>, kind: String, shot: File? = null): JSONObject = offer(uris) { Raw(it, kind, shot) }

  /**
   * То же вставленному в поле: картинкам из буфера обмена, гифкам с клавиатуры. Читать их можно, только пока жива
   * посылка с ними, поэтому копия делается сразу. Зовут не из главного потока.
   */
  fun pasted(context: Context, uris: List<Uri>): JSONObject =
    offer(uris) { uri ->
      val copy = shot(context, "")
      val from = context.contentResolver.openInputStream(uri) ?: throw IllegalStateException(Words.say("Картинку не удалось открыть", "The picture could not be opened"))
      from.use { input -> copy.outputStream().use { input.copyTo(it) } }
      Raw(Uri.fromFile(copy), "pasted", copy)
    }

  private fun offer(uris: List<Uri>, take: (Uri) -> Raw): JSONObject {
    val tickets = JSONArray()
    for (uri in uris.take(MOST)) tickets.put(UUID.randomUUID().toString().also { raw[it] = take(uri) })
    return JSONObject().put("tickets", tickets).put("left", max(0, uris.size - MOST))
  }

  /**
   * Подготовить выбранное: { kind: picture, picture } или { kind: file, file }, у обоих ярлык ticket и маленькая
   * картинка thumb. Вид «file» отправляет и картинку как есть.
   */
  fun prepare(context: Context, ticket: String): JSONObject {
    val one = raw.remove(ticket) ?: throw IllegalStateException(gone())
    try {
      val mime = context.contentResolver.getType(one.uri) ?: ""
      val picture =
        if (one.shot != null) Pictures.prepare(context, one.uri)
        else if (one.kind == "file" || !mime.startsWith("image/")) null
        // Не готовится (слишком большая, испорчена) — уйдёт файлом, как и на компьютере
        else try { Pictures.prepare(context, one.uri) } catch (_: Exception) { null } catch (_: OutOfMemoryError) { null }
      if (picture == null) return JSONObject().put("kind", "file").put("file", file(context, ticket, one.uri, mime, one.kind == "gallery"))
      val copy = place(context).apply { writeBytes(picture.bytes) }
      files[ticket] = One(Uri.fromFile(copy), "", picture.mime, copy.length(), copy)
      return JSONObject().put("kind", "picture").put("picture", picture.json(false).put("ticket", ticket).put("thumb", picture.thumb))
    } finally {
      one.shot?.delete()
    }
  }

  /** Картинка для своей гифки (picture) или своего стикера: сразу с байтами. Гифка больше 8 МБ называется файлом. */
  fun own(context: Context, kind: String, uri: Uri): JSONObject {
    if (kind == "sticker") return JSONObject().put("kind", "picture").put("picture", Pictures.sticker(context, uri).json(true))
    val mime = context.contentResolver.getType(uri) ?: ""
    val picture = if (!mime.startsWith("image/")) null else try { Pictures.prepare(context, uri) } catch (_: Exception) { null } catch (_: OutOfMemoryError) { null }
    return if (picture == null) JSONObject().put("kind", "file").put("mime", mime) else JSONObject().put("kind", "picture").put("picture", picture.json(true))
  }

  private fun gone() = Words.say("Файл больше не выбран: выберите его ещё раз", "The file is no longer selected: choose it again")

  /** Место для временной копии: закрытая папка Kot. */
  private fun place(context: Context) = File(context.cacheDir, "picked").apply { mkdirs() }.resolve(UUID.randomUUID().toString())

  private var stamp = ""
  private var same = 1

  /** «Видео 2026-12-25 20-50-07», а второе за ту же секунду — «… (2)»: выбирают и по нескольку сразу. */
  @Synchronized
  private fun dated(what: String): String {
    val name = what + " " + SimpleDateFormat("yyyy-MM-dd HH-mm-ss", Locale.US).format(Date())
    same = if (name == stamp) same + 1 else 1
    stamp = name
    return if (same == 1) name else "$name ($same)"
  }

  private fun file(context: Context, ticket: String, uri: Uri, mime: String, gallery: Boolean): JSONObject {
    val (known, told) = describe(context, uri)
    // Настоящих имён галерея Android 13 и новее не говорит, вместо них номер: «32.mp4»
    val numbered = gallery && known.substringBeforeLast('.').all { it.isDigit() }
    val name = if (numbered) dated(if (mime.startsWith("image/")) Words.say("Фото", "Photo") else Words.say("Видео", "Video")) + "." + known.substringAfterLast('.', "mp4") else known
    val file = context.contentResolver.openFileDescriptor(uri, "r") ?: throw IllegalStateException(Words.say("Файл не удалось прочитать", "The file could not be read"))
    val one = file.use {
      val plain = OsConstants.S_ISREG(Os.fstat(it.fileDescriptor).st_mode)
      val size = if (plain) it.statSize else told
      check(size <= MAX_BYTES) { Words.say("Файл больше 2 ГБ не отправляется", "Files over 2 GB cannot be sent") }
      // Файл из облака приходит потоком: сколько в нём байтов, заранее не узнать, и дважды его не прочесть
      if (plain) One(uri, name, mime, size, null) else copy(context, it).let { copy -> One(Uri.fromFile(copy), name, mime, copy.length(), copy) }
    }
    if (one.size == 0L) {
      one.copy?.delete()
      throw IllegalStateException(Words.say("Файл пустой", "The file is empty"))
    }
    files[ticket] = one
    return JSONObject().put("ticket", ticket).put("name", name).put("size", one.size).put("mime", mime).put("data", JSONObject.NULL).put("thumb", thumb(context, uri, mime) ?: JSONObject.NULL)
  }

  /** Кадр видео или маленькая картинка, если система их умеет: в полоске над полем ввода файлы так различить проще. */
  private fun thumb(context: Context, uri: Uri, mime: String): String? {
    if (!mime.startsWith("video/") && !mime.startsWith("image/")) return null
    return try {
      Pictures.thumb(context.contentResolver.loadThumbnail(uri, Size(Pictures.THUMB_SIDE, Pictures.THUMB_SIDE), null))
    } catch (_: Exception) {
      null
    }
  }

  private fun describe(context: Context, uri: Uri): Pair<String, Long> {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
      if (it.moveToFirst()) return (it.getString(0) ?: Words.say("файл", "file")) to (if (it.isNull(1)) 0L else it.getLong(1))
    }
    return (uri.lastPathSegment ?: Words.say("файл", "file")) to 0L
  }

  private fun copy(context: Context, from: ParcelFileDescriptor): File {
    val to = place(context)
    try {
      ParcelFileDescriptor.AutoCloseInputStream(from).use { input ->
        to.outputStream().use { output ->
          val buffer = ByteArray(1 shl 16)
          var total = 0L
          while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            total += count
            check(total <= MAX_BYTES) { Words.say("Файл больше 2 ГБ не отправляется", "Files over 2 GB cannot be sent") }
            output.write(buffer, 0, count)
          }
        }
      }
    } catch (err: Exception) {
      to.delete()
      throw err
    }
    return to
  }

  /** Открыть выбранное для ядра. Номер файла отдаётся ему насовсем: оно его и закроет. */
  fun open(context: Context, ticket: String): JSONObject {
    val one = files[ticket] ?: throw IllegalStateException(gone())
    val file =
      if (one.copy != null) ParcelFileDescriptor.open(one.copy, ParcelFileDescriptor.MODE_READ_ONLY)
      else context.contentResolver.openFileDescriptor(one.uri, "r") ?: throw IllegalStateException(Words.say("Файл не удалось прочитать", "The file could not be read"))
    return JSONObject().put("size", file.statSize).put("fd", file.detachFd()).put("name", one.name).put("mime", one.mime)
  }

  fun forget(ticket: String) {
    raw.remove(ticket)?.shot?.delete()
    files.remove(ticket)?.copy?.delete()
  }

  /** Что осталось от прошлого запуска. */
  fun clean(context: Context) {
    for (name in arrayOf("picked", "camera", "sent")) File(context.cacheDir, name).deleteRecursively()
  }
}

/** Что выбрать: gallery — фото и видео, picture и sticker — только картинка, camera — снять (shot — куда положить снимок), file — любой файл. */
internal class Choice(val kind: String, val shot: String?) : Serializable

/** Окно выбора. У каждого вида своё: галерея системы, программа камеры или обзор файлов. К сообщению можно выбрать сразу несколько. */
internal class PickContract : AppContextActivityResultContract<Choice, List<Uri>> {
  override fun createIntent(context: Context, input: Choice): Intent =
    when (if (input.kind == "sticker") "picture" else input.kind) {
      "camera" -> {
        val to = Outside.uri(context, File(input.shot!!))
        Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, to).apply {
          clipData = ClipData.newRawUri("", to)
          addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
      }
      // Отправятся в том порядке, в каком их отмечали; на Android 13 и 14 порядок выбирает сама галерея
      "gallery" if Build.VERSION.SDK_INT >= 33 -> Intent(MediaStore.ACTION_PICK_IMAGES).putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, min(Picked.MOST, MediaStore.getPickImagesMaxLimit())).putExtra(MediaStore.EXTRA_PICK_IMAGES_IN_ORDER, true)
      "gallery" -> browse().putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "video/*")).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
      "picture" if Build.VERSION.SDK_INT >= 33 -> Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
      "picture" -> browse().setType("image/*")
      else -> browse().putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
    }

  private fun browse() = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")

  /** Пусто — человек передумал. */
  override fun parseResult(input: Choice, resultCode: Int, intent: Intent?): List<Uri> {
    if (resultCode != android.app.Activity.RESULT_OK) return emptyList()
    if (input.kind == "camera") return listOf(Uri.fromFile(File(input.shot!!)))
    // Несколько приходят списком, а одно — и так и так
    val several = intent?.clipData?.let { clip -> (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri } } ?: emptyList()
    return several.ifEmpty { listOfNotNull(intent?.data) }
  }
}
