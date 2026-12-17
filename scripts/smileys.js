// Рисует пиксельные «аськины» смайлики Kot — колобков: npm run smileys
//
// Каждый смайлик — несколько кадров, кадр — сетка точек. Готовые SVG лежат в renderer/src/shared/emoji/icq и в git:
// кадры — группы <g>, анимация — <animate> видимости по кругу, без скриптов, поэтому смайлик двигается и в <img>,
// и фоном в стиле. shape-rendering: crispEdges — точки не размываются. Таблицу кодов, подписей и размеров команда
// переписывает в renderer/src/shared/emoji/icq.ts (между строками «<smileys>» и «</smileys>»): поправить смайлик
// или добавить новый можно здесь, в одном месте.
//
// Рисунки свои, в духе колобков старой аськи и QIP, но не копии: голова — круг с мягким тёмным контуром, жёлтый
// к низу и правому краю уходит в оранжевый, глаза — большие белые, зрачки смотрят к переносице, ручки — круглые
// кулачки и ладошки. Голову и кулачки рисует disc() по формуле, лица и предметы — строками точек.
//
//   node scripts/smileys.js --sheet <файл.html>   ещё и лист со всеми кадрами крупно
const fs = require('fs')
const path = require('path')

const OUT = path.join(__dirname, '..', 'renderer', 'src', 'shared', 'emoji', 'icq')
const TABLE = path.join(__dirname, '..', 'renderer', 'src', 'shared', 'emoji', 'icq.ts')

// Цвета точек. Одна буква — для рисунков строками («.» — пусто); длинные имена ставит только disc()
const PAL = {
  K: '#584207', // контур головы
  q: '#7d5a05',
  j: '#a97f04',
  1: '#fff36a', // блик
  2: '#ffe824', // лицо: от светлого к тёмному
  3: '#fde01a',
  4: '#fad60e',
  5: '#f7cb05',
  6: '#f3be01',
  7: '#eeae00',
  8: '#e39b00',
  9: '#cd8600',
  D: '#401510', // глаза и рот
  W: '#ffffff',
  w: '#cfe3f5', // стекло
  M: '#8a1a12', // рот внутри
  T: '#ff6b7a', // язык
  R: '#e3221b', // красное
  r: '#ff9c86', // румянец
  H: '#ff2e55', // сердце
  h: '#ff9fb4',
  B: '#1d1d22', // чёрное
  b: '#55555f',
  S: '#d4d8de', // серое
  s: '#8b929b',
  C: '#3fa9ff', // вода
  c: '#bde3ff',
  G: '#2aa845', // зелень
  g: '#8bd66f',
  N: '#8a4a1e', // коричневое
  n: '#c8803f',
  P: '#ff4fc3', // розовое
  p: '#ffb5e8',
  A: '#ffb21a', // пиво, пламя
  a: '#ffe9a8',
  Z: '#2f6fe0', // синее
  z: '#a3c6ff',
  V: '#7c3fdc', // фиолетовое
  O: '#ff7b1c', // оранжевое
  E: '#f3eedc', // бумага
  L: '#fffbe6', // свет
  // Красная голова (злюсь, чертёнок)
  rK: '#5a0b06',
  rq: '#7e140c',
  rj: '#a51d12',
  r2: '#ff8f7a',
  r3: '#ff7a66',
  r4: '#fb6552',
  r5: '#f4513f',
  r6: '#ea3f2e',
  r7: '#dc3022',
  r8: '#c82419',
  r9: '#ad1a12',
  // Зеленоватая (болею)
  gK: '#3e4a10',
  gq: '#5a6a14',
  gj: '#7a8c1c',
  g2: '#f1f7a0',
  g3: '#e6f08a',
  g4: '#d9e877',
  g5: '#cbdf63',
  g6: '#bcd452',
  g7: '#a9c443',
  g8: '#94b136',
  g9: '#7d9a2b'
}

const TONES = {
  yellow: { rim: ['K', 'q', 'j'], body: ['2', '3', '4', '5', '6', '7', '8', '9'] },
  red: { rim: ['rK', 'rq', 'rj'], body: ['r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9'] },
  green: { rim: ['gK', 'gq', 'gj'], body: ['g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9'] }
}

const RGB = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))]))

function nearest(rgb, keys) {
  let best = keys[0]
  let gap = Infinity
  for (const k of keys) {
    const c = RGB[k]
    const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2
    if (d < gap) {
      gap = d
      best = k
    }
  }
  return best
}

class Frame {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.px = Array.from({ length: h }, () => Array(w).fill(null))
  }

  put(x, y, c) {
    x = Math.round(x)
    y = Math.round(y)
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

  // Стереть точки (под предметом, который заслоняет лицо)
  clear(x0, y0, w, h) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && x < this.w && y >= 0 && y < this.h) this.px[y][x] = null
  }
}

const flip = (rows) => rows.map((row) => [...row].reverse().join(''))

// Круг с объёмом: мягкий контур, свет слева сверху, тень справа снизу. Каждая точка — среднее 16 проб,
// подогнанное к ближайшему цвету тона, поэтому край сглажен без полупрозрачных точек
function disc(f, cx, cy, r, tone = 'yellow') {
  const { rim, body } = TONES[tone]
  const keys = [...rim, ...body]
  const edge = r > 5 ? 1.0 : 0.8
  const shade = (px, py) => {
    const u = (px - (cx - 0.25 * r)) / r
    const v = (py - (cy - 0.2 * r)) / r
    const s = Math.hypot(u, v) * 0.85 + 0.35 * ((py - cy) / r) + 0.15 * ((px - cx) / r)
    return body[Math.max(0, Math.min(body.length - 1, Math.round(s * 6.2)))]
  }
  const N = 4
  for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
    for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
      let inside = 0
      const acc = [0, 0, 0]
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const px = x + (sx + 0.5) / N
          const py = y + (sy + 0.5) / N
          const d = Math.hypot(px - cx, py - cy)
          if (d > r) continue
          inside++
          const c = RGB[d > r - edge ? rim[0] : shade(px, py)]
          acc[0] += c[0]
          acc[1] += c[1]
          acc[2] += c[2]
        }
      }
      if (inside / (N * N) < 0.45) continue
      f.put(x, y, nearest(acc.map((v) => v / inside), keys))
    }
  }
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

// frames: [[Frame, мс]]. Один кадр — без анимации. Иначе точки, одинаковые во всех кадрах, рисуются один раз
// подложкой, а каждый кадр — группа только со своими точками, видна в своё время, по кругу. Так голова,
// которая не двигается, не повторяется в каждом кадре, и файл втрое меньше
function svg(frames, w, h) {
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges">`
  if (frames.length === 1) return head + paths(frames[0][0]) + '</svg>\n'
  const base = new Frame(w, h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = frames[0][0].px[y][x]
      if (c !== null && frames.every(([fr]) => fr.px[y][x] === c)) base.px[y][x] = c
    }
  }
  const own = (fr) => {
    const g = new Frame(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (base.px[y][x] === null) g.px[y][x] = fr.px[y][x]
    return g
  }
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
    return `<g visibility="${start}">${anim}${paths(own(fr))}</g>`
  })
  return head + paths(base) + out.join('') + '</svg>\n'
}

// ------------------------------------------------------------------ части колобка

// Глаза. Рисунок — левый глаз, 5 точек в ширину; правый — его зеркало, у пары общая средняя полоса.
// in — зрачок к переносице и вниз, out — к виску, y — сдвиг верхнего края от середины лица
const EYE = {
  in: { y: -6, rows: ['.DDD.', 'DWWWD', 'DWWWD', 'DWWDD', 'DWWDD', '.DDD.'] },
  out: { y: -6, rows: ['.DDD.', 'DWWWD', 'DWWWD', 'DDWWD', 'DDWWD', '.DDD.'] },
  up: { y: -6, rows: ['.DDD.', 'DWWDD', 'DWWDD', 'DWWWD', 'DWWWD', '.DDD.'] },
  upout: { y: -6, rows: ['.DDD.', 'DDWWD', 'DDWWD', 'DWWWD', 'DWWWD', '.DDD.'] },
  mid: { y: -6, rows: ['.DDD.', 'DWWWD', 'DWDWD', 'DWDWD', 'DWWWD', '.DDD.'] },
  big: { y: -7, rows: ['.DDD.', 'DWWWD', 'DWWWD', 'DWDWD', 'DWWWD', 'DWWWD', '.DDD.'] },
  dot: { y: -7, rows: ['.DDD.', 'DWWWD', 'DWWWD', 'DWWWD', 'DWWDD', 'DWWWD', '.DDD.'] },
  half: { y: -5, rows: ['DDDDD', 'DWWWD', 'DWWDD', '.DDD.'] },
  sleepy: { y: -4, rows: ['DDDDD', 'DWWDD', '.DDD.'] },
  happy: { y: -4, rows: ['.DDD.', 'D...D'] },
  shut: { y: -3, rows: ['D...D', '.DDD.'] },
  line: { y: -3, rows: ['DDDD.'] },
  gt: { y: -6, rows: ['DD...', '..DD.', '....D', '..DD.', 'DD...'] },
  x: { y: -6, rows: ['D..D.', '.DD..', '.DD..', 'D..D.'] },
  angry: { y: -6, rows: ['DD...', '..DD.', '.DDDD', 'DWWDD', 'DWWDD', '.DDD.'] },
  raised: { y: -7, rows: ['.DDD.', '.....', '.DDD.', 'DWWWD', 'DWWDD', 'DWWDD', '.DDD.'] }
}

// Рты по середине лица; y — сдвиг верхнего края вниз от середины
const MOUTH = {
  smile: { y: 2, rows: ['D.......D', '.D.....D.', '..DDDDD..'] },
  small: { y: 3, rows: ['D.....D', '.DDDDD.'] },
  grin: { y: 2, rows: ['DDDDDDDDD', 'DWWDWDWWD', '.DWWDWWD.', '..DDDDD..'] },
  laugh: { y: 2, rows: ['DDDDDDDDD', 'DMMMMMMMD', '.DMTTTMD.', '..DDDDD..'] },
  laugh2: { y: 2, rows: ['DDDDDDDDD', '.DMTTTMD.', '..DDDDD..'] },
  open: { y: 3, rows: ['.DDDDD.', 'DMMMMMD', '.DMTMD.', '..DDD..'] },
  sad: { y: 4, rows: ['..DDDDD..', '.D.....D.', 'D.......D'] },
  cry: { y: 3, rows: ['..DDDDD..', '.DMMMMMD.', 'DMMMMMMMD', 'DDDDDDDDD'] },
  flat: { y: 4, rows: ['DDDDDDD'] },
  o: { y: 3, rows: ['.DDD.', 'DMMMD', 'DMMMD', '.DDD.'] },
  O: { y: 2, rows: ['.DDD.', 'DMMMD', 'DMMMD', 'DMMMD', 'DMMMD', '.DDD.'] },
  tiny: { y: 4, rows: ['.D.', 'D.D', '.D.'] },
  tongue: { y: 2, rows: ['D.......D', '.DDDDDDD.', '..DTTTD..', '..DTTTD..', '...DDD...'] },
  tongue2: { y: 2, rows: ['D.......D', '.DDDDDDD.', '...DTTD..', '...DTTD..', '....DD...'] },
  smirk: { y: 2, rows: ['........D', 'D......D.', '.DDDDDD..'] },
  slant: { y: 4, rows: ['.....DD', '..DDD..', 'DD.....'] },
  wavy: { y: 3, rows: ['.DD...DD.', 'D..D.D..D', '....D....'] },
  grit: { y: 3, rows: ['DDDDDDDDD', 'DWDWDWDWD', 'DDDDDDDDD'] },
  cat: { y: 3, rows: ['D...D...D', '.DDD.DDD.'] },
  evil: { y: 2, rows: ['D.......D', 'DDDDDDDDD', '.DWDDDWD.', '..DDDDD..'] },
  teeth: { y: 3, rows: ['DDDDDDD', 'D.DWD.D', '.DDDDD.'] },
  scream: { y: 1, rows: ['..DDDDD..', '.DMMMMMD.', 'DMMMMMMMD', 'DMMMMMMMD', 'DMMTTTMMD', '.DMTTTMD.', '..DDDDD..'] }
}

// Колобок: кадр w×h, голова с центром (cx, cy) и радиусом r; ax, ay — середина лица в точках
class Kol extends Frame {
  constructor({ w = 21, h = 21, cx = 10.5, cy = 10.5, r = 9, tone = 'yellow' } = {}) {
    super(w, h)
    disc(this, cx, cy, r, tone)
    this.ax = Math.floor(cx)
    this.ay = Math.floor(cy)
  }

  at(rows, dx, dy) {
    this.sprite(rows, this.ax + dx, this.ay + dy)
  }

  eyes(left = 'in', right = left, dx = 0, dy = 0) {
    const l = EYE[left]
    const r = EYE[right]
    this.at(l.rows, -4 + dx, l.y + dy)
    this.at(flip(r.rows), r.rows[0].length - 5 + dx, r.y + dy)
  }

  mouth(kind, dx = 0, dy = 0) {
    const m = MOUTH[kind]
    this.at(m.rows, -Math.floor(m.rows[0].length / 2) + dx, m.y + dy)
  }

  cheeks(dy = 0, c = 'r') {
    this.at([c + c], -7, 1 + dy)
    this.at([c + c], 6, 1 + dy)
  }
}

// Ручки: кулачок — маленький круг с тем же объёмом, ладошка — круг с тремя пальцами
function fist(f, x, y, tone = 'yellow') {
  disc(f, x, y, 2.7, tone)
}

function palm(f, x, y) {
  disc(f, x, y + 1, 3, 'yellow')
  f.sprite(['.K.K.K.', 'K3K3K4K', 'K3K4K5K'], Math.round(x - 3.5), Math.round(y - 3))
  f.put(x - 1.5, y, 'K')
  f.put(x + 0.5, y, 'K')
}

const THUMB = ['.KK..', 'K33K.', 'K34K.', 'K34KKK', 'K44556K', 'K4KKKKK', 'K45666K', 'K5KKKK.', 'K56777K', '.KKKKK.']
const HEART = ['.HH.HH.', 'HhHHHHH', 'HhHHHHH', '.HHHHH.', '..HHH..', '...H...']
const HEART_S = ['HH.HH', 'HHHHH', '.HHH.', '..H..']
const DROP = ['.C.', 'CcC', '.C.']
const NOTE = ['..DD', '..D.', '..D.', 'DDD.', 'DD..']
const Z_BIG = ['ZZZZ', '..Z.', '.Z..', 'ZZZZ']
const Z_SMALL = ['ZZZ', '.Z.', 'ZZZ']
const SPARK = ['.L.', 'LWL', '.L.']
const MUG = ['.WWWWW..', 'WWWWWWW.', 'KAaAAAKKK', 'KAaAAAK.K', 'KAaAAAK.K', 'KAaAAAKKK', 'KAAAAAK..', '.KKKKK...']
const ROSE = ['.RRR.', 'RRrRR', 'RrRRR', '.RRR.', '..G..', '.GG..', '..G.G', '..GG.', '..G..']
const HALO = ['.aaaaaa.', 'aA....Aa', '.aaaaaa.']
const HORN = ['M....', 'MR...', 'MRR..', '.MRRR', '..MRR']
const WALL = ['NNNnNNN', 'nnnnnnn', 'NnNNNnN', 'nnnnnnn']
const BULB_ON = ['..LLL..', '.LaaaL.', 'LaaAaaL', 'LaAAAaL', '.LaAaL.', '..LsL..', '..SSS..', '..sss..', '...s...']
const BULB_OFF = ['..SSS..', '.SEEES.', 'SEEEEES', 'SEEEEES', '.SEEES.', '..SsS..', '..SSS..', '..sss..', '...s...']

// Буквы для табличек, 3–5 точек в ширину и 5 в высоту
const FONT = {
  S: ['XXX', 'X..', 'XXX', '..X', 'XXX'],
  O: ['XXX', 'X.X', 'X.X', 'X.X', 'XXX'],
  B: ['XX.', 'X.X', 'XX.', 'X.X', 'XX.'],
  A: ['.X.', 'X.X', 'XXX', 'X.X', 'X.X'],
  N: ['X..X', 'XX.X', 'X.XX', 'X..X', 'X..X'],
  E: ['XXX', 'X..', 'XX.', 'X..', 'XXX'],
  D: ['XX.', 'X.X', 'X.X', 'X.X', 'XX.'],
  R: ['XX.', 'X.X', 'XX.', 'X.X', 'X.X'],
  I: ['XXX', '.X.', '.X.', '.X.', 'XXX'],
  P: ['XXX', 'X.X', 'XXX', 'X..', 'X..'],
  Т: ['XXX', '.X.', '.X.', '.X.', '.X.'],
  О: ['XXX', 'X.X', 'X.X', 'X.X', 'XXX'],
  Р: ['XXX', 'X.X', 'XXX', 'X..', 'X..'],
  М: ['X...X', 'XX.XX', 'X.X.X', 'X...X', 'X...X'],
  З: ['XX.', '..X', '.X.', '..X', 'XX.'],
  '!': ['X', 'X', 'X', '.', 'X']
}

function textWidth(text) {
  return [...text].reduce((sum, ch) => sum + FONT[ch][0].length + 1, -1)
}

function text(f, str, x, y, c) {
  for (const ch of str) {
    f.sprite(
      FONT[ch].map((row) => row.replace(/X/g, c)),
      x,
      y
    )
    x += FONT[ch][0].length + 1
  }
}

// Табличка: рамка, фон, буквы
function plate(f, str, x, y, { ink = 'R', paper = 'W', frame = 'R', pad = 2 } = {}) {
  const w = textWidth(str) + pad * 2 + 2
  const h = 9
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) f.put(x + xx, y + yy, yy === 0 || yy === h - 1 || xx === 0 || xx === w - 1 ? frame : paper)
  f.put(x, y, null)
  f.put(x + w - 1, y, null)
  f.put(x, y + h - 1, null)
  f.put(x + w - 1, y + h - 1, null)
  text(f, str, x + pad + 1, y + 2, ink)
  return w
}

const range = (n) => Array.from({ length: n }, (_, i) => i)

// ------------------------------------------------------------------ смайлики
// [id, код в панели, подпись, как набрать (регулярное выражение без своих групп), кадры [кадр, мс], ширина, высота].
// Порядок — как в панели: сначала лица, потом действия

const SMILEYS = []
const add = (id, code, title, pattern, frames) => {
  const w = frames[0][0].w
  const h = frames[0][0].h
  SMILEYS.push({ id, code, title, pattern, frames, w, h })
}

function face(eyesL, mouth, { eyesR = eyesL, tone } = {}) {
  const f = new Kol({ tone })
  f.eyes(eyesL, eyesR)
  f.mouth(mouth)
  return f
}

// --- лица

add('smile', ':)', 'Улыбка', '[:=]-?\\)+', [
  [face('in', 'smile'), 2400],
  [face('shut', 'smile'), 150],
  [face('in', 'smile'), 1500],
  [face('out', 'smile'), 700]
])

{
  const laugh = (dy, m) => {
    const f = new Kol({ h: 22, cy: 11.5 + dy })
    f.eyes('happy')
    f.mouth(m)
    return f
  }
  add('laugh', ':D', 'Смех', '[:=]-?D+', [
    [laugh(0, 'laugh'), 160],
    [laugh(-1, 'laugh2'), 160],
    [laugh(0, 'laugh'), 160],
    [laugh(-1, 'laugh2'), 160]
  ])
}

add('wink', ';)', 'Подмигиваю', ';-?\\)+', [
  [face('in', 'smile'), 1300],
  [face('in', 'smirk', { eyesR: 'happy' }), 600]
])

{
  // Брови домиком: у переносицы выше, к вискам ниже; глаза на точку ниже обычного
  const sad = (e) => {
    const f = new Kol()
    f.at(['..DD...DD..', 'DD.......DD'], -5, -7)
    f.eyes(e, e, 0, 1)
    f.mouth('sad')
    return f
  }
  add('sad', ':(', 'Грущу', '[:=]-?\\(+', [
    [sad('in'), 2200],
    [sad('shut'), 160]
  ])
}

{
  const cry = (phase) => {
    const f = new Kol({ h: 22 })
    f.eyes('shut')
    f.mouth('cry')
    for (const x of [5, 15]) {
      for (let i = 0; i < 2; i++) {
        const y = 10 + ((phase * 2 + i * 5) % 11)
        f.sprite(DROP, x - 1 + (x > 10 ? 1 : -1) * Math.floor((y - 10) / 5), y)
      }
    }
    return f
  }
  add('cry', ":'(", 'Плачу ручьём', ":'-?\\(+", range(5).map((p) => [cry(p), 120]))
}

add('tongue', ':P', 'Дразнюсь', '[:=]-?P', [
  [face('in', 'tongue', { eyesR: 'happy' }), 260],
  [face('in', 'tongue2', { eyesR: 'happy' }), 260]
])

add('wow', ':O', 'Ого', '[:=]-?[O0]', [
  [face('mid', 'o'), 900],
  [face('big', 'O'), 1100]
])

{
  const cool = (glint) => {
    const f = new Kol()
    f.at(['BBBBBBBBBBBBBBBBB', '.BBBBBBB.BBBBBBB.', '.BBBBBB...BBBBBB.', '..BBBB.....BBBB..'], -8, -5)
    f.mouth('smirk')
    for (const [x, y] of glint) {
      f.put(f.ax + x, f.ay + y, 'w')
      f.put(f.ax + x + 1, f.ay + y - 1, 'W')
    }
    return f
  }
  add('cool', '8-)', 'Круто', '[8B]-\\)', [
    [cool([]), 1500],
    [cool([[-6, -3]]), 90],
    [cool([[-4, -3]]), 90],
    [cool([[3, -3]]), 90],
    [cool([[5, -3]]), 90]
  ])
}

{
  const kiss = (hy) => {
    const f = new Kol({ w: 26, h: 21 })
    f.eyes('shut')
    f.at(['.HH', 'HH.', '.HH'], 0, 3)
    f.cheeks(-1)
    if (hy !== null) f.sprite(hy < 3 ? HEART_S.slice(0, 3) : HEART_S, 21, hy)
    return f
  }
  add('kiss', ':*', 'Целую', ':-?\\*', [
    [kiss(null), 700],
    [kiss(9), 150],
    [kiss(6), 150],
    [kiss(3), 150],
    [kiss(0), 150]
  ])
}

{
  const angry = (dx, steam) => {
    const f = new Kol({ w: 23, cx: 11.5 + dx, tone: 'red' })
    f.eyes('angry')
    f.mouth('grit')
    if (steam) {
      f.sprite(['.s.', 's.s'], 0, 1)
      f.sprite(['.s.', 's.s'], 20, 1)
    }
    return f
  }
  add('angry', '>:(', 'Злюсь', '>:-?\\(', [
    [angry(-1, false), 120],
    [angry(1, true), 120],
    [angry(-1, true), 120],
    [angry(1, false), 120]
  ])
}

add('neutral', ':|', 'Без слов', ':-?\\|', [
  [face('in', 'flat'), 1500],
  [face('out', 'flat', { eyesR: 'in' }), 700],
  [face('in', 'flat'), 300],
  [face('in', 'flat', { eyesR: 'out' }), 700]
])

add('skeptic', ':/', 'Сомневаюсь', ':-?[/\\\\]', [
  [face('half', 'slant', { eyesR: 'raised' }), 1600],
  [face('half', 'slant', { eyesR: 'in' }), 500]
])

{
  const worried = (look, drop) => {
    const f = new Kol()
    if (look < 0) f.eyes('out', 'in')
    else if (look > 0) f.eyes('in', 'out')
    else f.eyes('mid')
    f.mouth('wavy')
    if (drop !== null) f.sprite(['.c', 'cC', 'CC'], 16, drop)
    return f
  }
  add('worried', ':S', 'Растерянно', ':-?S', [
    [worried(-1, null), 500],
    [worried(1, 3), 500],
    [worried(-1, 4), 500],
    [worried(0, 5), 500]
  ])
}

{
  const blush = (warm) => {
    const f = new Kol()
    f.eyes('shut')
    f.mouth('small')
    f.cheeks(0, warm ? 'R' : 'r')
    if (warm) f.cheeks(-1, 'r')
    return f
  }
  add('blush', ':[', 'Смущаюсь', ':-?\\[', [
    [blush(false), 900],
    [blush(true), 900]
  ])
}

{
  const angel = (hy) => {
    const f = new Kol({ h: 25, cy: 14.5 })
    f.eyes('up')
    f.mouth('smile')
    f.sprite(HALO, 7, hy)
    return f
  }
  add('angel', 'O:)', 'Ангел', '[O0]:-?\\)', [
    [angel(1), 400],
    [angel(0), 400]
  ])
}

{
  const devil = (blink) => {
    const f = new Kol({ h: 24, cy: 13.5, tone: 'red' })
    f.sprite(HORN, 3, 0)
    f.sprite(flip(HORN), 13, 0)
    f.eyes(blink ? 'line' : 'angry')
    f.mouth('evil')
    return f
  }
  add('devil', ']:)', 'Чертёнок', '[\\]>]:-?[)>]', [
    [devil(false), 2000],
    [devil(true), 150]
  ])
}

{
  const lol = (dy, tear) => {
    const f = new Kol({ h: 22, cy: 11.5 + dy })
    f.eyes('gt')
    f.mouth(dy ? 'laugh2' : 'laugh')
    f.sprite(DROP, 2, 7 + tear)
    f.sprite(DROP, 16, 7 + tear)
    return f
  }
  add('lol', 'xD', 'Ухахатываюсь', 'xD+', [
    [lol(0, 0), 140],
    [lol(-1, 1), 140],
    [lol(0, 2), 140],
    [lol(-1, 3), 140]
  ])
}

{
  const silent = (look) => {
    const f = new Kol()
    f.eyes(look < 0 ? 'out' : 'in', look > 0 ? 'out' : 'in')
    f.at(['DDDDDDDDD', 'DSsSsSsSD', 'DDDDDDDDD'], -4, 3)
    f.at(['SS', 'Ss'], 5, 4)
    return f
  }
  add('silent', ':X', 'Молчу', ':-?X', [
    [silent(-1), 900],
    [silent(1), 900]
  ])
}

{
  const sleep = (k) => {
    const f = new Kol({ w: 26, h: 22, cy: 12.5 })
    f.eyes('shut')
    f.mouth('tiny', 0, 1)
    if (k >= 1) f.sprite(Z_SMALL, 19, 5)
    if (k >= 2) f.sprite(Z_BIG, 21, 0)
    return f
  }
  add('sleep', '|-)', 'Сплю', '\\|-\\)', [
    [sleep(0), 600],
    [sleep(1), 600],
    [sleep(2), 900]
  ])
}

{
  const cat = (twitch) => {
    const f = new Kol({ h: 23, cy: 12.5 })
    const ear = ['K....', 'KK...', 'KpK..', 'K3pK.', 'K433K']
    f.sprite(ear, 3, twitch ? 2 : 1)
    f.sprite(flip(ear), 13, 1)
    f.eyes('in')
    f.mouth('cat')
    f.at(['DD'], -9, 3)
    f.at(['DD'], -9, 5)
    f.at(['DD'], 8, 3)
    f.at(['DD'], 8, 5)
    return f
  }
  add('cat', ':3', 'Мур', ':-?3', [
    [cat(false), 1400],
    [cat(true), 200]
  ])
}

{
  const love = (big) => {
    const f = new Kol()
    const heart = big ? ['HH.HH', 'HHHHH', 'HHHHH', '.HHH.', '..H..'] : ['.....', '.H.H.', '.HHH.', '..H..', '.....']
    f.at(heart, -6, -6)
    f.at(heart, 2, -6)
    f.mouth('smile')
    f.cheeks(0)
    return f
  }
  add('love', '*IN LOVE*', 'Влюблённо', '\\*IN LOVE\\*', [
    [love(true), 400],
    [love(false), 250]
  ])
}

add('grin', '*GRIN*', 'Во все зубы', '\\*GRIN\\*', [
  [face('up', 'grin'), 1500],
  [face('happy', 'grin'), 500]
])

{
  const crazy = (k) => {
    const f = new Kol()
    f.eyes(k % 2 ? 'big' : 'mid', k % 2 ? 'dot' : 'up')
    f.mouth(k % 2 ? 'tongue2' : 'tongue')
    return f
  }
  add('crazy', '*CRAZY*', 'Крыша едет', '\\*CRAZY\\*', range(4).map((k) => [crazy(k), 220]))
}

{
  const dead = (k) => {
    const f = new Kol()
    f.at(['D...D...D', '.D.D.D.D.', '..D...D..', '.D.D.D.D.', 'D...D...D'], -4, -6)
    f.mouth(k ? 'tongue2' : 'tongue')
    return f
  }
  add('dead', '*DEAD*', 'Наповал', '\\*DEAD\\*', [
    [dead(0), 900],
    [dead(1), 900]
  ])
}

{
  const nerd = (glint) => {
    const f = new Kol()
    f.at(['.BBBB.BBBB.', 'BwWWwBwWWwB', 'BWWDWBWDWWB', 'BWWDWBWDWWB', 'BwWWwBwWWwB', '.BBBB.BBBB.'], -5, -6)
    f.at(['B', 'B'], -7, -4)
    f.at(['B', 'B'], 6, -4)
    if (glint) {
      f.put(f.ax - 4, f.ay - 5, 'W')
      f.put(f.ax + 1, f.ay - 5, 'W')
    }
    f.at(['D.....D', '.DDDDD.', '..DWD..', '..DWD..', '...D...'], -3, 2)
    return f
  }
  add('nerd', '*NERD*', 'Зубрю', '\\*NERD\\*', [
    [nerd(false), 1400],
    [nerd(true), 200]
  ])
}

{
  const ninja = (look) => {
    const f = new Kol()
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        const c = f.px[y][x]
        if (c === null) continue
        const outline = c === 'K' || c === 'q'
        if (y < f.ay - 6 || y > f.ay - 1) f.px[y][x] = outline ? 'B' : y < f.ay - 6 ? 'b' : 'B'
      }
    }
    f.eyes(look < 0 ? 'out' : 'in', look > 0 ? 'out' : 'in')
    f.sprite(['bb', '.bb', '..b'], 18, 5)
    return f
  }
  add('ninja', '*NINJA*', 'Ниндзя', '\\*NINJA\\*', [
    [ninja(-1), 900],
    [ninja(1), 900]
  ])
}

{
  const pirate = (blink) => {
    const f = new Kol({ h: 22, cy: 11.5 })
    f.sprite(['....RRRRRRRRRR....', '..RRRRRRRRRRRRRR..', '.RRRWRRRRRRRWRRRR.', 'RRRRRRRRRRRRRRRRRRR'], 1, 1)
    f.sprite(['.RR', 'RR.', 'R..'], 18, 4)
    f.at(['BBBBB', 'BBBBB', '.BBB.'], -4, -5)
    f.at(['B', 'B'], -6, -6)
    f.at(['D'], 1, -6)
    f.at(EYE[blink ? 'shut' : 'in'].rows.map((r) => [...r].reverse().join('')), 0, blink ? -3 : -6)
    f.mouth('smirk')
    return f
  }
  add('pirate', '*PIRATE*', 'Йо-хо-хо', '\\*PIRATE\\*', [
    [pirate(false), 1800],
    [pirate(true), 150]
  ])
}

{
  const girl = (up) => {
    const f = new Kol({ h: 23, cy: 12.5, w: 25, cx: 12.5 })
    const bow = ['P...P', 'PP.PP', 'PPpPP', 'PP.PP', 'P...P']
    f.sprite(bow, 1, up ? 1 : 2)
    f.sprite(bow, 19, up ? 1 : 2)
    f.eyes('in')
    f.at(['D', '.'], -5, -7)
    f.at(['D'], 5, -7)
    f.at(['.HHH.', 'HhHHH', '.HHH.'], -2, 3)
    f.cheeks(0)
    return f
  }
  add('girl', '*GIRL*', 'Бантики', '\\*GIRL\\*', [
    [girl(false), 500],
    [girl(true), 500]
  ])
}

{
  const sick = (k) => {
    const f = new Kol({ w: 25, tone: 'green' })
    f.eyes('sleepy')
    f.at(['.DDD.', 'D...D'], -2, 4)
    f.sprite(['......S', '.....SR', '....SRS', '...SRS.', '..SSS..'], 15 + k, 11 - k)
    return f
  }
  add('sick', '*SICK*', 'Болею', '\\*SICK\\*', [
    [sick(0), 700],
    [sick(1), 700]
  ])
}

{
  const deer = (k) => {
    const f = new Kol({ w: 25, h: 25, cx: 12.5, cy: 14.5 })
    const antler = ['N.N.N', 'NN.N.', '.NNN.', '..N..', '..N..']
    f.sprite(antler, 2 + k, 0)
    f.sprite(flip(antler), 18 - k, 0)
    f.eyes('in')
    f.at(['.RR.', 'RRWR', 'RRRR', '.RR.'], -1, 0)
    f.mouth('smile', 0, 3)
    return f
  }
  add('deer', '*DEER*', 'Новогодний олень', '\\*DEER\\*', [
    [deer(0), 500],
    [deer(1), 500]
  ])
}

// --- действия

{
  const yahoo = (up) => {
    const f = new Kol({ w: 29, h: 24, cx: 14.5, cy: 13.5 - (up ? 1 : 0) })
    f.eyes('happy')
    f.mouth('laugh')
    palm(f, 3.5, up ? 3 : 6)
    palm(f, 25.5, up ? 3 : 6)
    return f
  }
  add('yahoo', '*YAHOO*', 'Ура!', '\\*YAHOO\\*', [
    [yahoo(false), 180],
    [yahoo(true), 180]
  ])
}

function paste(dst, src, ox = 0, oy = 0) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (src.px[y][x] !== null) dst.put(x + ox, y + oy, src.px[y][x])
}

function brickWall(f, x0, shake = 0) {
  for (let y = 0; y < f.h; y++) {
    const row = WALL[y % 4]
    for (let i = 0; i < f.w - x0; i++) {
      const ch = row[(i + (Math.floor(y / 2) % 2 ? 2 : 0)) % row.length]
      f.put(x0 + i + shake, y, ch === 'n' ? 's' : ch)
    }
  }
  for (let y = 0; y < f.h; y++) f.put(x0 + shake, y, 'K')
}

{
  const wall = (k) => {
    const hit = k === 2
    const f = new Kol({ w: 31, cx: [7.5, 9.5, 11.5, 9.5][k] })
    if (hit) f.eyes('gt')
    else f.eyes('in', 'out')
    f.mouth(hit ? 'grit' : 'flat')
    brickWall(f, 21, hit ? 1 : 0)
    if (hit) {
      f.sprite(['L.L', '.L.', 'L.L'], 2, 1)
      f.sprite(['.L.', 'LWL', '.L.'], 4, 15)
    }
    return f
  }
  add('wall', '*WALL*', 'Бьюсь головой о стену', '\\*WALL\\*', [
    [wall(0), 220],
    [wall(1), 120],
    [wall(2), 200],
    [wall(3), 120]
  ])
}

function rotate(f, quarter) {
  const g = new Frame(f.w, f.h)
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const c = f.px[y][x]
      if (c === null) continue
      let nx = x
      let ny = y
      for (let i = 0; i < ((quarter % 4) + 4) % 4; i++) [nx, ny] = [f.w - 1 - ny, nx]
      g.put(nx, ny, c)
    }
  }
  return g
}

{
  const ball = new Kol()
  ball.eyes('gt')
  ball.mouth('laugh')
  const turns = [0, 1, 2, 3, 2, 1]
  add('rofl', '*ROFL*', 'Катаюсь со смеху', '\\*ROFL\\*', turns.map((q, i) => {
    const f = new Frame(33, 21)
    paste(f, rotate(ball, q), [0, 4, 8, 12, 8, 4][i], 0)
    return [f, 150]
  }))
}

{
  const clap = (k) => {
    const f = new Kol({ w: 25, h: 24, cx: 12.5 })
    f.eyes('happy')
    f.mouth('laugh')
    if (k) {
      palm(f, 10.5, 19)
      palm(f, 14.5, 19)
      f.sprite(['L.....L', '.L...L.'], 9, 15)
    } else {
      palm(f, 3.5, 17)
      palm(f, 21.5, 17)
    }
    return f
  }
  add('clap', '*CLAP*', 'Хлопаю', '\\*CLAP\\*', [
    [clap(0), 160],
    [clap(1), 160]
  ])
}

{
  const dance = (k) => {
    const left = k % 2 === 0
    const f = new Kol({ w: 29, h: 23, cx: left ? 12.5 : 16.5, cy: 10.5 })
    f.eyes('happy')
    f.mouth('smile')
    if (left) {
      palm(f, 3.5, 4)
      fist(f, 23.5, 14)
    } else {
      fist(f, 5.5, 14)
      palm(f, 25.5, 4)
    }
    f.sprite(NOTE, left ? 24 : 1, 0)
    return f
  }
  add('dance', '*DANCE*', 'Танцую', '\\*DANCE\\*', range(4).map((k) => [dance(k), 260]))
}

{
  const facepalm = (k) => {
    const f = new Kol({ h: 22 })
    f.eyes('shut')
    f.mouth('flat')
    const y = k ? 6 : 9
    disc(f, 9.5, y + 2, 4.2)
    f.sprite(['.K.K.K.K.', 'K3K3K4K5K', 'K3K4K4K5K'], 5, y - 3)
    f.put(7, y, 'K')
    f.put(9, y, 'K')
    f.put(11, y, 'K')
    return f
  }
  add('facepalm', '*FACEPALM*', 'Рукалицо', '\\*FACEPALM\\*', [
    [facepalm(0), 600],
    [facepalm(1), 1400]
  ])
}

{
  const scratch = (k) => {
    const f = new Kol({ w: 24, h: 22, cy: 11.5 })
    f.eyes('up', 'upout')
    f.mouth('slant')
    palm(f, 19.5, k ? 3 : 4)
    f.sprite(k ? ['.D', 'D.'] : ['D.', '.D'], 22, 0)
    f.sprite(['DD.', '..D', '.D.', '...', '.D.'], 1, 1)
    return f
  }
  add('scratch', '*SCRATCH*', 'Чешу затылок', '\\*SCRATCH\\*', [
    [scratch(0), 180],
    [scratch(1), 180]
  ])
}

{
  const drink = (k) => {
    const f = new Kol({ w: 29, cx: 10.5 })
    f.eyes(k ? 'happy' : 'in')
    f.mouth(k ? 'laugh2' : 'smile')
    f.sprite(MUG, 18, k ? 4 : 9)
    fist(f, 18.5, k ? 10 : 15)
    if (k) f.sprite(['a.a', '.a.'], 22, 0)
    return f
  }
  add('drink', '*DRINK*', 'За встречу', '\\*DRINK\\*', [
    [drink(0), 900],
    [drink(1), 700]
  ])
}

{
  const rose = (k) => {
    const f = new Kol({ w: 25, cx: 10.5 })
    f.eyes('shut')
    f.mouth('small')
    f.cheeks(0)
    f.sprite(ROSE, 19, 5 + k)
    fist(f, 19.5, 15 + k)
    return f
  }
  add('rose', '@}->--', 'Дарю розу', '@\\}->--|@\\}-;-+|\\*ROSE\\*', [
    [rose(0), 600],
    [rose(1), 600]
  ])
}

{
  const thumbs = (k) => {
    const f = new Kol({ w: 27, cx: 10.5 })
    f.eyes('in', 'happy')
    f.mouth('smirk')
    f.sprite(THUMB, 19, 8 - k)
    if (k) f.sprite(SPARK, 22, 0)
    return f
  }
  add('thumbs', '*THUMBS UP*', 'Класс', '\\*THUMBS UP\\*', [
    [thumbs(0), 700],
    [thumbs(1), 500]
  ])
}

{
  const hi = (k) => {
    const f = new Kol({ w: 26, cx: 10.5 })
    f.eyes('in')
    f.mouth('smile')
    palm(f, 21.5 + (k % 2 ? 1 : -1), 6)
    f.sprite(k % 2 ? ['.D', 'D.', '.D'] : ['D.', '.D', 'D.'], 24, 1)
    return f
  }
  add('hi', '*HI*', 'Привет', '\\*HI\\*', range(4).map((k) => [hi(k), 170]))
}

{
  const nod = (dy) => {
    const f = new Kol({ h: 23, cy: 10.5 + dy })
    f.eyes('happy', 'happy', 0, dy ? 1 : 0)
    f.mouth('smile', 0, dy ? 0 : 0)
    return f
  }
  add('yes', '*YES*', 'Да', '\\*YES\\*', [
    [nod(0), 180],
    [nod(2), 180]
  ])
}

{
  const shake = (dx) => {
    const f = new Kol({ w: 23, cx: 11.5 + dx })
    f.eyes('shut', 'shut', dx > 0 ? 1 : dx < 0 ? -1 : 0)
    f.mouth('flat', dx > 0 ? 1 : dx < 0 ? -1 : 0)
    return f
  }
  add('no', '*NO*', 'Нет', '\\*NO\\*', [
    [shake(-2), 150],
    [shake(0), 100],
    [shake(2), 150],
    [shake(0), 100]
  ])
}

{
  const sos = (k) => {
    const f = new Kol({ w: 28, h: 26, cx: 17.5, cy: 15.5 })
    f.eyes('big')
    f.mouth('o')
    for (let y = 9; y < 26; y++) f.put(4, y, 'N')
    const w = plate(f, k ? 'SOS!!' : 'SOS', 0, k ? 0 : 1, { ink: 'R', frame: 'N' })
    void w
    fist(f, 4.5, 16)
    return f
  }
  add('sos', '*SOS*', 'Спасите', '\\*SOS\\*', [
    [sos(0), 300],
    [sos(1), 300]
  ])
}

{
  const banned = (k) => {
    const f = new Kol({ w: 29, h: 25, cx: 14.5, cy: 10.5 })
    f.eyes('angry')
    f.mouth('flat', 0, -1)
    plate(f, 'BANNED', 0, 16, { ink: k ? 'W' : 'R', paper: k ? 'R' : 'W', frame: 'R', pad: 1 })
    return f
  }
  add('banned', '*BANNED*', 'Бан', '\\*BANNED\\*', [
    [banned(0), 700],
    [banned(1), 500]
  ])
}

{
  const tormoz = (k) => {
    const f = new Kol({ w: 29, h: 25, cx: 14.5, cy: 10.5 })
    f.eyes(k ? 'sleepy' : 'half', k ? 'sleepy' : 'half')
    f.mouth('o', 0, 0)
    f.sprite(['.s.....s.', 's.......s'], 10, 15)
    plate(f, 'ТОРМОЗ', 0, 16, { ink: 'B', paper: 'S', frame: 'b', pad: 1 })
    return f
  }
  add('tormoz', '*ТОРМОЗ*', 'Торможу', '\\*ТОРМОЗ\\*', [
    [tormoz(0), 1500],
    [tormoz(1), 1500]
  ])
}

{
  const hammer = (k) => {
    const f = new Kol({ w: 30, h: 22, cx: 10.5, cy: 11.5 })
    f.eyes('angry')
    f.mouth('grit')
    if (k === 0) {
      f.sprite(['bbbbbbb', 'bSSSSSb', 'bSsssSb', 'bbbbbbb'], 21, 0)
      for (let y = 4; y < 14; y++) {
        f.put(24, y, 'N')
        f.put(25, y, 'n')
      }
      fist(f, 24.5, 14)
    } else {
      f.sprite(['bbbb', 'bSSb', 'bSsb', 'bSsb', 'bSsb', 'bSsb', 'bbbb'], 26, 10)
      for (let x = 17; x < 26; x++) {
        f.put(x, 13, 'N')
        f.put(x, 14, 'n')
      }
      fist(f, 17.5, 14)
      f.sprite(['L..L..L', '.......', 'L.....L'], 23, 4)
    }
    return f
  }
  add('hammer', '*HAMMER*', 'Бац!', '\\*HAMMER\\*', [
    [hammer(0), 500],
    [hammer(1), 300]
  ])
}

{
  const mail = (k) => {
    const f = new Kol({ w: 30, h: 22, cx: 10.5, cy: 11.5 })
    f.eyes('in', 'happy')
    f.mouth('smile')
    const y = k ? 3 : 9
    f.sprite(['EEEEEEEEE', 'EsEEEEEsE', 'EEsEEEsEE', 'EEEsEsEEE', 'EEEEsEEEE', 'EEEEEEEEE'].map((r) => 's' + r + 's'), 19, y)
    for (let x = 19; x < 30; x++) {
      f.put(x, y - 1, 's')
      f.put(x, y + 6, 's')
    }
    f.sprite(['HH.HH', '.HHH.', '..H..'], 22, y + 1)
    fist(f, 19.5, y + 6)
    return f
  }
  add('mail', '*MAIL*', 'Письмо', '\\*MAIL\\*', [
    [mail(0), 700],
    [mail(1), 700]
  ])
}

{
  const coffee = (k) => {
    const f = new Kol({ w: 28, h: 22, cx: 10.5, cy: 11.5 })
    f.eyes(k === 2 ? 'shut' : 'in')
    f.mouth(k === 2 ? 'small' : 'smile')
    f.sprite(['sssssss...', 'sNNNNNs...', 'sWWWWWsss.', 'sWWWWWs.s.', 'sWWWWWsss.', '.sWWWs....', '..sss.....'], 18, 12)
    fist(f, 18.5, 17)
    const steam = k % 2 ? ['.s', 's.', '.s'] : ['s.', '.s', 's.']
    f.sprite(steam, 20, 9)
    f.sprite(steam, 23, 8)
    return f
  }
  add('coffee', '*COFFEE*', 'Кофе', '\\*COFFEE\\*', range(3).map((k) => [coffee(k), 600]))
}

{
  const hungry = (k) => {
    const f = new Kol({ w: 31, h: 23, cx: 15.5, cy: 10.5 })
    f.eyes('up')
    f.mouth('open')
    const dy = k ? -1 : 0
    // вилка
    f.sprite(['S.S.S', 'S.S.S', 'SSSSS', '..S..', '..S..', '..S..', '..S..', '..S..'], 0, 8 + dy)
    fist(f, 2.5, 18 + dy)
    // нож
    f.sprite(['.S', 'SS', 'SS', 'SS', 'SS', '.N', '.N', '.N'], 27, 8 - dy)
    fist(f, 28.5, 18 - dy)
    return f
  }
  add('hungry', '*HUNGRY*', 'Хочу есть', '\\*HUNGRY\\*', [
    [hungry(0), 250],
    [hungry(1), 250]
  ])
}

{
  const cake = (k) => {
    const f = new Kol({ w: 31, h: 23, cx: 10.5, cy: 11.5 })
    f.eyes('happy')
    f.mouth('laugh')
    f.sprite(k ? ['.A.', 'AOA', '.A.'] : ['.O.', 'OAO', '.A.'], 24, 3)
    f.sprite(['P', 'P', 'p'], 25, 6)
    f.sprite(['.EEEEEEEEE.', 'EEpEEEEEpEE', 'NENNENNNENN', 'NNNNNNNNNNN', 'nnHnnnnnHnn', 'NNNNNNNNNNN', 'NNNNNNNNNNN'], 20, 9)
    f.sprite(['sssssssssssss'], 19, 16)
    fist(f, 19.5, 16)
    return f
  }
  add('cake', '*CAKE*', 'С днём рождения', '\\*CAKE\\*', [
    [cake(0), 200],
    [cake(1), 200]
  ])
}

{
  const daisy = (k) => {
    const f = new Kol({ w: 28, h: 22, cx: 10.5, cy: 11.5 })
    f.eyes('upout', 'up')
    f.mouth('small')
    const petals = ['.s.s.s.', 'sWsWsWs', '.WWAWW.', 'sWAAAWs', '.WWAWW.', 'sWsWsWs', '.s.s.s.']
    const lost = k ? petals.map((r, i) => (i === 0 ? '.......' : i === 1 ? '.WsWsWs' : r)) : petals
    f.sprite(lost, 19, 1)
    for (let y = 8; y < 16; y++) f.put(22, y, 'G')
    f.sprite(['GG', '.G'], 23, 11)
    fist(f, 22.5, 16)
    if (k) f.sprite(['sW', '..', '.sW'], 25, 9)
    return f
  }
  add('daisy', '*DAISY*', 'Гадаю на ромашке', '\\*DAISY\\*', [
    [daisy(0), 700],
    [daisy(1), 700]
  ])
}

{
  const please = (k) => {
    const f = new Kol({ h: 24 })
    // Большие блестящие глаза, внизу блестит слеза
    f.at(['.DDD...DDD.', 'DWWWD.DWWWD', 'DDDDD.DDDDD', 'DWDDD.DWDDD', 'DDDDD.DDDDD', k ? 'DDDCD.DDDCD' : 'DDDDD.DDDDD', '.DCC...DCC.'], -5, -7)
    f.at(['.DDD.', 'D...D'], -2, 3)
    fist(f, 8.5, 20)
    fist(f, 12.5, 20)
    return f
  }
  add('please', '*PLEASE*', 'Ну пожалуйста', '\\*PLEASE\\*', [
    [please(0), 300],
    [please(1), 300]
  ])
}

{
  const think = (k) => {
    const f = new Kol({ w: 26, h: 23, cx: 10.5, cy: 10.5 })
    f.eyes('upout', 'up')
    f.mouth('slant')
    fist(f, 14.5, 18)
    f.sprite(['DDD', '..D', '.D.', '...', '.D.'].slice(0, 5), 21, k ? 0 : 1)
    f.sprite(['.S.', 'S.S', '.S.'], 18, k ? 5 : 6)
    return f
  }
  add('think', '*THINK*', 'Думаю', '\\*THINK\\*', [
    [think(0), 700],
    [think(1), 700]
  ])
}

{
  const scream = (dx) => {
    const f = new Kol({ w: 27, h: 22, cx: 13.5 + dx, cy: 11.5 })
    f.eyes('big')
    f.mouth('scream', 0, 0)
    palm(f, 3.5 + dx, 12)
    palm(f, 23.5 + dx, 12)
    return f
  }
  add('scream', '*SCREAM*', 'Кричу', '\\*SCREAM\\*', [
    [scream(-1), 90],
    [scream(1), 90]
  ])
}

{
  const music = (k) => {
    const f = new Kol({ w: 27, h: 22, cx: 13.5, cy: 11.5 + (k % 2 ? 1 : 0) })
    f.eyes('shut')
    f.mouth('smile')
    const y = k % 2 ? 1 : 0
    for (let x = 6; x < 22; x++) f.put(x, 2 + y - (x > 8 && x < 19 ? 1 : 0), 'B')
    f.sprite(['BB', 'BBB', 'BBB', 'BBB', 'BB'], 3, 8 + y)
    f.sprite(['.BB', 'BBB', 'BBB', 'BBB', '.BB'], 21, 8 + y)
    f.sprite(NOTE, k < 2 ? 22 : 0, 0)
    return f
  }
  add('music', '*MUSIC*', 'Слушаю музыку', '\\*MUSIC\\*', range(4).map((k) => [music(k), 250]))
}

{
  const idea = (on) => {
    const f = new Kol({ h: 30, cy: 19.5 })
    f.eyes('up')
    f.mouth(on ? 'laugh2' : 'small')
    f.sprite(on ? BULB_ON : BULB_OFF, 7, 0)
    if (on) {
      f.sprite(['L'], 4, 3)
      f.sprite(['L'], 16, 3)
      f.sprite(['L'], 5, 0)
      f.sprite(['L'], 15, 0)
    }
    return f
  }
  add('idea', '*IDEA*', 'Есть идея', '\\*IDEA\\*', [
    [idea(false), 600],
    [idea(true), 1200]
  ])
}

{
  const party = (k) => {
    const f = new Kol({ w: 25, h: 26, cx: 12.5, cy: 15.5 })
    f.eyes('happy')
    f.mouth('laugh')
    f.sprite(['...A...', '...V...', '..VZV..', '..ZVZ..', '.VZVZV.', '.ZVZVZ.', 'VZVZVZV'], 9, 0)
    const bits = [
      [1, 2, 'H'],
      [21, 4, 'G'],
      [3, 9, 'Z'],
      [22, 11, 'A'],
      [0, 15, 'P']
    ]
    for (const [x, y, c] of bits) f.put(x, (y + k * 3) % 18, c)
    return f
  }
  add('party', '*PARTY*', 'Праздник', '\\*PARTY\\*', range(3).map((k) => [party(k), 250]))
}

{
  const heart = (big) => {
    const f = new Frame(17, 15)
    const rows = big
      ? ['..KKK...KKK..', '.KHHHK.KHHHK.', 'KHhhHHKHHHHHK', 'KHhHHHHHHHHHK', 'KHHHHHHHHHHHK', '.KHHHHHHHHHK.', '..KHHHHHHHK..', '...KHHHHHK...', '....KHHHK....', '.....KHK.....', '......K......']
      : ['...KK...KK...', '..KHHK.KHHK..', '.KHhHHKHHHHK.', '.KHHHHHHHHHK.', '..KHHHHHHHK..', '...KHHHHHK...', '....KHHHK....', '.....KHK.....', '......K......']
    f.sprite(
      rows.map((r) => r.replace(/K/g, 'M')),
      2,
      big ? 2 : 3
    )
    return f
  }
  add('heart', '<3', 'Сердце', '<3|\\*HEART\\*', [
    [heart(false), 500],
    [heart(true), 300]
  ])
}

{
  const rip = () => {
    const f = new Frame(19, 21)
    f.sprite(
      [
        '....sssssss....',
        '..ssSSSSSSSss..',
        '.sSSSSSSSSSSSs.',
        '.sSSSSSSSSSSSs.',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs',
        'sSSSSSSSSSSSSSs'
      ],
      2,
      2
    )
    text(f, 'RIP', 4, 6, 'b')
    f.sprite(['.G..G...G..G..G..', 'GgGGgGGgGGgGGgGGg', 'NNNNNNNNNNNNNNNNN', 'nnnnnnnnnnnnnnnnn'], 1, 17)
    return f
  }
  add('rip', '*RIP*', 'Покойся с миром', '\\*RIP\\*', [[rip(), 1000]])
}

// ------------------------------------------------------------------ запись

const js = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"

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

// Лист: карточки — код, подпись, смайлик в настоящую величину и вдвое, все кадры втрое крупнее
function writeSheet(file) {
  const src = (id) => path.relative(path.dirname(file), path.join(OUT, id + '.svg')).replace(/\\/g, '/')
  const frame = (fr, w, h) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 3}" height="${h * 3}" shape-rendering="crispEdges" style="background:#fff;margin:1px">${paths(fr)}</svg>`
  const cards = SMILEYS.map(
    ({ id, code, title, frames, w, h }) =>
      `<div style="background:#fff;border-radius:8px;padding:6px 8px;margin:4px;display:inline-block;vertical-align:top">` +
      `<div><b>${code}</b> ${title}</div>` +
      `<div style="margin:4px 0"><img src="${src(id)}" width="${w}" height="${h}" style="vertical-align:middle"> ` +
      `<img src="${src(id)}" width="${w * 2}" height="${h * 2}" style="vertical-align:middle;image-rendering:pixelated"></div>` +
      `<div>${frames.map(([fr]) => frame(fr, w, h)).join('')}</div></div>`
  )
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="font:12px sans-serif;background:#e9edf1;margin:8px">${cards.join('')}</body>`)
  console.log('лист: ' + file)
}

writeAll()
const sheet = process.argv.indexOf('--sheet')
if (sheet >= 0) writeSheet(process.argv[sheet + 1])
