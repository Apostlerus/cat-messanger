// Рисует пиксельные «аськины» смайлики Kot: npm run smileys
//
// Каждый смайлик — несколько кадров, кадр — сетка точек 20–32 на 20–22. Готовые SVG лежат в
// renderer/src/shared/emoji/icq и в git: кадры — группы <g>, анимация — <animate> видимости по кругу,
// без скриптов, поэтому смайлик двигается и в <img>, и фоном в стиле. shape-rendering: crispEdges —
// точки не размываются. Таблицу кодов, подписей и размеров команда переписывает в renderer/src/shared/emoji/icq.ts
// (между строками «<smileys>» и «</smileys>»): поправить смайлик или добавить новый можно здесь, в одном месте.
//
// Это свои рисунки в духе старой аськи, не копии: круглая жёлтая рожица с тёмным контуром, бликом слева сверху
// и тенью справа снизу, руки — круглые «варежки».
//
//   node scripts/smileys.js --sheet <файл.html>   ещё и лист со всеми кадрами крупно
const fs = require('fs')
const path = require('path')

const OUT = path.join(__dirname, '..', 'renderer', 'src', 'shared', 'emoji', 'icq')
const TABLE = path.join(__dirname, '..', 'renderer', 'src', 'shared', 'emoji', 'icq.ts')

// Цвета точек: буква в рисунке — цвет. «.» — пусто
const PAL = {
  K: '#1a1000', // контур
  Y: '#ffd21f', // лицо
  L: '#fff27a', // блик
  O: '#f0a000', // тень
  W: '#ffffff',
  B: '#1a1000', // зрачок
  M: '#7a1400', // рот
  T: '#ff6f86', // язык
  R: '#e8202a', // красное
  r: '#ff8a8a', // румянец
  C: '#38a8ff', // слеза
  c: '#a8dcff', // светлая вода
  G: '#26a641', // зелень
  g: '#7fd36b',
  N: '#a0522d', // кирпич
  n: '#d2875a',
  S: '#c8c8c8', // серое
  s: '#8a8a8a',
  P: '#9b4dff', // фиолетовое
  p: '#c99bff',
  A: '#ffb000', // янтарь (пиво)
  H: '#ff3b5c', // сердце
  Z: '#3b82f6', // синее
  X: '#e04010', // злое лицо
  x: '#ff8040'
}

// Округление до чётного на середине, как round в Python: рисунки сначала рисовались там, и точки должны совпасть
function roundEven(v) {
  const r = Math.round(v)
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}

class Frame {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.px = Array.from({ length: h }, () => Array(w).fill(null))
  }

  put(x, y, c) {
    x = roundEven(x)
    y = roundEven(y)
    if (x >= 0 && x < this.w && y >= 0 && y < this.h) this.px[y][x] = c
  }

  // Рисунок строками: «.» — пусто, буква — цвет из PAL
  sprite(rows, x0, y0) {
    rows.forEach((row, dy) => {
      ;[...row].forEach((ch, dx) => {
        if (ch !== '.') this.put(x0 + dx, y0 + dy, ch)
      })
    })
  }
}

// Круглая голова: заливка, тень снизу справа, блик сверху слева, контур
function disc(f, cx, cy, r, body = 'Y', light = 'L', shade = 'O', outline = 'K') {
  const inside = (x, y) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      if (!inside(x, y)) continue
      const edge = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ].some(([dx, dy]) => !inside(x + dx, y + dy))
      if (edge) {
        f.put(x, y, outline)
        continue
      }
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      if (shade && dx * 0.55 + dy * 0.85 > r * 0.55) f.put(x, y, shade)
      else if (light && (dx + r * 0.38) ** 2 + (dy + r * 0.45) ** 2 < (r * 0.28) ** 2) f.put(x, y, light)
      else f.put(x, y, body)
    }
  }
}

function line(f, x0, y0, x1, y1, c) {
  const n = Math.trunc(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) + 1
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(n - 1, 1)
    f.put(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, c)
  }
}

// Поворот кадра на четверть оборота (для катания по полу), квадратный кадр
function rotate(f, quarter) {
  const g = new Frame(f.w, f.h)
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const c = f.px[y][x]
      if (c === null) continue
      let nx = x
      let ny = y
      for (let k = 0; k < ((quarter % 4) + 4) % 4; k++) [nx, ny] = [f.w - 1 - ny, nx]
      g.put(nx, ny, c)
    }
  }
  return g
}

function paste(dst, src, ox, oy) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (src.px[y][x] !== null) dst.put(x + ox, y + oy, src.px[y][x])
}

// Кадр в пути SVG: по одному пути на цвет, строки разбиты на отрезки
function paths(f) {
  const runs = new Map()
  for (let y = 0; y < f.h; y++) {
    let x = 0
    while (x < f.w) {
      const c = f.px[y][x]
      if (c === null) {
        x++
        continue
      }
      let x1 = x
      while (x1 < f.w && f.px[y][x1] === c) x1++
      if (!runs.has(c)) runs.set(c, [])
      runs.get(c).push(`M${x} ${y}h${x1 - x}v1h${x - x1}z`)
      x = x1
    }
  }
  return [...runs].map(([c, d]) => `<path fill="${PAL[c]}" d="${d.join('')}"/>`).join('')
}

// frames: [[Frame, мс]]. Один кадр — без анимации. Иначе каждый кадр виден в своё время, по кругу
function svg(frames, w, h) {
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges">`
  if (frames.length === 1) return head + paths(frames[0][0]) + '</svg>\n'
  const total = frames.reduce((sum, [, ms]) => sum + ms, 0)
  let at = 0
  const out = frames.map(([fr, ms], i) => {
    const a = at / total
    const b = (at + ms) / total
    at += ms
    let values
    let times
    if (i === 0) [values, times] = ['visible;hidden', `0;${b.toFixed(4)}`]
    else if (i === frames.length - 1) [values, times] = ['hidden;visible', `0;${a.toFixed(4)}`]
    else [values, times] = ['hidden;visible;hidden', `0;${a.toFixed(4)};${b.toFixed(4)}`]
    const start = i === 0 ? 'visible' : 'hidden'
    const anim = `<animate attributeName="visibility" values="${values}" keyTimes="${times}" calcMode="discrete" dur="${(total / 1000).toFixed(3)}s" repeatCount="indefinite"/>`
    return `<g visibility="${start}">${anim}${paths(fr)}</g>`
  })
  return head + out.join('') + '</svg>\n'
}

// ------------------------------------------------------------------ части рожицы

const CX = 10
const CY = 11
const R = 8.3
const LE = [7, 9] // центры глаз
const RE = [13, 9]

const EYES = {
  open: ['WK', 'KK', 'KK'],
  big: ['WKK', 'KKK', 'KKK', 'KKK'],
  happy: ['.K.', 'K.K'],
  shut: ['KKK'],
  down: ['K.K', '.K.'],
  gt: ['K..', '.K.', 'K..'],
  lt: ['..K', '.K.', '..K'],
  heart: ['.H.H.', 'HHHHH', '.HHH.', '..H..'],
  heart2: ['HH.HH', 'HHHHH', '.HHH.', '..H..']
}

function eye(f, kind, which, dx = 0, dy = 0) {
  const rows = EYES[kind]
  const [ex, ey] = which === 'l' ? LE : RE
  const w = rows[0].length
  const x0 = ex - Math.floor(w / 2) + dx
  let y0 = ey - 1 + dy
  if (kind === 'happy' || kind === 'down') y0 = ey + dy
  if (kind === 'shut') y0 = ey + 1 + dy
  f.sprite(rows, x0, y0)
}

function eyes(f, kind, { dx = 0, dy = 0, right = null } = {}) {
  eye(f, kind, 'l', dx, dy)
  eye(f, right || kind, 'r', dx, dy)
}

const MOUTHS = {
  smile: [7, 13, ['K.....K', '.K...K.', '..KKK..']],
  grin: [7, 13, ['KKKKKKK', '.KWWWK.', '..KKK..']],
  laugh: [7, 13, ['KKKKKKK', 'KMMMMMK', '.KMTMK.', '..KKK..']],
  laugh2: [7, 13, ['KKKKKKK', '.KMTMK.', '..KKK..']],
  sad: [7, 14, ['..KKK..', '.K...K.', 'K.....K']],
  flat: [8, 15, ['KKKKK']],
  slant: [7, 14, ['....KKK', '.KKK...', 'K......']],
  wavy: [7, 14, ['.K...K.', 'K.K.K.K', '...K...']],
  o: [8, 13, ['.KK.', 'KMMK', 'KMMK', '.KK.']],
  o_small: [9, 14, ['KK', 'KK']],
  O: [7, 13, ['.KKK.', 'KMMMK', 'KMMMK', 'KMMMK', '.KKK.']],
  kiss: [10, 13, ['K.', '.K', 'K.', '.K']],
  tongue: [7, 13, ['K.....K', '.KKKKK.', '..KTK..', '..KTK..', '...K...']],
  tongue2: [7, 13, ['K.....K', '.KKKKK.', '..KTK..', '...K...']],
  zip: [6, 15, ['KSKSKSKS']],
  cat: [8, 14, ['K.K.K', '.K.K.']],
  smirk: [8, 13, ['......K', 'K....K.', '.KKKK..']],
  evil: [6, 13, ['K.......K', '.KKKKKKK.', '..KWKWK..', '...KKK...']]
}

function mouth(f, kind, dx = 0, dy = 0) {
  const [x, y, rows] = MOUTHS[kind]
  f.sprite(rows, x + dx, y + dy)
}

function face({ w = 20, h = 20, cx = CX, cy = CY, r = R, body = 'Y', light = 'L', shade = 'O' } = {}) {
  const f = new Frame(w, h)
  disc(f, cx, cy, r, body, light, shade)
  return f
}

const HAND = ['.KKK.', 'KYYYK', 'KLYYK', 'KYYOK', '.KKK.']
const THUMB = ['.KK...', 'KLYK..', 'KYYK..', 'KYYKKK.', 'KYYYYYK', 'KYYKKKK', 'KYYYYYK', 'KYYKKKK', 'KYYYYOK', '.KKKKK.']
const HEART = ['.H.H.', 'HHHHH', '.HHH.', '..H..']
const HEART_S = ['H.H', 'HHH', '.H.']
const STAR = ['.L.', 'LWL', '.L.']
const DROP = ['C', 'C']
const STEAM = ['.S.', 'SSS', '.S.']
const Z_BIG = ['ZZZ', '..Z', '.Z.', 'ZZZ']
const Z_SMALL = ['ZZ', '.Z', 'ZZ']
const MUG = ['.WWWW..', 'WWWWWW.', 'KAAAAKKK', 'KAAAAK.K', 'KAAAAK.K', 'KAAAAKKK', 'KAAAAK..', '.KKKK...']
const ROSE = ['.RR.', 'RRRR', 'RRRR', '.RR.', '.G..', 'GGG.', '.G..', '.G..']
const HALO = ['.LLLLLL.', 'L......L', '.LLLLLL.']
const HORN_L = ['R.', 'RR', 'RR']
const HORN_R = ['.R', 'RR', 'RR']
const NOTE = ['.KK', '.K.', '.K.', 'KK.', 'KK.']
const WALL = ['NNNnNNN', 'nnnnnnn', 'NnNNNnN', 'nnnnnnn']
const PALM = ['.K.K.K.K.', 'KOKOKOKOK', 'KOKOKOKOK', 'KOOOOOOOK', 'KOOOOOOOK', '.KOOOOOK.', '..KOOOK..', '..KOOOK..']
const QUESTION = ['.KKK.', 'K...K', '...K.', '..K..', '.....', '..K..']

// Кирпичная стена справа от x0, со сдвигом рядов; shake — стена дрогнула от удара
function brickWall(f, x0, shake = 0) {
  for (let y = 0; y < f.h; y++) {
    const row = WALL[y % 4]
    for (let i = 0; i < f.w - x0; i++) {
      const ch = row[(i + (Math.floor(y / 2) % 2 ? 2 : 0)) % row.length]
      f.put(x0 + i + shake, y, ch === 'N' ? 'N' : ch === 'n' ? 's' : ch)
    }
  }
  for (let y = 0; y < f.h; y++) f.put(x0 + shake, y, 'K')
}

const range = (n) => Array.from({ length: n }, (_, i) => i)

// ------------------------------------------------------------------ смайлики
// [id, код в панели, подпись, как набрать (регулярное выражение без своих групп), кадры [кадр, мс], ширина, высота].
// Порядок — как в панели: сначала лица, потом действия

const SMILEYS = []
const add = (id, code, title, pattern, frames, w = 20, h = 20) => SMILEYS.push({ id, code, title, pattern, frames, w, h })

function smileFace(eyeKind = 'open') {
  const f = face()
  eyes(f, eyeKind)
  mouth(f, 'smile')
  return f
}
add('smile', ':)', 'Улыбка', '[:=]-?\\)+', [
  [smileFace(), 2200],
  [smileFace('shut'), 160]
])

function laughFrame(dy, m) {
  const f = face({ cy: CY + dy })
  eyes(f, 'happy', { dy })
  mouth(f, m, 0, dy)
  return f
}
add('laugh', ':D', 'Смех', '[:=]-?D+', [
  [laughFrame(0, 'laugh'), 180],
  [laughFrame(-1, 'laugh2'), 180],
  [laughFrame(0, 'laugh'), 180],
  [laughFrame(-1, 'laugh2'), 180]
])

{
  const f1 = face()
  eyes(f1, 'open')
  mouth(f1, 'smile')
  const f2 = face()
  eye(f2, 'open', 'l')
  eye(f2, 'happy', 'r')
  mouth(f2, 'smirk')
  add('wink', ';)', 'Подмигиваю', ';-?\\)+', [
    [f1, 1200],
    [f2, 700]
  ])
}

function sad(e = 'open', dy = 1) {
  const f = face()
  eyes(f, e, { dy })
  mouth(f, 'sad')
  line(f, 5, 7, 8, 6, 'K')
  line(f, 15, 7, 12, 6, 'K')
  return f
}
add('sad', ':(', 'Грущу', '[:=]-?\\(+', [
  [sad(), 2000],
  [sad('shut', 0), 160]
])

function cry(phase) {
  const f = face()
  eyes(f, 'shut')
  mouth(f, 'sad')
  line(f, 5, 7, 8, 6, 'K')
  line(f, 15, 7, 12, 6, 'K')
  for (const x of [6, 14]) {
    for (let i = 0; i < 3; i++) {
      const y = 11 + ((phase + i * 2) % 6) + i
      if (y < 20) f.sprite(DROP, x, y)
    }
  }
  return f
}
add('cry', ":'(", 'Плачу ручьём', ":'-?\\(+", range(3).map((p) => [cry(p), 140]))

function tongue(m) {
  const f = face()
  eyes(f, 'open', { right: 'happy' })
  mouth(f, m)
  return f
}
add('tongue', ':P', 'Дразнюсь', '[:=]-?P', [
  [tongue('tongue'), 300],
  [tongue('tongue2'), 300]
])

function wow(big) {
  const f = face()
  eyes(f, big ? 'big' : 'open', { dy: big ? -1 : 0 })
  mouth(f, big ? 'O' : 'o')
  return f
}
add('wow', ':O', 'Ого', '[:=]-?[O0]', [
  [wow(false), 700],
  [wow(true), 900]
])

function cool(glint) {
  const f = face()
  f.sprite(['KKKKKKKKKKKKK', 'KKKKK...KKKKK', '.KKK.....KKK.'], 4, 8)
  mouth(f, 'smirk')
  for (const [x, y] of glint) f.put(x, y, 'W')
  return f
}
add('cool', '8-)', 'Круто', '[8B]-\\)', [
  [cool([]), 1400],
  [
    cool([
      [5, 8],
      [6, 9]
    ]),
    120
  ],
  [
    cool([
      [7, 8],
      [8, 9]
    ]),
    120
  ],
  [
    cool([
      [12, 8],
      [13, 9]
    ]),
    120
  ],
  [
    cool([
      [14, 8],
      [15, 9]
    ]),
    120
  ]
])

function kiss(hy) {
  const f = face({ w: 24 })
  eyes(f, 'happy')
  mouth(f, 'kiss')
  if (hy !== null) f.sprite(hy < 4 ? HEART_S : HEART, hy < 4 ? 17 : 16, hy)
  return f
}
add(
  'kiss',
  ':*',
  'Целую',
  ':-?\\*',
  [
    [kiss(null), 700],
    [kiss(11), 180],
    [kiss(8), 180],
    [kiss(5), 180],
    [kiss(2), 220]
  ],
  24
)

function angry(puff) {
  const f = face({ body: 'X', light: 'x', shade: 'R' })
  eyes(f, 'open', { dy: 1 })
  mouth(f, 'sad')
  line(f, 5, 6, 8, 8, 'K')
  line(f, 15, 6, 12, 8, 'K')
  if (puff === 1) {
    f.sprite(STEAM, 1, 1)
    f.sprite(STEAM, 16, 1)
  } else if (puff === 2) {
    f.sprite(['S.S', '.S.'], 0, 0)
    f.sprite(['S.S', '.S.'], 17, 0)
  }
  return f
}
add('angry', '>:(', 'Злюсь', '>:-?\\(', [
  [angry(0), 400],
  [angry(1), 200],
  [angry(2), 200]
])

function neutral(dx, e = 'open') {
  const f = face()
  eyes(f, e, { dx })
  mouth(f, 'flat')
  return f
}
add('neutral', ':|', 'Без слов', ':-?\\|', [
  [neutral(0), 1500],
  [neutral(-1), 600],
  [neutral(1), 600],
  [neutral(0, 'shut'), 150]
])

function skeptic(up) {
  const f = face()
  eyes(f, 'open')
  mouth(f, 'slant')
  line(f, 5, 6, 8, 6, 'K')
  line(f, 12, 5 - up, 15, 5 - up + (up ? 0 : 1), 'K')
  return f
}
add('skeptic', ':/', 'Сомневаюсь', ':-?[/\\\\]', [
  [skeptic(0), 1200],
  [skeptic(1), 900]
])

function worried(dx) {
  const f = face()
  eyes(f, 'open', { dx })
  mouth(f, 'wavy')
  line(f, 5, 6, 8, 5, 'K')
  line(f, 15, 6, 12, 5, 'K')
  return f
}
add('worried', ':S', 'Растерянно', ':-?S', [
  [worried(-1), 260],
  [worried(1), 260]
])

function blush(on) {
  const f = face()
  eyes(f, 'down')
  mouth(f, 'o_small')
  if (on) {
    for (const x of [4, 5, 15, 16]) f.put(x, 12, 'r')
    f.put(5, 13, 'r')
    f.put(15, 13, 'r')
  }
  return f
}
add('blush', ':[', 'Смущаюсь', ':-?\\[', [
  [blush(true), 700],
  [blush(false), 500]
])

function angel(dy) {
  const f = face({ cy: CY + 1 })
  eyes(f, 'happy', { dy: 1 })
  mouth(f, 'smile', 0, 1)
  f.sprite(HALO, 6, dy)
  return f
}
add('angel', 'O:)', 'Ангел', '[O0]:-?\\)', [
  [angel(0), 400],
  [angel(1), 400]
])

function devil(brow) {
  const f = new Frame(20, 20)
  f.sprite(HORN_L, 3, 2)
  f.sprite(HORN_R, 15, 2)
  disc(f, CX, CY, R, 'P', 'p', 'P')
  eyes(f, 'open', { dy: 1 })
  mouth(f, 'evil')
  line(f, 5, 6 + brow, 8, 8, 'K')
  line(f, 15, 6 + brow, 12, 8, 'K')
  return f
}
add('devil', ']:)', 'Чертёнок', '[\\]>]:-?[)>]', [
  [devil(0), 600],
  [devil(1), 300]
])

function lol(dx, phase) {
  const f = face({ cx: CX + dx })
  eyes(f, 'gt', { dx, right: 'lt' })
  mouth(f, 'laugh', dx)
  f.sprite(DROP, 3 + dx - phase, 8 + phase)
  f.sprite(DROP, 17 + dx + phase, 8 + phase)
  return f
}
add('lol', 'xD', 'Ухахатываюсь', 'xD+', [
  [lol(-1, 0), 120],
  [lol(1, 1), 120],
  [lol(-1, 2), 120],
  [lol(1, 0), 120]
])

function silent(dx) {
  const f = face()
  eyes(f, 'open', { dx })
  mouth(f, 'zip')
  return f
}
add('silent', ':X', 'Молчу', ':-?X', [
  [silent(0), 1200],
  [silent(-1), 500],
  [silent(1), 500]
])

function sleep(phase) {
  const f = face({ w: 22 })
  eyes(f, 'shut')
  mouth(f, 'o_small')
  if (phase >= 1) f.sprite(Z_SMALL, 15, 4)
  if (phase >= 2) f.sprite(Z_BIG, 18, 0)
  return f
}
add(
  'sleep',
  '|-)',
  'Сплю',
  '\\|-\\)',
  [
    [sleep(0), 500],
    [sleep(1), 500],
    [sleep(2), 900]
  ],
  22
)

function cat(twitch) {
  const f = new Frame(20, 20)
  f.sprite(['K....', 'KK...', 'KYK..', 'KYYK.'], 2, 1 + twitch)
  f.sprite(['....K', '...KK', '..KYK', '.KYYK'], 14, 1)
  disc(f, CX, CY + 0.5, R, 'Y', 'L', 'O')
  eyes(f, 'open', { dy: 1 })
  mouth(f, 'cat')
  f.put(10, 13, 'T')
  for (const y of [13, 15]) {
    line(f, 1, y, 4, 14, 'K')
    line(f, 16, 14, 19, y, 'K')
  }
  return f
}
add('cat', ':3', 'Мур', ':-?3', [
  [cat(0), 1500],
  [cat(1), 160],
  [cat(0), 160],
  [cat(1), 160]
])

function love(beat) {
  const f = face()
  eyes(f, beat ? 'heart2' : 'heart')
  mouth(f, 'smile')
  return f
}
add('love', '*IN LOVE*', 'Влюблённо', '\\*IN LOVE\\*', [
  [love(0), 350],
  [love(1), 250]
])

// --- действия

function wall(step) {
  const f = new Frame(30, 20)
  const hit = step === 3
  brickWall(f, 24, hit ? 1 : 0)
  const cx = [9, 11.5, 14, 15.6, 13, 11][step]
  disc(f, cx, CY, R)
  const dx = roundEven(cx - CX)
  if (hit) {
    eye(f, 'gt', 'l', dx)
    eye(f, 'lt', 'r', dx)
    mouth(f, 'O', dx)
    f.sprite(STAR, 20, 1)
    f.sprite(STAR, 22, 15)
    f.sprite(STAR, 13, 0)
  } else {
    eye(f, 'open', 'l', dx + 1)
    eye(f, 'open', 'r', dx + 1)
    mouth(f, 'flat', dx + 1)
    line(f, 5 + dx, 6, 8 + dx, 7, 'K')
    line(f, 15 + dx, 6, 12 + dx, 7, 'K')
  }
  return f
}
add(
  'wall',
  '*WALL*',
  'Бьюсь головой о стену',
  '\\*WALL\\*',
  [
    [wall(0), 300],
    [wall(1), 90],
    [wall(2), 90],
    [wall(3), 260],
    [wall(4), 120],
    [wall(5), 120]
  ],
  30
)

function rofl(i) {
  const tile = face()
  eyes(tile, 'gt', { right: 'lt' })
  mouth(tile, 'laugh')
  tile.sprite(DROP, 3, 9)
  tile.sprite(DROP, 16, 9)
  const f = new Frame(32, 20)
  const xs = [0, 3, 6, 9, 12, 9, 6, 3]
  const q = [0, 1, 2, 3, 0, 3, 2, 1][i]
  paste(f, rotate(tile, q), xs[i], 0)
  return f
}
add(
  'rofl',
  '*ROFL*',
  'Катаюсь со смеху',
  '\\*ROFL\\*',
  range(8).map((i) => [rofl(i), 110]),
  32
)

function clap(together) {
  const f = face({ w: 24, h: 22, cx: 12 })
  eye(f, 'happy', 'l', 2)
  eye(f, 'happy', 'r', 2)
  mouth(f, 'laugh2', 2)
  if (together) {
    f.sprite(HAND, 7, 16)
    f.sprite(HAND, 12, 16)
    f.sprite(['L.L', '.L.'], 3, 15)
    f.sprite(['L.L', '.L.'], 18, 15)
    f.put(12, 14, 'W')
  } else {
    f.sprite(HAND, 0, 14)
    f.sprite(HAND, 19, 14)
  }
  return f
}
add(
  'clap',
  '*CLAP*',
  'Хлопаю',
  '\\*CLAP\\*',
  [
    [clap(false), 160],
    [clap(true), 160]
  ],
  24,
  22
)

function dance(i) {
  const f = new Frame(26, 20)
  const dx = [-2, 0, 2, 0][i]
  const cy = CY + (i % 2 === 0 ? 0 : 1)
  disc(f, 13 + dx, cy, 7.6)
  eye(f, 'happy', 'l', 3 + dx)
  eye(f, 'happy', 'r', 3 + dx)
  mouth(f, 'smile', 3 + dx)
  if (i % 2 === 0) {
    f.sprite(HAND, 2 + dx, 2)
    f.sprite(HAND, 20 + dx, 10)
  } else {
    f.sprite(HAND, 2 + dx, 10)
    f.sprite(HAND, 20 + dx, 2)
  }
  f.sprite(NOTE, i < 2 ? 22 : 0, i < 2 ? 14 : 0)
  return f
}
add(
  'dance',
  '*DANCE*',
  'Танцую',
  '\\*DANCE\\*',
  range(4).map((i) => [dance(i), 220]),
  26
)

function facepalm(y) {
  const f = face({ h: 22 })
  eyes(f, 'open')
  mouth(f, 'flat')
  if (y !== null) f.sprite(PALM, 6, y)
  return f
}
add(
  'facepalm',
  '*FACEPALM*',
  'Рукалицо',
  '\\*FACEPALM\\*',
  [
    [facepalm(null), 600],
    [facepalm(16), 80],
    [facepalm(11), 80],
    [facepalm(6), 1200]
  ],
  20,
  22
)

function scratch(dy) {
  const f = face({ w: 22 })
  eyes(f, 'open', { dx: -1, dy: -1 })
  mouth(f, 'slant')
  f.sprite(HAND, 15, 1 + dy)
  f.sprite(QUESTION, 0, 0)
  return f
}
add(
  'scratch',
  '*SCRATCH*',
  'Чешу затылок',
  '\\*SCRATCH\\*',
  [
    [scratch(0), 140],
    [scratch(1), 140]
  ],
  22
)

function drink(up) {
  const f = face({ w: 27 })
  eyes(f, 'happy')
  mouth(f, 'smile')
  f.sprite(MUG, 18, 10 - up)
  return f
}
add(
  'drink',
  '*DRINK*',
  'За встречу',
  '\\*DRINK\\*',
  [
    [drink(0), 700],
    [drink(3), 500]
  ],
  27
)

function rose(sway) {
  const f = face({ w: 24 })
  eyes(f, 'happy')
  mouth(f, 'smile')
  f.sprite(ROSE, 19 + sway, 7)
  f.sprite(HAND, 17, 14)
  return f
}
add(
  'rose',
  '@}->--',
  'Дарю розу',
  '@\\}->--|@\\}-;-+|\\*ROSE\\*',
  [
    [rose(0), 500],
    [rose(1), 500]
  ],
  24
)

function thumbs(dy) {
  const f = face({ w: 25 })
  eyes(f, 'open', { right: 'happy' })
  mouth(f, 'smile')
  f.sprite(THUMB, 18, 10 + dy)
  return f
}
add(
  'thumbs',
  '*THUMBS UP*',
  'Класс',
  '\\*THUMBS UP\\*',
  [
    [thumbs(0), 300],
    [thumbs(-2), 300]
  ],
  25
)

function hi(i) {
  const f = face({ w: 24 })
  eyes(f, 'open')
  mouth(f, 'grin')
  const x = [18, 19, 18, 17][i]
  const y = [3, 2, 3, 2][i]
  f.sprite(HAND, x, y)
  if (i % 2 === 0) {
    f.put(x + 6, y + 1, 'K')
    f.put(x + 6, y + 3, 'K')
  } else {
    f.put(x - 1, y - 1, 'K')
    f.put(x + 1, y - 2, 'K')
  }
  return f
}
add(
  'hi',
  '*HI*',
  'Привет',
  '\\*HI\\*',
  range(4).map((i) => [hi(i), 150]),
  24
)

function nod(dy) {
  const f = face({ cy: 10 + dy, r: 7.8 })
  eyes(f, 'happy', { dy })
  mouth(f, 'smile', 0, dy)
  return f
}
add('yes', '*YES*', 'Да', '\\*YES\\*', [
  [nod(0), 180],
  [nod(2), 180]
])

function shake(dx) {
  const f = face({ cx: CX + dx, r: 7.8 })
  eyes(f, 'shut', { dx })
  mouth(f, 'flat', dx)
  return f
}
add('no', '*NO*', 'Нет', '\\*NO\\*', [
  [shake(-2), 150],
  [shake(0), 100],
  [shake(2), 150],
  [shake(0), 100]
])

// ------------------------------------------------------------------ запись

const js = (text) => "'" + text.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"

function writeAll() {
  fs.mkdirSync(OUT, { recursive: true })
  for (const name of fs.readdirSync(OUT)) if (name.endsWith('.svg')) fs.unlinkSync(path.join(OUT, name))
  for (const { id, frames, w, h } of SMILEYS) fs.writeFileSync(path.join(OUT, id + '.svg'), svg(frames, w, h))

  // Таблица в icq.ts — между строками-метками; остальное в файле не трогается
  const source = fs.readFileSync(TABLE, 'utf8')
  const start = source.indexOf('// <smileys>')
  const end = source.indexOf('// </smileys>')
  if (start < 0 || end < start) throw new Error('в icq.ts нет меток <smileys> и </smileys>')
  const from = source.indexOf('\n', start) + 1
  const to = source.lastIndexOf('\n', end) + 1
  const rows = SMILEYS.map(({ id, code, title, pattern, w, h }) => `  [${js(id)}, ${js(code)}, ${js(title)}, ${js(pattern)}, ${w}, ${h}],`)
  fs.writeFileSync(TABLE, source.slice(0, from) + rows.join('\n') + '\n' + source.slice(to))
  console.log('смайликов ' + SMILEYS.length + ': ' + path.relative(process.cwd(), OUT))
}

// Лист: все кадры каждого смайлика подряд, вчетверо крупнее
function writeSheet(file) {
  const strip = ({ frames, w, h }) =>
    frames
      .map(([fr]) => {
        const one = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 4}" height="${h * 4}" shape-rendering="crispEdges">${paths(fr)}</svg>`
        return `<span style="display:inline-block;margin:2px;border:1px solid #ddd;background:#fff">${one}</span>`
      })
      .join('')
  const rows = SMILEYS.map((one) => `<div style="margin:6px 0"><b style="display:inline-block;width:110px">${one.code}</b>${strip(one)}</div>`)
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="font:13px sans-serif;background:#f3f3f3">${rows.join('')}</body>`)
  console.log('лист: ' + file)
}

writeAll()
const sheet = process.argv.indexOf('--sheet')
if (sheet >= 0) writeSheet(process.argv[sheet + 1])
