// APK по кускам: чтобы телефон скачивал из новой версии только то, что в ней изменилось.
//
// APK — это архив ZIP, и почти весь его объём — несколько больших файлов: движок Bare, React Native, код. От версии
// к версии меняются немногие, а остальные телефон берёт из APK, который на нём уже стоит. Поэтому APK режется по
// границам содержимого больших файлов: содержимое каждого — свой кусок, а всё, что между ними (мелкие файлы,
// заголовки, подпись), — тоже куски. Заголовок в кусок с содержимым не входит нарочно: в нём выравнивание, которое
// меняется, стоит файлу перед ним подрасти.
//
// Режут одинаково и выпускающий (scripts/release/publisher.js), и телефон (core/apkupdates.js). Правильно ли разрезано,
// решать не надо: каждый кусок сверяется с отпечатком из подписанной записи, и чужой или испорченный не подойдёт.
const fs = require('fs')
const b4a = require('b4a')
const { t } = require('./lang')

// Файлы меньше этого своего куска не получают
const BIG = 64 * 1024
// Хвост ZIP: 22 байта и комментарий, самое большее 64 КБ
const TAIL = 22 + 0xffff
const MAX_FILES = 100000

async function read(handle, at, size) {
  const out = b4a.allocUnsafeSlow(size)
  for (let done = 0; done < size; ) {
    const { bytesRead } = await handle.read(out, done, size - done, at + done)
    if (bytesRead === 0) throw new Error(t('Файл короче, чем ждали'))
    done += bytesRead
  }
  return out
}

const u16 = (buf, at) => buf[at] | (buf[at + 1] << 8)
const u32 = (buf, at) => (u16(buf, at) | (u16(buf, at + 2) << 16)) >>> 0

// Куски файла подряд, без пропусков: [{ start, size }]. Не ZIP — ошибка
async function cutApk(file) {
  const handle = await fs.promises.open(file, 'r')
  try {
    const { size } = await handle.stat()
    if (size < 22) throw new Error(t('Это не APK'))
    const tail = await read(handle, Math.max(0, size - TAIL), Math.min(size, TAIL))
    let end = tail.byteLength - 22
    while (end >= 0 && u32(tail, end) !== 0x06054b50) end--
    if (end < 0) throw new Error(t('Это не APK'))
    const count = u16(tail, end + 10)
    const length = u32(tail, end + 12)
    const from = u32(tail, end + 16)
    if (count > MAX_FILES || from + length > size) throw new Error(t('APK повреждён'))

    const list = await read(handle, from, length)
    const edges = new Set([0, size])
    for (let i = 0, at = 0; i < count; i++) {
      if (at + 46 > length || u32(list, at) !== 0x02014b50) throw new Error(t('APK повреждён'))
      const packed = u32(list, at + 20)
      const header = u32(list, at + 42)
      at += 46 + u16(list, at + 28) + u16(list, at + 30) + u16(list, at + 32)
      if (packed < BIG) continue
      // Длина имени и выравнивания в самом файле своя: в списке файлов она другая
      const local = await read(handle, header, 30)
      const start = header + 30 + u16(local, 26) + u16(local, 28)
      if (u32(local, 0) !== 0x04034b50 || start + packed > from) throw new Error(t('APK повреждён'))
      edges.add(start)
      edges.add(start + packed)
    }
    const sorted = [...edges].sort((a, b) => a - b)
    return sorted.slice(1).map((next, i) => ({ start: sorted[i], size: next - sorted[i] }))
  } finally {
    await handle.close()
  }
}

module.exports = { cutApk }
