package kot.core

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.regex.Matcher
import java.util.regex.Pattern

/**
 * Рисунки эмодзи: объёмные Fluent и пиксельные «аськины» колобки, те же, что в окне на компьютере.
 *
 * Лежат в assets/emoji, исходники — mobile/modules/kot-core/emoji: fluent — по файлу WebP на эмодзи, имя файла — коды
 * его знаков; icq.txt — точки всех колобков и сколько держится каждый кадр, его пишет scripts/smileys.js.
 */
internal object EmojiArt {
  private const val HOME = "emoji/fluent"
  /** Сколько памяти держат распакованные картинки: этого хватает на целую вкладку панели. */
  private const val ROOM = 16 * 1024 * 1024
  private val smooth = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)

  private lateinit var assets: android.content.res.AssetManager
  private val main = Handler(Looper.getMainLooper())
  private val workers = Executors.newFixedThreadPool(2) { job -> Thread(job, "kot-emoji").apply { priority = Thread.NORM_PRIORITY - 1 } }
  private val ready = object : LruCache<String, Bitmap>(ROOM) {
    override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount
  }
  private val asked = ConcurrentHashMap.newKeySet<String>()

  /** Для каких эмодзи есть картинка. Остальные рисует шрифт Android. */
  lateinit var names: Set<String>
    private set

  fun open(context: Context): Set<String> {
    assets = context.applicationContext.assets
    names = assets.list(HOME).orEmpty().map { it.removeSuffix(".webp") }.toSet()
    return names
  }

  /** Файлы — 256 точек по стороне. Мелкой картинке в строке столько не нужно: распаковывается вдвое или вчетверо меньшая. */
  private fun step(side: Int) = when {
    side <= 70 -> 4
    side <= 140 -> 2
    else -> 1
  }

  /** Картинка, если она уже распакована. Нет — распаковать в стороне и сказать then. */
  fun fluent(name: String, side: Int, then: (() -> Unit)?): Bitmap? {
    val key = name + "/" + step(side)
    ready.get(key)?.let { return it }
    if (!asked.add(key)) {
      // Уже распаковывается по другой просьбе
      if (then != null) main.postDelayed(then, 30)
      return null
    }
    workers.execute {
      load(name, side)
      asked.remove(key)
      if (then != null) main.post(then)
    }
    return null
  }

  /** То же сразу: в поле ввода картинка встаёт в ту же секунду, что и знак. */
  fun load(name: String, side: Int): Bitmap? {
    val key = name + "/" + step(side)
    ready.get(key)?.let { return it }
    val picture = runCatching {
      assets.open("$HOME/$name.webp").use { file ->
        val bytes = file.readBytes()
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
        // Три картинки набора меньше остальных: их уменьшать нечем
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = if (size.outWidth < 256) 1 else step(side) })
      }
    }.getOrNull() ?: return null
    ready.put(key, picture)
    return picture
  }

  fun draw(canvas: Canvas, picture: Bitmap, place: RectF) = canvas.drawBitmap(picture, null, place, smooth)

  /** Строки icq.txt: имя колобка — всё остальное о нём. Разбирается каждый, когда понадобится. */
  private val drawings by lazy {
    val lines = assets.open("emoji/icq.txt").bufferedReader().use { it.readLines() }
    val colors = lines[1].split(' ').associate { it[0] to Color.parseColor(it.substring(1)) }
    colors to lines.drop(2).filter { it.isNotEmpty() }.associate { it.substringBefore(' ') to it.substringAfter(' ') }
  }
  private val smileys = ConcurrentHashMap<String, Smiley>()

  fun smiley(id: String): Smiley = smileys.getOrPut(id) {
    val (colors, lines) = drawings
    val parts = lines.getValue(id).split(' ')
    val width = parts[0].toInt()
    val height = parts[1].toInt()
    Smiley(width, height, parts.drop(2).map { layer ->
      var end = 0
      val frames = layer.split(',').map { frame ->
        val points = frame.substringAfter(':')
        end += frame.substringBefore(':').toInt()
        end to Bitmap.createBitmap(IntArray(width * height) { colors[points[it]] ?: Color.TRANSPARENT }, width, height, Bitmap.Config.ARGB_8888)
      }
      Smiley.Layer(IntArray(frames.size) { frames[it].first }, frames.map { it.second })
    })
  }
}

/** Колобок. Слои лежат друг на друге, и у каждого свой круг кадров: щёки краснеют медленно, а пальчик крутится быстро. */
internal class Smiley(val width: Int, val height: Int, private val layers: List<Layer>) {
  class Layer(private val ends: IntArray, private val frames: List<Bitmap>) {
    val moves get() = frames.size > 1
    private fun index(now: Long): Int {
      val at = (now % ends.last()).toInt()
      return ends.indexOfFirst { at < it }
    }
    fun frame(now: Long) = if (moves) frames[index(now)] else frames[0]
    fun left(now: Long) = if (moves) ends[index(now)] - (now % ends.last()) else Long.MAX_VALUE
  }

  val moves = layers.any { it.moves }

  /** Через сколько миллисекунд сменится какой-нибудь из кадров. */
  fun left(now: Long) = layers.minOf { it.left(now) }

  /** dot — сколько точек экрана в точке рисунка: целое число, иначе точки выйдут разными. */
  fun draw(canvas: Canvas, left: Int, top: Int, dot: Int, now: Long) {
    val place = android.graphics.Rect(left, top, left + width * dot, top + height * dot)
    for (layer in layers) canvas.drawBitmap(layer.frame(now), null, place, SHARP)
  }

  private companion object {
    /** Без сглаживания: точки остаются квадратными. */
    val SHARP = Paint()
  }
}

/**
 * По каким правилам в поле ввода узнаются эмодзи и коды вроде «:)». Правила присылает окно, они те же, что у ленты
 * (renderer/src/shared/emoji): узнанное в поле и отправленное не может разойтись.
 */
internal object EmojiRules {
  data class Found(val start: Int, val end: Int, val name: String)

  /** Больше картинок в поле не ставим, дальше — знаки: иначе на тысячах смайликов каждая буква набиралась бы секунду. То
   *  же число — у ленты (mobile/src/shared/emoji/EmojiText.tsx). */
  private const val MANY = 200

  private class Rules(val codes: Pattern, val ids: List<String>, val one: Pattern)
  @Volatile private var rules: Rules? = null

  fun set(codes: String, ids: List<String>, one: String) {
    rules = Rules(Pattern.compile(codes, Pattern.CASE_INSENSITIVE or Pattern.UNICODE_CASE), ids, Pattern.compile(one))
  }

  fun find(text: CharSequence): List<Found> {
    val now = rules ?: return emptyList()
    // Сразу строкой: содержимое поля каждый поиск переписывал бы в строку заново
    val plain = text.toString()
    val out = ArrayList<Found>()
    val codes = now.codes.matcher(plain)
    val ones = now.one.matcher(plain)
    var last = 0
    while (out.size < MANY && codes.find()) {
      signs(ones, last, codes.start(), out)
      val group = (1..codes.groupCount()).first { codes.start(it) >= 0 }
      out += Found(codes.start(), codes.end(), EmojiSpan.ICQ + now.ids[group - 1])
      last = codes.end()
    }
    signs(ones, last, plain.length, out)
    return out.take(MANY)
  }

  /** Знаки Юникода, для которых есть картинка. Имя картинки — коды знаков, без признака цветного вида. */
  private fun signs(found: Matcher, from: Int, to: Int, out: ArrayList<Found>) {
    if (from >= to) return
    found.region(from, to)
    while (out.size < MANY && found.find()) {
      val name = found.group().codePoints().toArray().filter { it != 0xfe0f }.joinToString("-") { it.toString(16) }
      if (name in EmojiArt.names) out += Found(found.start(), found.end(), name)
    }
  }
}
