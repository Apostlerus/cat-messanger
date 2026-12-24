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
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.File
import java.io.Serializable
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import org.json.JSONObject

/**
 * Что человек выбрал к отправке. Окну достаётся картинка, готовая к отправке, или ярлык файла; сам файл по ярлыку
 * открывает ядро, когда сообщение уходит (phone/files.js). Разрешений на чужие файлы Kot не просит: система показывает
 * свой выбор и пускает только к выбранному.
 */
internal object Picked {
  private const val MAX_BYTES = 2L * 1024 * 1024 * 1024

  private class One(val uri: Uri, val name: String, val mime: String, val size: Long, val copy: File?)

  private val files = ConcurrentHashMap<String, One>()

  /** Куда программа камеры положит снимок. */
  fun shot(context: Context) = File(context.cacheDir, "camera").apply { mkdirs() }.resolve(UUID.randomUUID().toString() + ".jpg")

  /** Выбранное — для окна: { kind: picture, picture } или { kind: file, file }. Вид «file» отправляет и картинку как есть. */
  fun take(context: Context, kind: String, uri: Uri): JSONObject {
    if (kind == "camera") return JSONObject().put("kind", "picture").put("picture", Pictures.prepare(context, uri))
    if (kind == "sticker") return JSONObject().put("kind", "picture").put("picture", Pictures.sticker(context, uri))
    val mime = context.contentResolver.getType(uri) ?: ""
    if (kind != "file" && mime.startsWith("image/")) {
      // Не готовится (слишком большая, испорчена) — уйдёт файлом, как и на компьютере
      val picture = try { Pictures.prepare(context, uri) } catch (_: Exception) { null } catch (_: OutOfMemoryError) { null }
      if (picture != null) return JSONObject().put("kind", "picture").put("picture", picture)
    }
    return JSONObject().put("kind", "file").put("file", offer(context, uri, mime, kind == "gallery"))
  }

  private fun offer(context: Context, uri: Uri, mime: String, gallery: Boolean): JSONObject {
    val (known, told) = describe(context, uri)
    // Настоящих имён галерея Android 13 и новее не говорит, вместо них номер: «32.mp4»
    val numbered = gallery && known.substringBeforeLast('.').all { it.isDigit() }
    val name = if (numbered) (if (mime.startsWith("image/")) Words.say("Фото ", "Photo ") else Words.say("Видео ", "Video ")) + SimpleDateFormat("yyyy-MM-dd HH-mm-ss", Locale.US).format(Date()) + "." + known.substringAfterLast('.', "mp4") else known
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
    val ticket = UUID.randomUUID().toString()
    files[ticket] = one
    return JSONObject().put("ticket", ticket).put("name", name).put("size", one.size).put("mime", mime).put("data", JSONObject.NULL)
  }

  private fun describe(context: Context, uri: Uri): Pair<String, Long> {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
      if (it.moveToFirst()) return (it.getString(0) ?: Words.say("файл", "file")) to (if (it.isNull(1)) 0L else it.getLong(1))
    }
    return (uri.lastPathSegment ?: Words.say("файл", "file")) to 0L
  }

  private fun copy(context: Context, from: ParcelFileDescriptor): File {
    val to = File(context.cacheDir, "picked").apply { mkdirs() }.resolve(UUID.randomUUID().toString())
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
    val one = files[ticket] ?: throw IllegalStateException(Words.say("Файл больше не выбран: выберите его ещё раз", "The file is no longer selected: choose it again"))
    val file =
      if (one.copy != null) ParcelFileDescriptor.open(one.copy, ParcelFileDescriptor.MODE_READ_ONLY)
      else context.contentResolver.openFileDescriptor(one.uri, "r") ?: throw IllegalStateException(Words.say("Файл не удалось прочитать", "The file could not be read"))
    return JSONObject().put("size", file.statSize).put("fd", file.detachFd()).put("name", one.name).put("mime", one.mime)
  }

  fun forget(ticket: String) {
    files.remove(ticket)?.copy?.delete()
  }

  /** Что осталось от прошлого запуска. */
  fun clean(context: Context) {
    for (name in arrayOf("picked", "camera", "sent")) File(context.cacheDir, name).deleteRecursively()
  }
}

/** Что выбрать: gallery — фото и видео, picture и sticker — только картинка, camera — снять (shot — куда положить снимок), file — любой файл. */
internal class Choice(val kind: String, val shot: String?) : Serializable

/** Окно выбора. У каждого вида своё: галерея системы, программа камеры или обзор файлов. */
internal class PickContract : AppContextActivityResultContract<Choice, Uri?> {
  override fun createIntent(context: Context, input: Choice): Intent =
    when (if (input.kind == "sticker") "picture" else input.kind) {
      "camera" -> {
        val to = Outside.uri(context, File(input.shot!!))
        Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, to).apply {
          clipData = ClipData.newRawUri("", to)
          addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
      }
      "gallery" if Build.VERSION.SDK_INT >= 33 -> Intent(MediaStore.ACTION_PICK_IMAGES)
      "gallery" -> browse().putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "video/*"))
      "picture" if Build.VERSION.SDK_INT >= 33 -> Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
      "picture" -> browse().setType("image/*")
      else -> browse()
    }

  private fun browse() = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")

  override fun parseResult(input: Choice, resultCode: Int, intent: Intent?): Uri? =
    when {
      resultCode != android.app.Activity.RESULT_OK -> null
      input.kind == "camera" -> Uri.fromFile(File(input.shot!!))
      else -> intent?.data
    }
}
