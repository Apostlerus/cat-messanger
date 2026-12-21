package kot.core

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.net.IDN
import java.net.Inet6Address
import java.net.InetAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.URI
import java.net.URL
import java.net.URLEncoder
import java.nio.ByteBuffer
import java.nio.charset.Charset
import javax.net.ssl.HttpsURLConnection
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONObject

/**
 * Загружает страницу и картинку для превью ссылки (electron/previews.js). Правила те же, что на компьютере
 * (electron/web.js): только https, без кукисов, адреса своей сети не загружаются, о том, что это Kot, сайт не узнаёт.
 * Картинку система здесь же и уменьшает: на компьютере это делает окно.
 */
internal object Web {
  private const val MAX_PAGE = 2 * 1024 * 1024
  private const val MAX_PICTURE = 6 * 1024 * 1024
  private const val MAX_HOPS = 6
  private const val TIMEOUT = 8000
  private const val AGENT = "Mozilla/5.0"
  /** Точек в картинке: больше ядро не считает переносимым (core/imagesize.js). */
  private const val MAX_POINTS = 50_000_000L
  /** Готовая картинка: по тем же меркам, что у компьютера (features/send-message/lib/previewImage.ts). */
  private const val READY_BYTES = 47 * 1024
  private const val READY_SIDE = 560
  private const val MIN_SIDE = 32
  private val TRIES = listOf(1f to 80, 1f to 60, 0.75f to 60, 0.5f to 50)
  private val KINDS = setOf("image/jpeg", "image/png", "image/gif", "image/webp")

  private class Answer(val url: String, val mime: String, val bytes: ByteArray)

  /** Страница: { url, mime, html }; html нет, если это не страница. */
  fun page(url: String): JSONObject {
    val answer = get(url, "text/html,application/xhtml+xml", MAX_PAGE, true)
    val out = JSONObject().put("url", answer.url).put("mime", answer.mime)
    return out.put("html", if (isPage(answer.mime)) decode(answer) else JSONObject.NULL)
  }

  /** Картинка: { mime, data, width, height } или null — не годится. */
  fun picture(url: String): JSONObject? {
    val bytes = get(url, "image/jpeg,image/png,image/webp,image/gif", MAX_PICTURE, false).bytes
    val bitmap =
      ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes))) { decoder, info, _ ->
        val (width, height) = info.size.width to info.size.height
        check(info.mimeType in KINDS && min(width, height) >= MIN_SIDE && width.toLong() * height <= MAX_POINTS) { "Картинка не годится" }
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val scale = min(1f, READY_SIDE.toFloat() / max(width, height))
        decoder.setTargetSize(max(1, (width * scale).roundToInt()), max(1, (height * scale).roundToInt()))
      }
    try {
      for ((scale, quality) in TRIES) {
        val width = max(1, (bitmap.width * scale).roundToInt())
        val height = max(1, (bitmap.height * scale).roundToInt())
        val ready = Pictures.jpeg(if (scale == 1f) bitmap else Bitmap.createScaledBitmap(bitmap, width, height, true), quality)
        if (ready.size > READY_BYTES) continue
        return JSONObject().put("mime", "image/jpeg").put("data", Base64.encodeToString(ready, Base64.NO_WRAP)).put("width", width).put("height", height)
      }
      return null
    } finally {
      bitmap.recycle()
    }
  }

  private fun isPage(mime: String) = mime.startsWith("text/html") || mime.startsWith("application/xhtml")

  private fun decode(answer: Answer): String {
    val said = Regex("charset\\s*=\\s*[\"']?([\\w-]+)", RegexOption.IGNORE_CASE)
    val name = (said.find(answer.mime) ?: said.find(String(answer.bytes, 0, min(4096, answer.bytes.size), Charsets.ISO_8859_1)))?.groupValues?.get(1)
    val charset = try { if (name == null) Charsets.UTF_8 else Charset.forName(name) } catch (_: IllegalArgumentException) { Charsets.UTF_8 }
    return String(answer.bytes, charset)
  }

  private fun get(from: String, accept: String, limit: Int, page: Boolean): Answer {
    var at = plain(from)
    repeat(MAX_HOPS) {
      allow(at)
      val connection = at.openConnection() as HttpsURLConnection
      try {
        connection.instanceFollowRedirects = false
        connection.useCaches = false
        connection.connectTimeout = TIMEOUT
        connection.readTimeout = TIMEOUT
        connection.setRequestProperty("User-Agent", AGENT)
        connection.setRequestProperty("Accept", accept)
        connection.setRequestProperty("Accept-Language", "ru,en")
        val code = connection.responseCode
        if (code in 300..399) {
          at = plain(URL(at, connection.getHeaderField("Location") ?: throw IllegalStateException("переадресация в никуда")).toString())
          return@repeat
        }
        check(code == 200) { "сайт ответил $code" }
        val mime = (connection.contentType ?: "").lowercase()
        // Не страница: само содержимое не нужно, довольно узнать вид
        val bytes = if (page && !isPage(mime)) ByteArray(0) else read(connection, limit, page)
        return Answer(at.toString(), mime, bytes)
      } finally {
        connection.disconnect()
      }
    }
    throw IllegalStateException("слишком много переадресаций")
  }

  /** У страницы нужен только верх, до </head>: дальше разметки для карточек нет. */
  private fun read(connection: HttpsURLConnection, limit: Int, page: Boolean): ByteArray {
    val out = ByteArrayOutputStream()
    val part = ByteArray(32 * 1024)
    connection.inputStream.use { input ->
      while (true) {
        val count = input.read(part)
        if (count < 0) break
        out.write(part, 0, count)
        if (page && (out.size() >= limit || String(part, 0, count, Charsets.ISO_8859_1).contains("</head"))) break
        check(out.size() <= limit) { "слишком большой ответ" }
      }
    }
    return out.toByteArray()
  }

  /** Адрес, каким его понимает сеть: https вместо http, имя сайта и русские буквы — латиницей. */
  private fun plain(url: String): URL {
    val found = Regex("^https?://([^/?#]+)(.*)$", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)).find(url) ?: throw IllegalStateException("это не адрес страницы")
    val (host, rest) = found.destructured
    check('@' !in host) { "в адресе имя и пароль" }
    val path = rest.substringBefore('#').replace(Regex("[^\\x21-\\x7e]+")) { URLEncoder.encode(it.value, "UTF-8") }
    return URL("https://" + IDN.toASCII(host.lowercase()) + path)
  }

  /** Адреса своей сети (роутер, принтер, сам телефон) не загружаются, и после переадресации тоже. */
  private fun allow(url: URL) {
    check(url.protocol == "https" && url.port in listOf(-1, 443)) { "загружаются только обычные страницы https" }
    val host = url.host
    val number = host.startsWith("[") || Regex("[0-9.]+").matches(host)
    check(number || (host.contains('.') && !Regex(".*\\.(local|localhost|internal|lan|home|arpa)\\.?").matches(host))) { "это адрес своей сети" }
    // Через прокси имя превращает в адрес он, а не телефон
    val direct = ProxySelector.getDefault().select(URI("https", host, "/", null)).all { it.type() == Proxy.Type.DIRECT }
    if (number || direct) check(InetAddress.getAllByName(host).all(::outside)) { "это адрес своей сети" }
  }

  /** 198.18/15 — не своя сеть: такие адреса выдаёт вместо настоящих программа VPN, и через неё страница открывается. */
  private fun outside(ip: InetAddress): Boolean {
    if (ip.isAnyLocalAddress || ip.isLoopbackAddress || ip.isLinkLocalAddress || ip.isSiteLocalAddress || ip.isMulticastAddress) return false
    val bytes = ip.address.map { it.toInt() and 255 }
    if (ip is Inet6Address) return bytes[0] in 0x20..0x3f
    return bytes[0] != 0 && bytes[0] < 224 && !(bytes[0] == 100 && bytes[1] in 64..127) && !(bytes[0] == 192 && bytes[1] == 0 && bytes[2] == 0)
  }
}
