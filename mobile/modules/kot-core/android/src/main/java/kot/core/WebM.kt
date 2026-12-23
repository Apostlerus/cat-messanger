package kot.core

import android.media.MediaDataSource
import android.media.MediaExtractor
import android.media.MediaFormat
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer

/** Файл в памяти: голосовые не попадают на диск незашифрованными, даже на время. */
internal class Memory(private val bytes: ByteArray) : MediaDataSource() {
  override fun getSize() = bytes.size.toLong()

  override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
    if (position >= bytes.size) return -1
    val count = minOf(size, bytes.size - position.toInt())
    bytes.copyInto(buffer, offset, position.toInt(), position.toInt() + count)
    return count
  }

  override fun close() {}
}

/** Кусочек записи: байты Opus и на какой миллисекунде он звучит. */
internal class Frame(val at: Long, val data: ByteArray)

/**
 * Голосовое: Opus в WebM, как его пишет и понимает Kot на компьютере.
 *
 * Собственная запись, а не готовая из Android, по двум причинам: готовая умеет писать только в файл на диске, и только
 * здесь в файле есть оглавление. Без него (у записей с компьютера его нет) перейти к середине нельзя.
 */
internal object WebM {
  const val RATE = 48000

  /** Как раскодировать: заголовок Opus. 312 — задержка кодировщика в отсчётах, её проигрыватель пропускает. */
  fun head(channels: Int): ByteArray =
    "OpusHead".toByteArray() + byteArrayOf(1, channels.toByte(), 0x38, 0x01, 0x80.toByte(), 0xBB.toByte(), 0, 0, 0, 0, 0)

  fun write(head: ByteArray, channels: Int, frames: List<Frame>, duration: Long): ByteArray {
    val clusters = mutableListOf<MutableList<Frame>>()
    for (frame in frames) {
      if (clusters.isEmpty() || frame.at - clusters.last()[0].at >= 1000) clusters.add(mutableListOf())
      clusters.last().add(frame)
    }
    val bodies = clusters.map { cluster ->
      val from = cluster[0].at
      val parts = cluster.map { val shift = (it.at - from).toInt(); el(0xA3, byteArrayOf(0x81.toByte(), (shift shr 8).toByte(), shift.toByte(), 0x80.toByte()), it.data) }
      el(0x1F43B675, el(0xE7, number(from)), *parts.toTypedArray())
    }
    val info = el(0x1549A966, el(0x2AD7B1, number(1_000_000)), el(0x4489, real(duration.toDouble())), el(0x4D80, "Kot".toByteArray()), el(0x5741, "Kot".toByteArray()))
    val audio = el(0xE1, el(0xB5, real(RATE.toDouble())), el(0x9F, number(channels.toLong())))
    val track =
      el(0xAE, el(0xD7, number(1)), el(0x73C5, number(1)), el(0x83, number(2)), el(0x86, "A_OPUS".toByteArray()), el(0x63A2, head), el(0x56AA, number(6_500_000)), el(0x56BB, number(80_000_000)), audio)
    val tracks = el(0x1654AE6B, track)
    // Оглавление стоит до записи, а в нём — где что лежит. Длина у него от самих чисел не зависит, поэтому сперва её и узнаём
    var cues = cues(clusters, bodies, 0)
    cues = cues(clusters, bodies, (info.size + tracks.size + cues.size).toLong())
    val start = el(0x1A45DFA3, el(0x4286, number(1)), el(0x42F7, number(1)), el(0x42F2, number(4)), el(0x42F3, number(8)), el(0x4282, "webm".toByteArray()), el(0x4287, number(4)), el(0x4285, number(2)))
    return start + el(0x18538067, info, tracks, cues, *bodies.toTypedArray())
  }

  private fun cues(clusters: List<List<Frame>>, bodies: List<ByteArray>, from: Long): ByteArray {
    var place = from
    val points = clusters.mapIndexed { index, cluster ->
      el(0xBB, el(0xB3, number(cluster[0].at)), el(0xB7, el(0xF7, number(1)), el(0xF1, long(place)))).also { place += bodies[index].size }
    }
    return el(0x1C53BB6B, *points.toTypedArray())
  }

  private fun el(id: Long, vararg parts: ByteArray): ByteArray {
    val out = ByteArrayOutputStream()
    out.write(number(id))
    val size = parts.sumOf { it.size.toLong() }
    var width = 1
    while (size >= (1L shl (7 * width)) - 1) width++
    for (i in width - 1 downTo 0) out.write(((size or (1L shl (7 * width))) shr (8 * i)).toInt() and 0xff)
    for (part in parts) out.write(part)
    return out.toByteArray()
  }

  private fun el(id: Int, vararg parts: ByteArray) = el(id.toLong() and 0xffffffffL, *parts)

  private fun long(value: Long): ByteArray = ByteBuffer.allocate(8).putLong(value).array()

  private fun real(value: Double): ByteArray = ByteBuffer.allocate(8).putDouble(value).array()

  /** Число без лишних нулей впереди. */
  private fun number(value: Long): ByteArray = long(value).dropWhile { it == 0.toByte() }.toByteArray().ifEmpty { byteArrayOf(0) }

  private fun ByteArray.ifEmpty(other: () -> ByteArray) = if (isEmpty()) other() else this

  /** Чужая запись с оглавлением: кадры те же, WebM новый. Принимает всё, что принимает ядро: Opus в WebM и в Ogg. */
  fun indexed(bytes: ByteArray): ByteArray {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(Memory(bytes))
      val track = (0 until extractor.trackCount).firstOrNull { extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_AUDIO_OPUS }
      checkNotNull(track) { Words.say("Запись не удалось прочитать", "The recording could not be read") }
      val channels = extractor.getTrackFormat(track).getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      extractor.selectTrack(track)
      val frames = ArrayList<Frame>()
      val buffer = ByteBuffer.allocate(1 shl 16)
      while (true) {
        val size = extractor.readSampleData(buffer, 0)
        if (size < 0) break
        frames.add(Frame(extractor.sampleTime / 1000, ByteArray(size).also { buffer.position(0); buffer.get(it) }))
        buffer.clear()
        extractor.advance()
      }
      check(frames.isNotEmpty()) { Words.say("Запись не удалось прочитать", "The recording could not be read") }
      val last = frames.last()
      return write(head(channels), channels, frames, last.at + lengthOf(last.data) / (RATE / 1000))
    } finally {
      extractor.release()
    }
  }

  /** Сколько отсчётов (48 000 в секунду) в кадре: сказано в его первых байтах (RFC 6716, 3.1). */
  fun lengthOf(data: ByteArray): Int {
    if (data.isEmpty()) return 0
    val first = data[0].toInt() and 0xff
    val kind = first shr 3
    val one =
      when {
        kind < 12 -> intArrayOf(480, 960, 1920, 2880)[kind and 3]
        kind < 16 -> intArrayOf(480, 960)[kind and 1]
        else -> intArrayOf(120, 240, 480, 960)[kind and 3]
      }
    return one * when (first and 3) { 0 -> 1; 3 -> if (data.size > 1) data[1].toInt() and 0x3f else 1; else -> 2 }
  }
}
