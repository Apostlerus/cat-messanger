// Рисует пиксельные «аськины» смайлики Kot — колобков: npm run smileys
//
// Каждый смайлик — несколько кадров, кадр — сетка точек. Готовые SVG лежат в renderer/src/shared/emoji/icq и в git:
// кадры — группы <g>, анимация — <animate> видимости по кругу, без скриптов, поэтому смайлик двигается и в <img>,
// и фоном в стиле. shape-rendering: crispEdges — точки не размываются. Таблицу кодов, подписей и размеров команда
// переписывает в renderer/src/shared/emoji/icq.ts (между строками «<smileys>» и «</smileys>»): поправить смайлик
// или добавить новый можно здесь, в одном месте.
//
// Телефон SVG с анимацией не рисует. Для него команда пишет те же точки и те же времена кадров текстом:
// mobile/modules/kot-core/emoji/icq.txt, рисует их EmojiArt.kt.
//
// У колобков общая сетка 19×19. Силуэт, свет на макушке и тени заданы по рядам пикселей,
// глаза и рот меняются независимо. Предметы и движения дорисованы для каждого смайлика.
//
//   node scripts/smileys.js --sheet <файл.html>   ещё и лист со всеми кадрами крупно
const fs = require('fs')
const path = require('path')

const OUT = path.join(__dirname, '..', 'renderer', 'src', 'shared', 'emoji', 'icq')
const TABLE = path.join(__dirname, '..', 'renderer', 'src', 'shared', 'emoji', 'icq.ts')
const PHONE = path.join(__dirname, '..', 'mobile', 'modules', 'kot-core', 'emoji', 'icq.txt')

// Буквы в спрайтах — ключи палитры, точка оставляет прежний цвет.
const PAL = {
  K: '#6b360e', // тёплый контур
  k: '#9c530c',
  1: '#ffffcb',
  2: '#fff781',
  3: '#ffea36',
  4: '#ffda12',
  5: '#ffc007',
  6: '#f99d03',
  7: '#e47b09',
  D: '#321806', // глаза и рот
  i: '#190e0a', // зрачок
  W: '#ffffff',
  w: '#dee4ea', // стекло
  M: '#831634', // рот внутри
  T: '#ff6379', // язык
  R: '#e3221b', // красное
  r: '#ff9050', // румянец
  H: '#f62554', // сердце
  h: '#ff9fb4',
  B: '#221832', // чёрное
  b: '#534a6b',
  S: '#d4d8de', // серое
  s: '#787693',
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
  m: '#a83262', // контур сквозь розовое стекло
  F: '#8f1573', // оправа розовых очков
  f: '#d94fb8',
  x: '#ffb3d9', // розовое стекло, за которым пусто
  X: '#8e2f9b', // косички
  y: '#dc7fe0',
  Y: '#fbc9fb',
  U: '#7a2bc4', // бантики на них
  u: '#b06cf0',
  // Та же голова в других тонах: красная, зелёная, румянец у края щеки и в середине, сквозь розовое стекло
  r1: '#ffe9b1', r2: '#ffa268', r3: '#ff6340', r4: '#fa422d', r5: '#ec292b', r6: '#cf203a', r7: '#a51b38',
  g1: '#ffffcd', g2: '#e5fc74', g3: '#c1eb46', g4: '#a4dc35', g5: '#7abd3e', g6: '#52a248', g7: '#31723a',
  e1: '#fff3c4', e2: '#ffd98a', e3: '#ffbd62', e4: '#ffa351', e5: '#ff8a49', e6: '#ee6c3f', e7: '#cb5033',
  o1: '#ffe6d6', o2: '#ffb9a0', o3: '#ff9584', o4: '#ff7b74', o5: '#f86466', o6: '#df4a57', o7: '#b5324a',
  p1: '#ffe0ee', p2: '#ffb3d3', p3: '#ff8fbe', p4: '#f873ab', p5: '#e95a98', p6: '#cf4182', p7: '#9c2a66'
}
// Тон: приставка к цветам заливки, контур, контур на свету
const TONES = { yellow: ['', 'K', 'k'], red: ['r', 'K', 'K'], green: ['g', 'K', 'K'] }

class Frame {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.px = Array.from({ length: h }, () => Array(w).fill(null))
  }

  put(x, y, c) {
    x = Math.round(x)
    y = Math.round(y)
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) throw new Error(`Точка (${x}, ${y}) за краем кадра ${this.w}×${this.h}`)
    if (c !== null && !PAL[c]) throw new Error(`Нет цвета «${c}» в палитре`)
    this.px[y][x] = c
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

const flip = (rows) => rows.map((row) => [...row].reverse().join(''))

// Полуширина ряда от макушки до экватора. В местах, где ширина растёт сразу
// на две точки, продолжаем контур предыдущего ряда до следующей ступеньки.
const HEAD = [3, 5, 6, 7, 8, 8, 9, 9, 9, 9]
// Свет несимметричный, на лбу — блик, под подбородком — узкая полоса отражённого света.
const GLINT = ['....2222', '..211122', '.21122..', '.122....', '22......']
function drawHead(f, tone) {
  const [prefix, dark, lit] = TONES[tone]
  for (let y = -9; y <= 9; y++) {
    const row = 9 - Math.abs(y)
    const half = HEAD[row]
    for (let x = -half; x <= half; x++) {
      const edge = row === 0 || Math.abs(x) >= Math.min(half, HEAD[row - 1] + 1)
      const d = Math.hypot(x + 1.3, y + 2.4)
      const fill = d > 10.6 ? 7 : d > 9.5 ? 6 : d > 8.1 ? 5 : d > 6.5 ? 4 : d > 4 ? 3 : 2
      f.put(f.ax + x, f.ay + y, edge ? (x + 2 * y < -6 ? lit : dark) : prefix + fill)
    }
  }
  const light = GLINT.map((row) => [...row].map((c) => (c === '.' ? c : prefix + c)))
  f.at(light, -7, -8)
  f.at([[prefix + 6, prefix + 6, prefix + 6]], -2, 8)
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

// Слои лежат друг на друге, у каждого свой круг кадров: лицо краснеет медленно, а рука на нём крутится быстро
const svg = (layers, w, h) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges">` + layers.map((frames) => layer(frames, w, h)).join('') + '</svg>\n'

// frames: [[Frame, мс]]. Один кадр — без анимации. Иначе точки, одинаковые во всех кадрах, рисуются один раз
// подложкой, а каждый кадр — группа только со своими точками, видна в своё время, по кругу. Так голова,
// которая не двигается, не повторяется в каждом кадре, и файл втрое меньше
function layer(frames, w, h) {
  if (frames.length === 1) return paths(frames[0][0])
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
  return paths(base) + out.join('')
}

// ------------------------------------------------------------------ части колобка

// Глаза почти соприкасаются. Положение зрачков меняется, а белки остаются
// на месте. Для правого глаза отражаем спрайт вместе со зрачком.
function eye(x, y, heavy = false) {
  const rows = [...(heavy ? ['..DDD.', '.DDDDK'] : ['..KKK.', '.KWWWK']), 'KWWWWK', 'KWWWWK', 'KWWWWK', '.KwwwK', '..kkk.'].map((row) => [...row])
  for (const dy of [0, 1]) for (const dx of [0, 1]) rows[y + dy][x + dx] = 'i'
  return { y: -6, rows: rows.map((row) => row.join('')) }
}

const EYE = {
  in: eye(3, 4),
  out: eye(1, 3),
  mid: eye(2, 3),
  lidin: eye(3, 2, true),
  lidout: eye(1, 2, true),
  up: eye(3, 1),
  upout: eye(1, 2),
  side: eye(1, 3),
  near: eye(3, 3),
  big: { y: -7, rows: ['.KKKK.', 'KWWWWK', 'KWWWWK', 'KWiiWK', 'KWiiWK', 'KWWWWK', 'KwwwwK', '.kkkk.'] },
  dot: { y: -5, rows: ['.KKK..', 'KWWWK.', 'KWiWK.', 'KWWWK.', '.kkk..'] },
  half: { y: -4, rows: ['DDDDDD', 'KWWWWK', 'KWWiiK', 'KwwiiK', '.kkkk.'] },
  sleepy: { y: -2, rows: ['DDDDDD', 'KwwiiK', '.kkkk.'] },
  happy: { y: -4, rows: ['..DD..', '.D..D.', 'D....D'] },
  shut: { y: -3, rows: ['D....D', '.DDDD.'] },
  wink: { y: -5, rows: ['D.....', '.DD...', '...DDD', '.DD...', 'D.....'] },
  line: { y: -2, rows: ['.DDDD.'] },
  gt: { y: -6, rows: ['DD....', '..DD..', '....DD', '..DD..', 'DD....'] },
  x: { y: -5, rows: ['DD..DD', '.DDDD.', '..DD..', '.DDDD.', 'DD..DD'] },
  angry: { y: -6, rows: ['DD....', '.DDD..', '.KWWDD', 'KWWiiK', 'KwwiiK', '.kkkk.'] },
  raised: { y: -6, rows: ['.KKKK.', 'KWWWWK', 'KWiiWK', 'KWiiWK', 'KWWWWK', 'KwwwwK', '.kkkk.'] },
  squint: { y: -3, rows: ['DD....', '..DDDD', 'KwwiiK', '.kkkk.'] }
}

// Рты по середине лица; y — сдвиг верхнего края вниз от середины
const MOUTH = {
  smile: { y: 2, rows: ['.........DD', 'D........D.', '.D.....DD..', '..DDDDD....'] },
  small: { y: 3, rows: ['D.....D', '.DDDDD.'] },
  grin: { y: 2, rows: ['DDDDDDDDDDDDD', 'DWWWWwWWWWWWD', '.DwWwWwWwWwD.', '..DDDDDDDDD..'] },
  laugh: { y: 0, rows: ['D...........D', 'DDDDDDDDDDDDD', '.DMMMMMMMMMD.', '.DMMMMMMMMMD.', '..DMMTTTTMD..', '...DTTTTTD...', '....DDDDD....'] },
  laugh2: { y: 1, rows: ['D.........D', '.DDDDDDDDD.', '.DMMMMMMMD.', '..DMTTTMD..', '...DDDDD...'] },
  crooked: { y: 2, rows: ['......DD.', '.....D...', 'DDDDD....'] },
  pout: { y: 3, rows: ['.DDDDD.', 'D.....D', '...kkk.'] },
  unsure: { y: 4, rows: ['...DD', 'DDD..'] },
  blank: { y: 4, rows: ['DDDD.'] },
  buck: { y: 2, rows: ['D.......D', '.DDDDDDD.', '..DWDWD..', '..DWDWD..', '...DDD...'] },
  open: { y: 3, rows: ['.DDDDD.', 'DMMMMMD', 'DMhTTMD', '.DDDDD.'] },
  sad: { y: 4, rows: ['..DDD..', '.DD.DD.', 'D.....D'] },
  cry: { y: 2, rows: ['...DDD...', '..DMMMD..', '.DMMMMMD.', 'DMhTTTTMD', 'DDDDDDDDD'] },
  flat: { y: 4, rows: ['DDDDDDD'] },
  o: { y: 3, rows: ['.DDD.', 'DMMMD', 'DMTMD', '.DDD.'] },
  O: { y: 2, rows: ['..DDD..', '.DMMMD.', 'DMMMMMD', 'DMMMMMD', '.DTTTD.', '..DDD..'] },
  tiny: { y: 4, rows: ['.D.', 'DMD', '.D.'] },
  tongue: { y: 2, rows: ['D.......D', 'DDDDDDDDD', '.DhTDTTD.', '.DTTHTTD.', '..DTTTD..', '...DDD...'] },
  tongue2: { y: 2, rows: ['D.......D', 'DDDDDDDDD', '..DhTDTTD', '..DTTHTTD', '...DTTTD.', '....DDD..'] },
  smirk: { y: 2, rows: ['......DDD', '.......D.', 'D.....D..', '.DDDDD...'] },
  slant: { y: 3, rows: ['.....DD', '..DDD..', 'DD.....'] },
  wavy: { y: 3, rows: ['.DD...DD.', 'D..D.D..D', '....D....'] },
  grit: { y: 3, rows: ['.DDDDDDD.', 'DWWwWwWWD', 'DDDDDDDDD'] },
  cat: { y: 3, rows: ['D...D...D', '.DDD.DDD.'] },
  evil: { y: 2, rows: ['D.......D', 'DDDDDDDDD', '.DWMMMWD.', '..DTTTD..', '...DDD...'] },
  scream: { y: 2, rows: ['..DDDDD..', '.DMMMMMD.', 'DMMMMMMMD', 'DMMTTTMMD', '.DTTTTTD.', '..DDDDD..'] }
}

// Колобок: кадр w×h, голова с центром (cx, cy); ax, ay — середина лица в точках
class Kol extends Frame {
  constructor({ w = 21, h = 21, cx = 10.5, cy = 10.5, tone = 'yellow' } = {}) {
    super(w, h)
    this.ax = Math.floor(cx)
    this.ay = Math.floor(cy)
    drawHead(this, tone)
  }

  at(rows, dx, dy) {
    this.sprite(rows, this.ax + dx, this.ay + dy)
  }

  eyes(left = 'in', right = left, dx = 0, dy = 0) {
    const l = EYE[left]
    const r = EYE[right]
    if (right === 'raised') this.at(['.DDD.', 'D...D'], 1, -8)
    // Чуть выше одно веко у ухмылки. Слишком ровная пара делает лицо неподвижным.
    const raised = right === 'wink' || right === 'side' || right === 'happy' ? -1 : 0
    this.at(l.rows, -5 + dx, l.y + dy)
    this.at(flip(r.rows), dx, r.y + dy + raised)
  }

  mouth(kind, dx = 0, dy = 0) {
    const m = MOUTH[kind]
    this.at(m.rows, -Math.floor(m.rows[0].length / 2) + dx, m.y + dy)
  }

  cheeks(dy = 0, c = 'r') {
    const blush = [c + c + c, '.' + c + '.']
    this.at(blush, -8, 1 + dy)
    this.at(flip(blush), 6, 1 + dy)
  }
}

// Ладонь и кулачок имеют собственный контур на фоне лица.
function fist(f, x, y) {
  f.sprite(['.KKK.', 'K123K', 'K334K', 'K456K', '.KKK.'], Math.floor(x) - 2, Math.floor(y) - 2)
}

function palm(f, x, y) {
  const rows = ['...K...', '.KK3KK.', 'K2K3K3K', 'K23333K', '.K3334K', 'K23445K', '.K556K.', '..KKK..']
  f.sprite(x < f.w / 2 ? flip(rows) : rows, Math.floor(x) - 3, Math.floor(y) - 3)
}

const THUMB = ['.KK..', 'K33K.', 'K34K.', 'K34KKK', 'K44556K', 'K4KKKKK', 'K45666K', 'K5KKKK.', 'K56777K', '.KKKKK.']
const HEART_S = ['HH.HH', 'HhHHH', '.HHH.', '..M..']
const DROP = ['.C.', 'CcC', 'CWC', '.Z.']
const NOTE = ['..CCC', '..C..', '..C..', 'CCC..', 'ZZ...']
const Z_BIG = ['ZZZZ', '..Z.', '.Z..', 'ZZZZ']
const Z_SMALL = ['ZZZ', '.Z.', 'ZZZ']
const SPARK = ['.L.', 'LWL', '.L.']
const MUG = ['.wwwww...', 'wWWWWWw..', 'KaaWAAKKK', 'KAaWWAK.K', 'KAaAAAK.K', 'KAAAOOKKK', 'KwwwwwK..', '.KKKKK...']
const ROSE = ['.MM.MM.', 'MRRMRRM', 'MRhRRHM', '.MRRHM.', '..MMM..', 'G..G...', 'gG.G.GG', '..GGGg.', '...G...']
const HALO = ['..AAAAAA..', '.AW11111A.', 'A........A', '.AAAAAAAA.']
const HORN = ['M....', 'MR...', 'MRR..', '.MRRR', '..MRR']
const WALL = ['nnnnnE', 'NNNNNE', 'EEEEEE']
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
// [id, код в панели, подпись, как набрать (регулярное выражение без своих групп), кадры [кадр, мс]; если есть слой
// поверх со своим кругом кадров, то и его кадры]. Порядок — как в панели: сначала лица, потом действия

const SMILEYS = []
const add = (id, code, title, pattern, ...layers) => {
  const { w, h } = layers[0][0][0]
  SMILEYS.push({ id, code, title, pattern, layers, w, h })
}

function face(eyesL, mouth, { eyesR = eyesL, tone } = {}) {
  const f = new Kol({ tone })
  f.eyes(eyesL, eyesR)
  f.mouth(mouth)
  return f
}

// --- лица

add('smile', ':)', 'Улыбка', '[:=]-?\\)+', [
  [face('in', 'smile'), 1150],
  [face('shut', 'smile'), 110],
  [face('near', 'smile', { eyesR: 'side' }), 550],
  [face('near', 'crooked', { eyesR: 'side' }), 850],
  [face('shut', 'crooked'), 100],
  [face('in', 'smile'), 450]
])

{
  const laugh = (dy, m, eyes = 'gt') => {
    const f = new Kol({ h: 22, cy: 11.5 + dy })
    f.eyes(eyes)
    f.mouth(m)
    return f
  }
  add('laugh', ':D', 'Смех', '[:=]-?D+', [
    [laugh(0, 'laugh', 'happy'), 210],
    [laugh(-1, 'laugh2'), 100],
    [laugh(0, 'laugh'), 130],
    [laugh(-1, 'laugh2'), 90],
    [laugh(0, 'grin', 'in'), 470],
    [laugh(0, 'grin', 'shut'), 110]
  ])
}

add('wink', ';)', 'Подмигиваю', ';-?\\)+', [
  [face('near', 'smirk', { eyesR: 'wink' }), 450],
  [face('near', 'crooked', { eyesR: 'side' }), 1100],
  [face('near', 'smirk', { eyesR: 'wink' }), 170],
  [face('near', 'smirk'), 300]
])

{
  // Брови домиком, у переносицы выше
  const sad = (e, mouth = 'sad') => {
    const f = new Kol()
    f.at(['...D...D...', '.DD.....DD.'], -5, -7)
    f.eyes(e, e, 0, 1)
    f.mouth(mouth)
    return f
  }
  add('sad', ':(', 'Грущу', '[:=]-?\\(+', [
    [sad('in'), 1400],
    [sad('shut', 'pout'), 200],
    [sad('up', 'pout'), 600],
    [sad('shut'), 160]
  ])
}

{
  const cry = (phase) => {
    const f = new Kol({ h: 22 })
    f.at(['..DD...DD..', 'DD.......DD'], -5, -6)
    f.eyes('shut')
    f.mouth('cry')
    for (const x of [5, 15]) {
      for (let i = 0; i < 2; i++) {
        const y = 10 + ((phase * 2 + i * 5) % 10)
        f.sprite(DROP.slice(0, f.h - y), x - 1 + (x > 10 ? 1 : -1) * Math.floor((y - 10) / 5), y)
      }
    }
    return f
  }
  add('cry', ":'(", 'Плачу ручьём', ":'-?\\(+", range(5).map((p) => [cry(p), 120]))
}

add('tongue', ':P', 'Дразнюсь', '[:=]-?P', [
  [face('up', 'tongue', { eyesR: 'wink' }), 280],
  [face('in', 'tongue2', { eyesR: 'wink' }), 180],
  [face('up', 'tongue', { eyesR: 'wink' }), 260],
  [face('near', 'buck'), 950]
])

add('wow', ':O', 'Ого', '[:=]-?[O0]', [
  [face('big', 'O'), 920],
  [face('shut', 'o'), 120],
  [face('dot', 'tiny'), 680],
  [face('big', 'o', { eyesR: 'dot' }), 210]
])

{
  const cool = (glint) => {
    const f = new Kol()
    f.at(['BBBBBBBBBBBBBBBBB', '.BbbbBBB.BbbbBBB.', '.BbbBBBB.BbbBBBB.', '.BbBBBB...BbBBBB.', '..BBBB.....BBBB..'], -8, -4)
    f.cheeks()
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
    f.cheeks()
    f.eyes(hy === null ? 'in' : 'shut', hy === null ? 'out' : 'shut')
    f.at(['DD.', '..D', '.D.', '..D', 'DD.'], 1, 2)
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
      f.sprite(['.s.', 'sws'], 0, 1)
      f.sprite(['.s.', 'sws'], 20, 1)
    }
    return f
  }
  add('angry', '>:(', 'Злюсь', '>:-?\\(', [
    [angry(0, false), 760],
    [angry(-1, false), 90],
    [angry(1, true), 90],
    [angry(-1, true), 90],
    [angry(1, false), 90],
    [angry(0, false), 420]
  ])
}

add('neutral', ':|', 'Без слов', ':-?\\|', [
  [face('half', 'blank'), 1200],
  [face('near', 'blank', { eyesR: 'side' }), 300],
  [face('side', 'blank', { eyesR: 'near' }), 470],
  [face('line', 'blank'), 150],
  [face('mid', 'blank'), 1100]
])

add('skeptic', ':/', 'Сомневаюсь', ':-?[/\\\\]', [
  [face('squint', 'slant', { eyesR: 'raised' }), 1150],
  [face('half', 'unsure'), 520],
  [face('half', 'slant', { eyesR: 'big' }), 680]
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
    f.eyes(warm ? 'shut' : 'out', warm ? 'shut' : 'in')
    f.mouth(warm ? 'small' : 'unsure')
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
  // Стесняшка: глядит вверх из-под век, щёки разгораются, а пальчик смотрит прямо вниз и ввинчивается: его кончик почти
  // на месте, а кулачок поворачивается вокруг. Рука — отдельный слой: за один круг лица она делает пять своих
  const size = { w: 25, h: 24 }
  // Румянец расходится от щёк: в середине коралловый, дальше персиковый, а свет и тень головы остаются
  const glow = (f, far) => {
    f.px.forEach((row, y) =>
      row.forEach((c, x) => {
        const d = Math.hypot(Math.abs(x - f.ax) - 7, y - f.ay - 3)
        if (/^[1-7]$/.test(c) && d < far) row[x] = (d < far * 0.55 ? 'o' : 'e') + c
      })
    )
  }
  const shy = (look, far) => {
    const f = new Kol(size)
    glow(f, far)
    if (look === 'away') f.eyes('lidin', 'lidout')
    else f.eyes(look)
    f.at(look === 'shut' ? ['D...D', '.DDD.'] : ['....D', 'DDDD.'], -4, 4)
    return f
  }
  // tip — в каком столбце рисунка палец
  const HAND = {
    front: { tip: 3, rows: ['..KKKK..', '.K2233K.', 'K223344K', 'K2k33k5K', 'K3k34k6K', '.KK34KK.', '..K34K..', '..K45K..', '..K56K..', '...KK...'] },
    right: { tip: 1, rows: ['..KKKKK.', '.K22334K', 'K223344K', 'K23k4k5K', 'K34k5k6K', 'K34KKKK.', 'K34K....', 'K45K....', 'K56K....', '.KK.....'] },
    left: { tip: 5, rows: ['.KKKKK..', 'K22233K.', 'K223344K', 'K2k3k34K', 'K3k4k45K', '.KKKK45K', '....K45K', '....K45K', '....K56K', '.....KK.'] }
  }
  const hand = (turn, down) => {
    const f = new Frame(size.w, size.h)
    f.sprite(HAND[turn].rows, 17 - HAND[turn].tip, 12 + down)
    return f
  }
  add(
    'shy', '*SHY*', 'Стесняюсь', '\\*SHY\\*',
    [
      [shy('away', 2.6), 800],
      [shy('shut', 3.4), 110],
      [shy('mid', 4.4), 560],
      [shy('away', 5.4), 760],
      [shy('shut', 7), 1000],
      [shy('away', 5.4), 370]
    ],
    [
      [hand('front', 0), 180],
      [hand('right', 1), 180],
      [hand('front', 2), 180],
      [hand('left', 1), 180]
    ]
  )
}

{
  const angel = (hy) => {
    const f = new Kol({ h: 25, cy: 14.5 })
    f.eyes(hy === 2 ? 'near' : 'up', hy === 2 ? 'side' : 'up')
    f.mouth(hy === 2 ? 'crooked' : 'smile')
    f.sprite(HALO, hy === 2 ? 10 : 6, hy)
    return f
  }
  add('angel', 'O:)', 'Ангел', '[O0]:-?\\)', [
    [angel(1), 820],
    [angel(0), 360],
    [angel(2), 770],
    [angel(0), 190]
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
    f.eyes(look < 0 ? 'side' : 'near', look > 0 ? 'side' : 'near')
    f.at(['DDDDDDDDD', 'DSsSsSsSD', 'DDDDDDDDD'], -4, 3)
    f.at(['bSb', 'bWb', '.b.'], 3, 3)
    if (look === 0) f.at(['..D.', '.D..', 'D...'], 6, 0)
    return f
  }
  add('silent', ':X', 'Молчу', ':-?X', [
    [silent(-1), 520],
    [silent(1), 650],
    [silent(0), 350],
    [silent(-1), 810]
  ])
}

{
  const sleep = (k) => {
    const f = new Kol({ w: 26, h: 22, cy: 12.5 })
    f.eyes(k === 3 ? 'half' : 'shut', 'shut', 0, k === 2 ? 1 : 0)
    f.mouth(k === 1 ? 'o' : 'tiny')
    if (k === 1 || k === 2) f.sprite(Z_SMALL, 19, 5)
    if (k === 2) f.sprite(Z_BIG, 21, 0)
    return f
  }
  add('sleep', '|-)', 'Сплю', '\\|-\\)', [
    [sleep(0), 600],
    [sleep(1), 600],
    [sleep(2), 900],
    [sleep(3), 520]
  ])
}

{
  const cat = (twitch) => {
    const f = new Kol({ h: 23, cy: 12.5 })
    const ear = ['K....', 'KK...', 'KpK..', 'K3pK.', 'K433K']
    f.sprite(ear, 3, twitch ? 2 : 1)
    f.sprite(flip(ear), 13, 1)
    f.eyes(twitch ? 'happy' : 'in')
    f.at(['.M.', '.H.'], -1, 1)
    f.mouth('cat')
    f.at(['DDD', '...', 'DD.'], -10, 3)
    f.at(['DDD', '...', '.DD'], 8, 3)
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
    const heart = big ? ['.MM.MM.', 'MhHMHHM', 'MHHHHHM', '.MHHHM.', '..MHM..', '...M...'] : HEART_S
    f.at(heart, big ? -7 : -6, big ? -5 : -4)
    f.at(heart, big ? 1 : 2, big ? -5 : -4)
    f.mouth('smile')
    f.cheeks(0)
    return f
  }
  add('love', '*IN LOVE*', 'Влюблённо', '\\*IN LOVE\\*', [
    [love(true), 400],
    [love(false), 250]
  ])
}

{
  // Влюблённая: сама жёлтая, а розовая только сквозь огромные розовые очки. Косички под бантиками покачиваются, а над
  // головой одно за другим взлетают сердечки: растут, расходятся в стороны и тают
  const size = { w: 33, h: 30 }
  const LENS = ['...#####...', '.##ooooo##.', '.#ooooooo#.', '#ooooooooo#', '#ooooooooo#', '#ooooooooo#', '#ooooooooo#', '#ooooooooo#', '.#ooooooo#.', '.##ooooo##.', '...#####...']
  // Что видно сквозь стекло: свет и тень те же, а цвет розовый. Край головы там мягче, чем глаза
  const TINT = { K: 'm', k: 'm', D: 'M', W: 'p1', w: 'p2' }
  const EDGE = { K: 'p6', k: 'p5' }
  const face = (look) => {
    const f = new Kol({ ...size, cx: 16.5, cy: 19.5 })
    f.at(['D.....D', '.DDDDD.'], -3, 5)
    // Волосы расчёсаны на пробор
    f.at(['..XXX.XXX..', 'XXyYY.YYyXX', 'XyyY...YyyX'], -5, -9)
    for (const left of [-11, 1]) {
      LENS.forEach((row, dy) =>
        [...row].forEach((c, dx) => {
          if (c === '.') return
          const [x, y] = [f.ax + left + dx, f.ay - 7 + dy]
          const under = f.px[y][x]
          f.put(x, y, c === '#' ? (dx + dy < 5 ? 'f' : 'F') : under === null ? 'x' : (EDGE[under] ?? 'p' + under))
        })
      )
    }
    const eye = EYE[look]
    const seen = eye.rows.map((row) => [...row].map((c) => TINT[c] ?? c))
    f.at(seen, -7, eye.y + 1)
    f.at(seen.map((row) => [...row].reverse()), 2, eye.y + 1)
    // Блики по верхнему краю стёкол, чтобы не ложились на глаза
    f.at(['.WW', 'W..'], -9, -6)
    f.at(['WW..', '...W'], 5, -6)
    f.at(['F', 'F'], 0, -3)
    return f
  }
  const BRAID = [
    'UU...UU', 'UuUUUuU', 'UuuUuuU', 'UuUUUuU', 'UU...UU', '.XXXXX.', 'XYYyyYX', 'XYyyYYX', 'XyyYYyX', '.XYYyyX', 'XYYyyX.', 'XYyyYYX',
    '.XyYYyX', '.XYYyX.', '..XyX..', '..UUU..', '.XYYyX.', '..XXX..'
  ]
  const braids = (out) => {
    const f = new Frame(size.w, size.h)
    const rows = BRAID.map((row, y) => (out && y > 8 ? '.' + row : row + '.'))
    f.sprite(rows, 25, 10)
    f.sprite(flip(rows), 0, 10)
    return f
  }
  const tiny = ['H.H', 'HHH', '.H.']
  const large = ['.MM.MM.', 'MhHMHHM', 'MHHHHHM', '.MHHHM.', '..MHM..', '...M...']
  const fading = ['.hh.hh.', 'h..h..h', 'h.....h', '.h...h.', '..h.h..', '...h...']
  const aside = [
    [13, 7, tiny], [12, 6, tiny], [10, 5, HEART_S], [9, 4, HEART_S], [7, 3, HEART_S], [6, 2, HEART_S],
    [4, 1, large], [3, 1, large], [3, 0, large], [2, 0, large], [2, 0, fading], null
  ]
  const straight = [
    [15, 6, tiny], [15, 5, tiny], [14, 4, HEART_S], [14, 3, HEART_S], [14, 2, HEART_S], [14, 1, HEART_S],
    [13, 0, large], [13, 0, large], [13, 0, large], [13, 0, large], [13, 0, fading], null
  ]
  const hearts = (k) => {
    const f = new Frame(size.w, size.h)
    ;[[aside, false], [straight, false], [aside, true]].forEach(([way, right], i) => {
      const step = way[(k + i * 4) % way.length]
      if (step === null) return
      const [x, y, rows] = step
      f.sprite(rows, right ? size.w - rows[0].length - x : x, y)
    })
    return f
  }
  add(
    'hearts', '*LOVE*', 'Пускаю сердечки', '\\*LOVE\\*',
    [[braids(false), 420], [braids(true), 420]],
    [
      [face('in'), 900],
      [face('shut'), 110],
      [face('up'), 1000],
      [face('happy'), 1100],
      [face('shut'), 90]
    ],
    aside.map((_, k) => [hearts(k), 120])
  )
}

add('grin', '*GRIN*', 'Во все зубы', '\\*GRIN\\*', [
  [face('up', 'grin'), 1500],
  [face('happy', 'grin'), 500]
])

{
  const crazy = (k) => {
    const f = new Kol()
    f.eyes(['big', 'dot', 'up', 'out'][k], ['dot', 'up', 'big', 'out'][k])
    f.mouth(k % 2 ? 'tongue2' : 'tongue')
    return f
  }
  add('crazy', '*CRAZY*', 'Крыша едет', '\\*CRAZY\\*', range(4).map((k) => [crazy(k), 220]))
}

{
  const dead = (k) => {
    const f = new Kol()
    f.eyes('x')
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
    f.at(['..BBBBB.BBBBB..', '.BwWWWWBWWWWwB.', 'BBWWWDWBWDWWWBB', '.BWWWDWBWDWWWB.', '.BwwwwwBwwwwwB.', '..BBBBB.BBBBB..'], -7, -5)
    if (glint) f.at(['..W....W.', '.W....W..', 'W....W...'], -5, -4)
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
        const outline = c === 'K'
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
    f.at(['BB......', '..BBBBBB', '..BBBBBB', '...BbBBB', '....BBB.'], -8, -5)
    const eye = EYE[blink ? 'shut' : 'in']
    f.at(flip(eye.rows), 1, eye.y)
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
    f.at(['D.D', '.DD'], -6, -7)
    f.at(['D.D', 'DD.'], 4, -7)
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
    f.sprite(['......b', '.....bR', '....bRs', '...bRs.', '..bWs..', '.bWs...', 'bs.....'], 13, 10 - k)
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
    const antler = ['N.N.N', 'NnNnN', '.NNN.', '...N.', '...NN', '....N', '....N']
    f.sprite(antler, 2 + k, 0)
    f.sprite(flip(antler), 18 - k, 0)
    f.eyes('in')
    f.at(['.RRR.', 'RhWRR', 'RRRRM', '.MMM.'], -2, 0)
    f.mouth('small', 0, 2)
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
    f.eyes(up ? 'gt' : 'in')
    f.mouth(up ? 'laugh' : 'grin')
    palm(f, 3.5, up ? 3 : 6)
    palm(f, 25.5, up ? 3 : 6)
    return f
  }
  add('yahoo', '*YAHOO*', 'Ура!', '\\*YAHOO\\*', [
    [yahoo(false), 580],
    [yahoo(true), 320]
  ])
}

function paste(dst, src, ox = 0, oy = 0) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (src.px[y][x] !== null) dst.put(x + ox, y + oy, src.px[y][x])
}

function brickWall(f, x0) {
  for (let y = 0; y < f.h; y++) {
    const row = WALL[y % WALL.length]
    const offset = Math.floor(y / WALL.length) % 2 ? 3 : 0
    for (let x = x0; x < f.w; x++) f.put(x, y, x === x0 ? 'K' : row[(x - x0 + offset) % row.length])
  }
}

{
  // Оценивает стену, бьётся, приходит в себя и молча смотрит на собеседника.
  const wall = (x, left, right, mouth, hit = false) => {
    const f = new Kol({ w: 31, cx: x })
    f.eyes(left, right, hit ? 1 : 0)
    f.mouth(mouth, hit ? 1 : 0)
    brickWall(f, hit ? 23 : 22)
    if (hit) {
      f.sprite(SPARK, 2, 1)
      f.sprite(SPARK, 4, 15)
      f.sprite(['O..A.', '.A.A.', '..O.A'], 19, 0)
    }
    return f
  }
  add('wall', '*WALL*', 'Бьюсь головой о стену', '\\*WALL\\*', [
    [wall(10, 'near', 'side', 'flat'), 900],
    [wall(9, 'shut', 'shut', 'grit'), 160],
    [wall(12, 'gt', 'gt', 'grit'), 70],
    [wall(15, 'gt', 'gt', 'grit', true), 160],
    [wall(10, 'x', 'x', 'wavy'), 230],
    [wall(11, 'near', 'side', 'blank'), 430],
    [wall(11, 'mid', 'side', 'blank'), 170],
    [wall(11, 'mid', 'mid', 'blank'), 1100]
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
  add('rofl', '*ROFL*', 'Катаюсь со смеху', '\\*ROFL\\*', turns.map((q) => {
    const f = new Frame(33, 21)
    paste(f, rotate(ball, q), q * 4, 0)
    if (q === 0 || q === 3) f.sprite(DROP, q === 0 ? 21 : 8, 6)
    return [f, q === 0 || q === 3 ? 360 : 125]
  }))
}

{
  const clap = (k) => {
    const f = new Kol({ w: 25, h: 24, cx: 12.5 })
    f.eyes(k ? 'shut' : 'near')
    f.mouth(k ? 'laugh2' : 'grin')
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
    const left = k < 2
    const f = new Kol({ w: 29, h: 23, cx: [12, 14, 16, 14][k], cy: k % 2 ? 12 : 10 })
    f.eyes(left ? 'near' : 'side', left ? 'side' : 'near')
    f.mouth(k % 2 ? 'tiny' : 'crooked', left ? 1 : -1)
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
  add('dance', '*DANCE*', 'Танцую', '\\*DANCE\\*', range(4).map((k) => [dance(k), k % 2 ? 140 : 300]))
}

{
  const facepalm = (k) => {
    const f = new Kol({ h: 22 })
    // После затяжной паузы осторожно выглядывает из-за ладони.
    f.eyes(k === 0 ? 'half' : 'shut', k === 4 ? 'raised' : 'shut', k === 4 ? 2 : 0)
    f.mouth('blank')
    const y = [10, 6, 3, 4, 5][k]
    f.sprite([
      '....K.......',
      '..KK2KK.....',
      '.K2K3K2KK...',
      '.K2K3K3K2K..',
      '.K2K3K3K3K..',
      '.K2333334KK.',
      '.K2333344K2K',
      '.K23334453K.',
      '..K344555K..',
      '...K5566K...',
      '....KKKK....'
    ], k === 4 ? 0 : 4, y)
    return f
  }
  add('facepalm', '*FACEPALM*', 'Рукалицо', '\\*FACEPALM\\*', [
    [facepalm(0), 350],
    [facepalm(1), 90],
    [facepalm(2), 160],
    [facepalm(3), 1150],
    [facepalm(4), 800],
    [facepalm(3), 560],
    [facepalm(1), 130]
  ])
}

{
  const scratch = (k) => {
    const f = new Kol({ w: 24, h: 22, cy: 11.5 })
    f.eyes(k === 2 ? 'dot' : 'up', k === 2 ? 'big' : 'upout')
    f.mouth(k === 2 ? 'tiny' : 'slant')
    palm(f, 19.5, k ? 3 : 4)
    f.sprite(k ? ['.D', 'D.'] : ['D.', '.D'], 22, 0)
    f.sprite(['VV.', '..V', '.V.', '...', '.V.'], 1, 1)
    return f
  }
  add('scratch', '*SCRATCH*', 'Чешу затылок', '\\*SCRATCH\\*', [
    [scratch(0), 170],
    [scratch(1), 160],
    [scratch(0), 170],
    [scratch(1), 160],
    [scratch(2), 840]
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
    f.eyes(k ? 'shut' : 'in', k ? 'shut' : 'out')
    f.mouth(k ? 'small' : 'crooked')
    f.cheeks(0)
    f.sprite(ROSE, 18, 5 + k)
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
    f.eyes(k ? 'near' : 'in', k ? 'wink' : 'out')
    f.mouth(k ? 'grin' : 'smirk')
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
    f.eyes(k === 2 ? 'happy' : 'in', k === 2 ? 'happy' : 'out')
    f.mouth(k === 2 ? 'laugh2' : 'smile')
    palm(f, [20, 21, 22, 21][k], [7, 6, 5, 6][k])
    f.sprite(k === 2 ? ['AA', '.A'] : ['A.', '.A'], 24, 0)
    return f
  }
  add('hi', '*HI*', 'Привет', '\\*HI\\*', range(4).map((k) => [hi(k), k === 0 ? 520 : 140]))
}

{
  const nod = (dy) => {
    const f = new Kol({ h: 23, cy: 10.5 + dy })
    const eyes = dy ? 'shut' : 'up'
    f.eyes(eyes, eyes, 0, dy)
    f.mouth(dy ? 'smile' : 'small', 0, dy ? 1 : 0)
    return f
  }
  add('yes', '*YES*', 'Да', '\\*YES\\*', [
    [nod(0), 800],
    [nod(2), 180],
    [nod(0), 180],
    [nod(2), 220]
  ])
}

{
  const shake = (dx) => {
    const f = new Kol({ w: 23, cx: 11.5 + dx })
    const eyes = dx === 0 ? 'half' : 'shut'
    f.eyes(eyes, eyes, Math.sign(dx) * 2)
    f.mouth('flat', Math.sign(dx) * 2)
    return f
  }
  add('no', '*NO*', 'Нет', '\\*NO\\*', [
    [shake(-2), 150],
    [shake(0), 100],
    [shake(2), 150],
    [shake(0), 820]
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
    f.eyes(k < 2 ? 'sleepy' : 'big', k === 0 ? 'sleepy' : 'big')
    f.mouth(k === 2 ? 'o' : 'tiny', 0, -2)
    plate(f, 'ТОРМОЗ', 0, 16, { ink: 'B', paper: 'S', frame: 'b', pad: 1 })
    return f
  }
  add('tormoz', '*ТОРМОЗ*', 'Торможу', '\\*ТОРМОЗ\\*', [
    [tormoz(0), 1550],
    [tormoz(1), 850],
    [tormoz(2), 640],
    [tormoz(1), 320]
  ])
}

{
  const hammer = (k) => {
    const f = new Kol({ w: 30, h: 22, cx: 10.5, cy: 11.5 })
    f.eyes(k === 0 ? 'angry' : 'big', k === 0 ? 'angry' : 'dot')
    f.mouth(k === 0 ? 'grit' : 'tiny')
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
    f.eyes('near', k ? 'wink' : 'side')
    f.mouth(k ? 'smile' : 'crooked')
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
    const sip = k === 2
    const eyes = ['sleepy', 'half', 'shut', 'dot', 'big'][k]
    f.eyes(eyes)
    const x = [15, 11, 6, 11, 15][k]
    const y = [14, 13, 12, 13, 14][k]
    if (!sip) f.mouth(k === 4 ? 'buck' : 'blank')
    f.sprite(['.BBBBBBB...', 'BNnnNNNNB..', 'BWWWWWWwBBB', 'BWWWWWWwB.B', 'BwWWWWwwBBB', '.BwwwwwB...', '..BBBBB....'], x, y)
    fist(f, x - 1, y + 4)
    if (sip) fist(f, x + 9, y + 4)
    const steam = k % 2 ? ['.s', 's.', '.S'] : ['S.', '.s', 's.']
    f.sprite(steam, x + 2, y - 3)
    f.sprite(steam, x + 5, y - 4)
    return f
  }
  add('coffee', '*COFFEE*', 'Кофе', '\\*COFFEE\\*', range(5).map((k) => [coffee(k), [950, 160, 700, 200, 1200][k]]))
}

{
  const hungry = (k) => {
    const f = new Kol({ w: 31, h: 23, cx: 15.5, cy: 10.5 })
    f.eyes(k === 2 ? 'near' : 'up', k === 2 ? 'side' : 'up')
    f.mouth(k === 2 ? 'tongue2' : 'open')
    const dy = k === 1 ? -1 : 0
    // вилка
    f.sprite(['b.b.b', 'b.b.b', 'swsws', '.bsb.', '..b..', '..b..', '..b..', '..b..'], 0, 8 + dy)
    fist(f, 2.5, 18 + dy)
    // нож
    f.sprite(['.b', 'bs', 'bw', 'bw', 'bb', '.N', '.N', '.N'], 27, 8 - dy)
    fist(f, 28.5, 18 - dy)
    return f
  }
  add('hungry', '*HUNGRY*', 'Хочу есть', '\\*HUNGRY\\*', [
    [hungry(0), 180],
    [hungry(1), 180],
    [hungry(0), 180],
    [hungry(1), 180],
    [hungry(2), 720]
  ])
}

{
  const cake = (k) => {
    const f = new Kol({ w: 31, h: 23, cx: 10.5, cy: 11.5 })
    f.eyes(k ? 'happy' : 'near', k ? 'happy' : 'side')
    f.mouth(k ? 'laugh' : 'tiny')
    f.sprite(k ? ['.A.', 'AOA', '.A.'] : ['.O.', 'OAO', '.A.'], 24, 3)
    f.sprite(['P', 'P', 'p'], 25, 6)
    f.sprite(['.EEEEEEEEE.', 'EEpEEEEEpEE', 'NENNENNNENN', 'NNNNNNNNNNN', 'nnHnnnnnHnn', 'NNNNNNNNNNN', 'NNNNNNNNNNN'], 20, 9)
    f.sprite(['ssssssssssss'], 19, 16)
    fist(f, 19.5, 16)
    return f
  }
  add('cake', '*CAKE*', 'С днём рождения', '\\*CAKE\\*', [
    [cake(0), 690],
    [cake(1), 950]
  ])
}

{
  const daisy = (k) => {
    const f = new Kol({ w: 28, h: 22, cx: 10.5, cy: 11.5 })
    f.eyes(k ? 'in' : 'up', k ? 'out' : 'upout')
    f.mouth(k ? 'unsure' : 'small')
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
    f.eyes(k === 2 ? 'half' : 'upout', k === 2 ? 'raised' : 'up')
    f.mouth(k === 2 ? 'crooked' : 'slant')
    fist(f, 14.5 - k, 18 - k)
    f.sprite(['.CCC.', 'C...C', '...C.', '..Z..', '.....', '..Z..'], 21, k ? 0 : 1)
    f.sprite(['.S.', 'S.S', '.S.'], 18, k ? 5 : 6)
    return f
  }
  add('think', '*THINK*', 'Думаю', '\\*THINK\\*', [
    [think(0), 630],
    [think(1), 230],
    [think(2), 920],
    [think(1), 300]
  ])
}

{
  const scream = (dx) => {
    const f = new Kol({ w: 27, h: 22, cx: 13.5 + dx, cy: 11.5 })
    f.eyes(dx ? 'big' : 'dot')
    f.mouth(dx ? 'scream' : 'tiny')
    palm(f, 4.5 + dx, 12 + dx)
    palm(f, 22.5 + dx, 12 - dx)
    return f
  }
  add('scream', '*SCREAM*', 'Кричу', '\\*SCREAM\\*', [
    [scream(-1), 145],
    [scream(1), 145],
    [scream(-1), 145],
    [scream(1), 145],
    [scream(0), 770]
  ])
}

{
  const music = (k) => {
    const f = new Kol({ w: 27, h: 22, cx: 13.5, cy: 11.5 + (k % 2 ? 1 : 0) })
    f.eyes(k === 2 ? 'near' : 'shut', k === 2 ? 'side' : 'shut')
    f.mouth(k % 2 ? 'tiny' : 'crooked')
    const y = k % 2 ? 1 : 0
    for (let x = 6; x < 22; x++) f.put(x, 2 + y - (x > 8 && x < 19 ? 1 : 0), 'B')
    f.sprite(['.BBB', 'BZzB', 'BZZB', 'BZZB', 'BZZB', '.BBB'], 2, 8 + y)
    f.sprite(['BBB.', 'BzZB', 'BZZB', 'BZZB', 'BZZB', 'BBB.'], 21, 8 + y)
    f.sprite(NOTE, k < 2 ? 22 : 0, y)
    return f
  }
  add('music', '*MUSIC*', 'Слушаю музыку', '\\*MUSIC\\*', range(4).map((k) => [music(k), 250]))
}

{
  const idea = (on) => {
    const f = new Kol({ h: 30, cy: 19.5 })
    f.eyes(on ? 'big' : 'up')
    f.mouth(on ? 'buck' : 'unsure')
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
    [idea(false), 1050],
    [idea(true), 150],
    [idea(false), 120],
    [idea(true), 1150]
  ])
}

{
  const party = (k) => {
    const f = new Kol({ w: 25, h: 26, cx: 12.5, cy: 15.5 })
    f.eyes(k === 1 ? 'shut' : 'near', k === 1 ? 'shut' : 'side')
    f.mouth(k === 1 ? 'laugh2' : 'grin')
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
      ? ['..MMM...MMM..', '.MhhhM.MHHHM.', 'MhWWHHMHHHHHM', 'MhWHHHHHHHHHM', 'MhHHHHHHHHHHM', 'MHHHHHHHHHHHM', '.MHHHHHHHHHM.', '..MHHHHHHHM..', '...MHHHHHM...', '....MHHHM....', '.....MHM.....', '......M......']
      : ['..MM...MM..', '.MhhM.MHHM.', 'MhWHHMHHHHM', 'MhHHHHHHHHM', 'MHHHHHHHHHM', '.MHHHHHHHM.', '..MHHHHHM..', '...MHHHM...', '....MHM....', '.....M.....']
    f.sprite(rows, big ? 2 : 3, big ? 1 : 3)
    if (big) f.sprite(SPARK, 14, 0)
    return f
  }
  add('heart', '<3', 'Сердце', '<3|\\*HEART\\*', [
    [heart(false), 750],
    [heart(true), 160],
    [heart(false), 120],
    [heart(true), 200]
  ])
}

{
  const rip = () => {
    const f = new Frame(19, 21)
    f.sprite([
      '....bbbbbbb....',
      '..bbwwwwwwwbb..',
      '.bwWWwwwwwwwsb.',
      'bwWwwwwwwwwsssb',
      ...Array(10).fill('bwSSSSSSSSSSssb'),
      'bsssssssssssssb'
    ], 2, 2)
    text(f, 'RIP', 4, 7, 'B')
    f.sprite(['.G..G...G..G..G..', 'GgGGgGGgGGgGGgGGg', 'NNNNNNNNNNNNNNNNN', 'nnnnnnnnnnnnnnnnn'], 1, 17)
    f.sprite(['.H.H.', 'HhHHH', '.MHM.', '..M..', '..G.g', '..GG.'], 14, 13)
    return f
  }
  add('rip', '*RIP*', 'Покойся с миром', '\\*RIP\\*', [[rip(), 1000]])
}

// ------------------------------------------------------------------ запись

// Точки кадров для телефона: цвет — одна буква, пусто — точка. Строка смайлика: имя, ширина, высота и слои через
// пробел; слой — кадры через запятую, кадр — сколько он держится в миллисекундах и его точки ряд за рядом
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+-/;<=>?@[]^_{|}~'
function phoneText() {
  const colors = Object.keys(PAL)
  if (colors.length > LETTERS.length) throw new Error('Цветов в палитре больше, чем букв для телефона')
  const letter = new Map(colors.map((name, index) => [name, LETTERS[index]]))
  const points = (fr) => fr.px.map((row) => row.map((c) => (c === null ? '.' : letter.get(c))).join('')).join('')
  const lines = SMILEYS.map(({ id, layers, w, h }) => [id, w, h, ...layers.map((frames) => frames.map(([fr, ms]) => ms + ':' + points(fr)).join(','))].join(' '))
  return ['Этот файл пишет scripts/smileys.js. Руками не править', colors.map((name) => letter.get(name) + PAL[name]).join(' '), ...lines].join('\n') + '\n'
}

const js = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"

function writeAll() {
  fs.mkdirSync(OUT, { recursive: true })
  const names = new Set(SMILEYS.map(({ id }) => id + '.svg'))
  for (const name of fs.readdirSync(OUT)) if (name.endsWith('.svg') && !names.has(name)) fs.unlinkSync(path.join(OUT, name))
  for (const { id, layers, w, h } of SMILEYS) fs.writeFileSync(path.join(OUT, id + '.svg'), svg(layers, w, h))

  // Таблица в icq.ts — между строками-метками; остальное в файле не трогается
  const source = fs.readFileSync(TABLE, 'utf8')
  const start = source.indexOf('// <smileys>')
  const end = source.indexOf('// </smileys>')
  if (start < 0 || end < start) throw new Error('в icq.ts нет меток <smileys> и </smileys>')
  const from = source.indexOf('\n', start) + 1
  const to = source.lastIndexOf('\n', end) + 1
  const rows = SMILEYS.map(({ id, code, title, pattern, w, h }) => `  [${js(id)}, ${js(code)}, ${js(title)}, ${js(pattern)}, ${w}, ${h}],`)
  fs.writeFileSync(TABLE, source.slice(0, from) + rows.join('\n') + '\n' + source.slice(to))
  fs.mkdirSync(path.dirname(PHONE), { recursive: true })
  fs.writeFileSync(PHONE, phoneText())
  console.log('смайликов ' + SMILEYS.length + ': ' + path.relative(process.cwd(), OUT))
}

// Лист: карточки — код, подпись, смайлик в настоящую величину и вдвое, все кадры втрое крупнее
function writeSheet(file) {
  const src = (id) => path.relative(path.dirname(file), path.join(OUT, id + '.svg')).replace(/\\/g, '/')
  const frame = (fr, w, h) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 3}" height="${h * 3}" shape-rendering="crispEdges" style="background:#fff;margin:1px">${paths(fr)}</svg>`
  const cards = SMILEYS.map(
    ({ id, code, title, layers, w, h }) =>
      `<div style="background:#fff;border-radius:8px;padding:6px 8px;margin:4px;display:inline-block;vertical-align:top">` +
      `<div><b>${code}</b> ${title}</div>` +
      `<div style="margin:4px 0"><img src="${src(id)}" width="${w}" height="${h}" style="vertical-align:middle"> ` +
      `<img src="${src(id)}" width="${w * 2}" height="${h * 2}" style="vertical-align:middle;image-rendering:pixelated"></div>` +
      `<div>${layers.flat().map(([fr]) => frame(fr, w, h)).join('')}</div></div>`
  )
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="font:12px sans-serif;background:#e9edf1;margin:8px">${cards.join('')}</body>`)
  console.log('лист: ' + file)
}

writeAll()
const sheet = process.argv.indexOf('--sheet')
if (sheet >= 0) writeSheet(process.argv[sheet + 1])
