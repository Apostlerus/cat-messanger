// Стенд сверки окна: сравнение снимков и сведений о странице. Работает в Electron:
// снимки читает и пишет его же средствами (nativeImage), других зависимостей нет.
const { nativeImage } = require('electron')
const path = require('path')
const fs = require('fs')
const { UsageError, shown } = require('./args')

// Шум самой съёмки: одно и то же окно, снятое дважды, расходится в десятках точек на скруглённых краях
// и у полосы прокрутки, не больше чем на 5 ступеней яркости из 255 (измерено: self=old, self=new и команда runs).
// Отличием считается расхождение больше этого числа
const NOISE = 8
// Уменьшенная картинка (смайлик, стикер, аватарка) изредка сглаживается чуть иначе: несколько точек расходятся до
// 15 ступеней. Глазу этого не видно, и это тоже шум: точек сверх порога не больше FEW, и ни одна не дальше FAINT
const FEW = 50
const FAINT = 24
const differs = (d) => d.points > FEW || d.max > FAINT

// Сведения о странице, которых на снимке не видно (их собирает shoot.js), и как они названы в отчёте
const FACTS = [
  ['text', 'текст'],
  ['attrs', 'подсказки и подписи'],
  ['cursors', 'вид указателя мыши'],
  ['focus', 'элемент с вводом'],
  ['outline', 'рамка у элемента с вводом'],
  ['focusVisible', 'признак ввода с клавиатуры'],
  ['controls', 'число кнопок и полей'],
  ['feed', 'положение ленты'],
  ['dialog', 'размер диалога']
]

// Снимок в памяти: ширина, высота и точки подряд, по четыре байта на точку
// (в Windows порядок такой: синий, зелёный, красный, непрозрачность)
function read(file) {
  if (!fs.existsSync(file)) throw new UsageError('Нет снимка ' + shown(file))
  const image = nativeImage.createFromPath(file)
  const { width, height } = image.getSize()
  if (image.isEmpty() || width === 0 || height === 0) throw new Error('снимок не читается: ' + file)
  return { width, height, data: image.toBitmap() }
}

function write(file, picture) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, nativeImage.createFromBitmap(picture.data, { width: picture.width, height: picture.height }).toPNG())
}

// Расхождение двух снимков одного размера. Расхождение точки — наибольшее из расхождений трёх её цветов.
// points — точек с расхождением больше порога, noise — с расхождением до порога, max — наибольшее расхождение,
// box — рамка вокруг точек сверх порога, mask — сами эти точки
function delta(a, b, threshold) {
  const { width, height } = a
  const mask = new Uint8Array(width * height)
  let points = 0
  let noise = 0
  let max = 0
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++, at++) {
      const i = at * 4
      const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]))
      if (d === 0) continue
      if (d > max) max = d
      if (d <= threshold) {
        noise++
        continue
      }
      points++
      mask[at] = 1
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return { points, noise, max, box: points === 0 ? null : [x0, y0, x1 + 1, y1 + 1], mask }
}

// Серый лист заданного размера
function blank(width, height) {
  const data = Buffer.alloc(width * height * 4, 128)
  for (let i = 3; i < data.length; i += 4) data[i] = 255
  return { width, height, data }
}

function paste(target, source, left, top) {
  for (let y = 0; y < source.height; y++) {
    source.data.copy(target.data, ((top + y) * target.width + left) * 4, y * source.width * 4, (y + 1) * source.width * 4)
  }
}

// Тот же снимок, но отличающиеся точки закрашены красным
function marked(picture, mask) {
  const data = Buffer.from(picture.data)
  for (let at = 0; at < mask.length; at++) {
    if (mask[at] === 0) continue
    data[at * 4] = 0
    data[at * 4 + 1] = 0
    data[at * 4 + 2] = 255
    data[at * 4 + 3] = 255
  }
  return { width: picture.width, height: picture.height, data }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Одна сцена: снимки прежнего и нового окна из папки прогона и запись о сцене из facts.json.
// Сцена сошлась, если снимки не расходятся больше шума, сведения о странице одинаковы, запросы к ядру те же
// и в том же порядке, а при съёмке не было неполадок. Для сцены с отличием в снимке в папку diff кладётся лист
// из трёх картинок рядом: прежнее окно, новое, новое с отличиями красным
function compareScene(dir, name, info) {
  const result = { name, pixels: 'exact', points: 0, noise: 0, max: 0, box: null, facts: [], calls: 0, callsDiffer: false, reordered: false, problems: [], failed: false, verdict: '' }
  const old = (info && info.old) || {}
  const now = (info && info.new) || {}
  for (const [side, record] of [['old', old], ['new', now]]) {
    for (const text of record.problems || []) result.problems.push(side + ': ' + text)
  }
  const sheet = path.join(dir, 'diff', name + '.png')
  if (fs.existsSync(sheet)) fs.unlinkSync(sheet)

  const parts = []
  const files = { old: path.join(dir, name + '.old.png'), new: path.join(dir, name + '.new.png') }
  const absent = ['old', 'new'].filter((side) => !fs.existsSync(files[side]))
  if (absent.length > 0) {
    result.pixels = 'missing'
    parts.push('снимок: нет файла ' + absent.map((side) => name + '.' + side + '.png').join(' и '))
  } else {
    const a = read(files.old)
    const b = read(files.new)
    if (a.width !== b.width || a.height !== b.height) {
      result.pixels = 'size'
      parts.push('снимок: разный размер, ' + a.width + 'x' + a.height + ' и ' + b.width + 'x' + b.height)
    } else {
      const d = delta(a, b, NOISE)
      Object.assign(result, { points: d.points, noise: d.noise + d.points, max: d.max, box: d.box })
      if (differs(d)) {
        result.pixels = 'different'
        parts.push('снимок: точек ' + d.points + ', рамка ' + d.box[0] + ',' + d.box[1] + '–' + d.box[2] + ',' + d.box[3] + ', до ' + d.max + ' из 255')
        const page = blank(a.width * 3 + 20, a.height)
        paste(page, a, 0, 0)
        paste(page, b, a.width + 10, 0)
        paste(page, marked(b, d.mask), a.width * 2 + 20, 0)
        write(sheet, page)
      } else if (result.noise > 0) result.pixels = 'noise'
    }
  }

  if (!old.facts || !now.facts) result.facts.push('не сняты')
  else {
    for (const [key, title] of FACTS) {
      if (!same(old.facts[key], now.facts[key])) result.facts.push(title)
    }
  }
  if (result.facts.length > 0) parts.push('сведения о странице: ' + result.facts.join(', '))

  if (Array.isArray(old.calls) && Array.isArray(now.calls)) {
    result.calls = old.calls.length
    if (!same([...old.calls].sort(), [...now.calls].sort())) {
      result.callsDiffer = true
      parts.push('запросы к ядру: другой набор')
    } else if (!same(old.calls, now.calls)) {
      result.reordered = true
      parts.push('запросы к ядру: другой порядок')
    }
  }
  if (result.problems.length > 0) parts.push('неполадки съёмки: ' + result.problems.join(' | '))

  const noise = result.pixels === 'noise' ? ' (шум съёмки: точек ' + result.noise + ', до ' + result.max + ' из 255)' : ''
  const matched = result.pixels === 'exact' || result.pixels === 'noise'
  result.failed = parts.length > 0
  if (!result.failed) result.verdict = 'совпало' + noise
  else result.verdict = 'ОТЛИЧИЕ. ' + (matched ? ['снимок совпал' + noise, ...parts] : parts).join('; ')
  return result
}

// Итог по всем сценам
function summarize(results) {
  const count = (test) => results.filter(test).length
  const matched = count((r) => r.pixels === 'exact' || r.pixels === 'noise')
  const exact = count((r) => r.pixels === 'exact')
  const failed = count((r) => r.failed)
  const lines = [
    'Сцен: ' + results.length + '. Снимки совпали: ' + matched + ' (точка в точку ' + exact + ', с шумом съёмки ' + (matched - exact) + '), отличаются: ' + (results.length - matched),
    'Сведения о странице отличаются в сценах: ' + count((r) => r.facts.length > 0) +
      '. Запросов к ядру записано: ' + results.reduce((sum, r) => sum + r.calls, 0) +
      '; сцен с другим набором запросов: ' + count((r) => r.callsDiffer) + ', с другим порядком: ' + count((r) => r.reordered),
    'Сцен с неполадками съёмки: ' + count((r) => r.problems.length > 0)
  ]
  return { lines, failed }
}

// Сцены-двойники: одинаковы и снимок нового окна, и сведения о странице, и запросы. Значит, шаги или данные одной
// из них ни на что больше не влияют: окно изменилось, и сцена снимает не то, что обещает её имя. Прежнее и новое
// окно при этом совпадают, поэтому сама сверка такого не заметит. Бывают и двойники нарочно (Escape закрыл меню, и
// окно вернулось к прежнему виду): у такой сцены названо, на какую она похожа, — twin. Возвращает строки отчёта
function twins(dir, scenes, facts) {
  const picture = (name) => read(path.join(dir, name + '.new.png'))
  const record = (name) => JSON.stringify([facts[name].new.facts, facts[name].new.calls])
  const alike = (first, second) => {
    if (record(first) !== record(second)) return false
    const a = picture(first)
    const b = picture(second)
    return a.width === b.width && a.height === b.height && !differs(delta(a, b, NOISE))
  }
  // Сцена с неполадкой уже названа в отчёте, и сравнивать в ней может быть нечего
  const shot = scenes.filter(({ name }) => facts[name].new.facts && fs.existsSync(path.join(dir, name + '.new.png')))
  const lines = []
  const seen = new Map()
  for (const { name, twin } of shot) {
    if (twin !== undefined) {
      if (shot.some((scene) => scene.name === twin) && !alike(name, twin)) lines.push(name + ' должна выглядеть как ' + twin + ', а отличается')
      continue
    }
    const others = seen.get(record(name)) || []
    const same = others.find((other) => alike(name, other))
    if (same !== undefined) lines.push(name + ' неотличима от ' + same + ': её шаги или данные ни на что не влияют')
    seen.set(record(name), [...others, name])
  }
  return lines
}

// Одно и то же окно в двух прогонах: показывает, насколько устойчива сама съёмка
function runs(first, second, side) {
  for (const dir of [first, second]) {
    if (!fs.existsSync(dir)) throw new UsageError('Нет папки прогона ' + shown(dir))
  }
  const tail = '.' + side + '.png'
  const names = fs
    .readdirSync(first)
    .filter((file) => file.endsWith(tail) && fs.existsSync(path.join(second, file)))
    .map((file) => file.slice(0, -tail.length))
    .sort()
  const lines = []
  let exact = 0
  let noisy = 0
  let worst = 0
  let different = 0
  for (const name of names) {
    const a = read(path.join(first, name + tail))
    const b = read(path.join(second, name + tail))
    if (a.width !== b.width || a.height !== b.height) {
      different++
      lines.push('ОТЛИЧАЕТСЯ ' + name + ': разный размер, ' + a.width + 'x' + a.height + ' и ' + b.width + 'x' + b.height)
      continue
    }
    const d = delta(a, b, NOISE)
    if (differs(d)) {
      different++
      lines.push('ОТЛИЧАЕТСЯ ' + name + ': точек ' + d.points + ', до ' + d.max + ' из 255')
    } else if (d.max === 0) exact++
    else {
      noisy++
      worst = Math.max(worst, d.max)
    }
  }
  return { lines, total: names.length, exact, noisy, worst, different }
}

// Один и тот же участок снимков прежнего и нового окна, увеличенный: сверху прежнее окно, под ним новое,
// внизу новое с отличиями красным. Здесь красным закрашена любая разница, и шум съёмки тоже
function crop(dir, name, box, zoom) {
  const a = read(path.join(dir, name + '.old.png'))
  const b = read(path.join(dir, name + '.new.png'))
  const [x0, y0, x1, y1] = box
  if (!(x0 >= 0 && y0 >= 0 && x1 > x0 && y1 > y0 && x1 <= Math.min(a.width, b.width) && y1 <= Math.min(a.height, b.height))) {
    throw new UsageError('Участок ' + box.join(',') + ' не помещается в снимок ' + a.width + 'x' + a.height + ': нужны левый верхний и правый нижний углы внутри снимка')
  }
  const width = x1 - x0
  const height = y1 - y0
  const cut = (picture) => {
    const data = Buffer.alloc(width * height * 4)
    for (let y = 0; y < height; y++) picture.data.copy(data, y * width * 4, ((y0 + y) * picture.width + x0) * 4, ((y0 + y) * picture.width + x1) * 4)
    return { width, height, data }
  }
  // Увеличение без сглаживания: каждая точка становится квадратом
  const enlarge = (picture) => {
    const data = Buffer.alloc(width * zoom * height * zoom * 4)
    for (let y = 0; y < height * zoom; y++) {
      for (let x = 0; x < width * zoom; x++) {
        const from = (Math.floor(y / zoom) * width + Math.floor(x / zoom)) * 4
        picture.data.copy(data, (y * width * zoom + x) * 4, from, from + 4)
      }
    }
    return { width: width * zoom, height: height * zoom, data }
  }
  const before = cut(a)
  const after = cut(b)
  const d = delta(before, after, 0)
  const page = blank(width * zoom, (height * zoom + 6) * 3)
  ;[before, after, marked(after, d.mask)].forEach((part, index) => paste(page, enlarge(part), 0, index * (height * zoom + 6)))
  const target = path.join(dir, 'crop', name + '-' + box.join('-') + '.png')
  write(target, page)
  return { target, width: page.width, height: page.height, points: d.points }
}

module.exports = { NOISE, compareScene, summarize, twins, runs, crop }
