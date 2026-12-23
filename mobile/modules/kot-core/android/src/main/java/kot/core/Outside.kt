package kot.core

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import java.io.File
import org.json.JSONObject

/** Отдаёт другим программам временные копии файлов, по одной и только те, что человек сам открыл или переслал. */
class KotFiles : FileProvider()

/** Файлы за пределами Kot: «Загрузки», галерея и другие программы. Пишет в них ядро (phone/files.js). */
internal object Outside {
  private const val ANY = "application/octet-stream"

  fun uri(context: Context, file: File): Uri = FileProvider.getUriForFile(context, context.packageName + ".files", file)

  /** Вид файла — только по расширению: тому, что назвал отправитель, верить нельзя. */
  private fun typeOf(name: String) = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: ANY

  /** Новый файл в папке Kot: номер уже открытого файла и его адрес. Пока он не записан целиком, другим он не виден. */
  fun create(context: Context, where: String, name: String): JSONObject {
    val pictures = where == "pictures"
    val place = if (pictures) MediaStore.Images.Media.EXTERNAL_CONTENT_URI else MediaStore.Downloads.EXTERNAL_CONTENT_URI
    val resolver = context.contentResolver
    // Занятое имя Android меняет сам. Но Android 10 помнит и файлы, удалённые в обход него, и тогда отказывает:
    // помогает следующее имя — «отчёт (2).pdf»
    val uri = (1..20).firstNotNullOfOrNull { resolver.insert(place, entry(if (it == 1) name else numbered(name, it), pictures)) } ?: throw IllegalStateException(Words.say("Файл не удалось создать", "The file could not be created"))
    val file =
      try {
        resolver.openFileDescriptor(uri, "w")
      } catch (err: Exception) {
        resolver.delete(uri, null, null)
        throw err
      } ?: throw IllegalStateException(Words.say("Файл не удалось создать", "The file could not be created"))
    return JSONObject().put("uri", uri.toString()).put("fd", file.detachFd())
  }

  private fun numbered(name: String, number: Int): String {
    val dot = name.lastIndexOf('.')
    return if (dot > 0) name.take(dot) + " ($number)" + name.drop(dot) else "$name ($number)"
  }

  private fun entry(name: String, pictures: Boolean) =
    ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, name)
      put(MediaStore.MediaColumns.MIME_TYPE, typeOf(name))
      put(MediaStore.MediaColumns.RELATIVE_PATH, (if (pictures) Environment.DIRECTORY_PICTURES else Environment.DIRECTORY_DOWNLOADS) + "/Kot")
      // Пока файл не записан целиком, другим он не виден
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }

  /** Записан (ok) — показать его всем и сказать, под каким именем он лёг; нет — убрать. */
  fun finish(context: Context, address: String, ok: Boolean): String? {
    val uri = Uri.parse(address)
    if (!ok) {
      context.contentResolver.delete(uri, null, null)
      return null
    }
    context.contentResolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
    return context.contentResolver.query(uri, arrayOf(MediaStore.MediaColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
  }

  /** Своя временная картинка для других программ. Прежняя с тем же именем заменяется, остаток стирает Picked.clean. */
  fun temp(context: Context, name: String) = File(context.cacheDir, "sent").apply { mkdirs() }.resolve(name)

  /** «Поделиться» текстом, а если есть picture — картинкой с этим текстом под ней. Кому, человек выбирает сам. */
  fun send(context: Context, text: String, picture: File?) {
    val send = Intent(Intent.ACTION_SEND).setType(if (picture == null) "text/plain" else typeOf(picture.name)).putExtra(Intent.EXTRA_TEXT, text)
    if (picture != null) attach(send, uri(context, picture))
    context.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  private fun attach(send: Intent, uri: Uri) {
    send.putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    send.clipData = ClipData.newRawUri("", uri)
  }

  /** Открыть временную копию другой программой или поделиться ею. */
  fun show(context: Context, path: String, share: Boolean) {
    val file = File(path)
    val uri = uri(context, file)
    val type = typeOf(file.name)
    val intent = if (share) Intent.createChooser(Intent(Intent.ACTION_SEND).setType(type).also { attach(it, uri) }, null) else Intent(Intent.ACTION_VIEW).setDataAndType(uri, type)
    try {
      context.startActivity(intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: ActivityNotFoundException) {
      throw IllegalStateException(Words.say("На телефоне нет программы, которая открывает такие файлы. Его можно сохранить", "No app on this phone opens such files. You can save it"))
    }
  }
}
