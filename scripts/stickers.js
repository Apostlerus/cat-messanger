// Рисует стикеры с манулом и Бусей, котов для реакций и значки приложения: npm run stickers
//
// Кошка задаётся палитрой и формами (уши, голова, отметины, тело, хвост), а части — голова, глаза, рот, лапы,
// хвост — собирает из неё kit(). Поэтому поправить манула или Бусю можно в одном месте, здесь, и выполнить
// команду ещё раз. Готовые SVG лежат в renderer/src/entities/message/config/stickers и в git; названия и тексты,
// которые уходят собеседнику, — рядом, в stickers.ts.
//
// Шесть реакций — голова манула без тела, круглее и с толстой обводкой: их показывают маленькими, под сообщением,
// и видно их должно быть и тем, кто плохо видит. Они лежат рядом, в config/reactions; имена, которые уходят
// по сети, — в core/notes.js и reactions.ts.
//
// Значки тоже отсюда: build/icon.svg и build/icon-small.svg (голова манула без подложки, подробная
// и упрощённая для мелких размеров), build/tray.svg (упрощённая голова
// для области уведомлений, 16–64 точки). Файлы .ico из них делает npm run icon; он же ставит на голову в трее
// кружок с числом непрочитанных.
//
// По чему узнают манула: широкая плоская голова, уши низко и по бокам, круглые зрачки, пышные щёки с двумя
// полосками, тёмные пятнышки на лбу, толстый хвост кольцами — и недовольный вид.
// По чему узнают Бусю, британскую голубую: однотонная сине-серая шерсть, круглая голова с полными щеками,
// маленькие уши широко по бокам, большие медные глаза, серо-голубой нос. А главное — она как баклажан: голова
// небольшая, зад большой и тяжёлый, сидит грушей; хвост в полосках чуть темнее шерсти; передние лапы ставит
// как бульдог, широко и носками врозь; смотрит часто насупленно, недовольно или пусто.
//
//   node scripts/stickers.js --sheet <файл.html>   ещё и лист со всеми стикерами на светлом и тёмном фоне
const fs = require('fs')
const path = require('path')

const OUT = path.join(__dirname, '..', 'renderer', 'src', 'entities', 'message', 'config', 'stickers')
const REACTIONS_OUT = path.join(__dirname, '..', 'renderer', 'src', 'entities', 'message', 'config', 'reactions')
const BUILD = path.join(__dirname, '..', 'build')

const FUR = '#b9ab97'
const DARK = '#6f6254' // полоски и пятна
const LIGHT = '#ece4d6' // морда, грудь, лапы
const LINE = '#33291f' // обводка
const EAR = '#8f8171'
const IRIS = '#e9c84c'
const PINK = '#ef9a9a'
const RED = '#f0384f'
const BLUE = '#3390ec'
const WATER = '#7cc4f5'
const W = 9 // толщина обводки

// Буся: однотонная сине-серая шерсть
const B_FUR = '#8e95a1'
const B_SHADE = '#737a87' // складки и тень
const B_LIGHT = '#aab1bc' // подушки щёк, лапы, грудка: чуть светлее шерсти
const B_EAR = '#cfaeb3' // ухо изнутри
const B_IRIS = '#f1a33c' // медные глаза
const B_NOSE = '#6c7380'
const B_TOE = '#dea0a8' // пальцевые подушечки
const B_PAD = '#6a6470' // пястная подушечка: тёмная, с тёплым оттенком

// Вещи
const PORCELAIN = '#f6f8fa'
const PORCELAIN_SHADE = '#dfe5eb'
const STEEL = '#c3ccd5'
const STEEL_DARK = '#8f9aa6'
const CUSHION = '#e8c36a'
const CUSHION_DOT = '#d4a94c'

// ------------------------------------------------------------------ простые фигуры

const outline = `stroke="${LINE}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"`
const line = (d, w = W, color = LINE) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const shape = (d, fill) => `<path d="${d}" fill="${fill}" ${outline}/>`
const oval = (x, y, rx, ry, fill, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${more}/>`
const move = (x, y, inner, rest = '') => `<g transform="translate(${x} ${y})${rest === '' ? '' : ' ' + rest}">${inner}</g>`
// То же самое справа, отражённое относительно середины
const mirror = (inner) => `<g transform="translate(512 0) scale(-1 1)">${inner}</g>`
const both = (inner) => inner + mirror(inner)
const HEART = 'M0 26C-30 6-34-10-26-20C-18-29-5-26 0-14C5-26 18-29 26-20C34-10 30 6 0 26Z'
const heart = (x, y, size, w = 7) => move(x, y, `<path d="${HEART}" fill="${RED}" stroke="${LINE}" stroke-width="${w}" stroke-linejoin="round"/>`, `scale(${size})`)

// ------------------------------------------------------------------ голова: что общее у всех кошек

const EYES = [190, 322]
const each = (draw) => EYES.map(draw).join('')
const smiling = (x) => line(`M${x - 28} 232Q${x} 196 ${x + 28} 232`)
const MOUTH = {
  flat: line('M256 276V286') + line('M224 300Q240 286 256 288Q272 286 288 300'),
  w: line('M256 276Q254 294 238 294Q226 294 220 284') + line('M256 276Q258 294 274 294Q286 294 292 284'),
  open: shape('M222 284Q256 296 290 284Q290 328 256 328Q222 328 222 284Z', '#8c2f39') + `<path d="M236 314Q256 302 276 314Q270 324 256 324Q242 324 236 314Z" fill="${PINK}"/>`,
  laugh: shape('M208 282Q256 298 304 282Q306 340 256 340Q206 340 208 282Z', '#8c2f39') + `<path d="M228 322Q256 304 284 322Q274 336 256 336Q238 336 228 322Z" fill="${PINK}"/>`,
  o: oval(256, 304, 17, 21, '#8c2f39', outline),
  wail: shape('M220 324Q222 286 256 286Q290 286 292 324Q274 314 256 314Q238 314 220 324Z', '#8c2f39'),
  sleep: line('M242 290Q256 300 270 290'),
  side: line('M256 276V286') + line('M238 298Q262 288 282 292'),
  // Кончик языка наружу
  blep: line('M256 276V284') + shape('M236 288Q256 282 276 288Q282 326 256 330Q230 326 236 288Z', '#f3a0ad') + line('M256 294V314', 4, '#d46f82') + line('M256 284Q246 292 232 290', 7) + line('M256 284Q266 292 280 290', 7),
  // Маленький спокойный рот
  small: line('M256 276V288') + line('M240 294Q248 298 256 288Q264 298 272 294', 7),
  // Надула губы
  pout: line('M256 276V284') + line('M236 300Q246 290 256 292Q266 290 276 300') + line('M246 306Q256 312 266 306', 6),
  // Уголками вниз: недовольна
  grump: line('M256 276V290') + line('M226 310Q256 286 286 310'),
  // Приоткрыт и съехал набок: тупит
  dumb: line('M256 276V286') + shape('M240 296Q260 288 280 298Q278 320 260 322Q242 318 240 296Z', '#8c2f39'),
  // Мяукает во весь рот, видны клыки
  meow:
    shape('M220 282Q256 298 292 282Q298 350 256 354Q214 350 220 282Z', '#8c2f39') +
    `<path d="M234 338Q256 322 278 338Q270 350 256 350Q242 350 234 338Z" fill="${PINK}"/>` +
    both(`<path d="M228 288L240 292L234 308Z" fill="#fff" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`)
}
const NOSE = 'M236 256Q256 248 276 256Q274 272 256 278Q238 272 236 256Z'
const nose = (fill) => `<path d="${NOSE}" fill="${fill}" stroke="${LINE}" stroke-width="6" stroke-linejoin="round"/>`

// Точка и направление кубической кривой d (M x y C …, один отрезок) в доле пути t
function cubic(d, t) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = d.match(/-?[\d.]+/g).map(Number)
  const u = 1 - t
  return {
    x: u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
    y: u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
    dx: 3 * u * u * (x1 - x0) + 6 * u * t * (x2 - x1) + 3 * t * t * (x3 - x2),
    dy: 3 * u * u * (y1 - y0) + 6 * u * t * (y2 - y1) + 3 * t * t * (y3 - y2)
  }
}
const xy = (x, y) => Math.round(x) + ' ' + Math.round(y)
// Кольца на хвосте: отрезки длиной 2h поперёк кривой d в долях пути t
const across = (d, ts, h) =>
  ts.map((t) => {
    const { x, y, dx, dy } = cubic(d, t)
    const k = h / Math.hypot(dx, dy)
    return `M${xy(x - dy * k, y + dx * k)}L${xy(x + dy * k, y - dx * k)}`
  })
// Хвост, который к кончику тоньше: контур вокруг кривой d, толщина от w0 у основания до w1 у кончика, концы круглые
function taper(d, w0, w1) {
  const n = 16
  const a = []
  const b = []
  for (let i = 0; i <= n; i++) {
    const { x, y, dx, dy } = cubic(d, i / n)
    const k = (w0 + ((w1 - w0) * i) / n) / 2 / Math.hypot(dx, dy)
    a.push(xy(x - dy * k, y + dx * k))
    b.unshift(xy(x + dy * k, y - dx * k))
  }
  return `M${a.join('L')}A${w1 / 2} ${w1 / 2} 0 0 0 ${b.join('L')}A${w0 / 2} ${w0 / 2} 0 0 0 ${a[0]}Z`
}

// ------------------------------------------------------------------ манул

const MANUL_EAR = shape('M86 214C58 196 48 160 64 132C92 120 130 130 148 152Z', EAR) + `<path d="M92 190C76 178 72 162 78 150C94 146 112 152 122 162Z" fill="${LIGHT}"/>`
// Щёки — клочьями
const FACE =
  'M256 104C330 104 388 128 408 176C424 190 436 206 440 222L458 240L444 254L460 280L440 290L448 318L422 320C398 356 330 372 256 372C182 372 114 356 90 320L64 318L72 290L52 280L68 254L54 240L72 222C76 206 88 190 104 176C124 128 182 104 256 104Z'
const SPOTS = [[212, 130], [256, 124], [300, 130], [190, 152], [234, 148], [278, 148], [322, 152]]
// Хвост выходит из-за правого бедра и поднимается вдоль бока: земли он не касается, поэтому лапой не кажется
const MANUL_TAIL = 'M360 420C430 426 464 388 456 334'
const MANUL_THUMB = 'M-34-6C-34-18-26-22-16-24C-10-40-8-58 4-62C20-66 26-48 20-26H34C48-26 52-12 44-4C50 4 46 16 38 18C40 28 34 36 22 36H-8C-26 36-34 24-34 10Z'

const MANUL = {
  fur: FUR,
  dark: DARK,
  light: LIGHT,
  iris: IRIS,
  pad: PINK,
  toe: PINK,
  ear: MANUL_EAR,
  face: FACE,
  // Пятнышки на лбу, светлое вокруг глаз, светлая морда и две полоски на каждой щеке
  marks:
    SPOTS.map(([x, y]) => oval(x, y, 7, 9, DARK)).join('') +
    each((x) => oval(x, 226, 50, 48, LIGHT)) +
    `<path d="M256 238C306 238 340 270 340 302C340 336 300 354 256 354C212 354 172 336 172 302C172 270 206 238 256 238Z" fill="${LIGHT}"/>` +
    both(line('M136 238Q108 244 84 262', 11, DARK) + line('M140 268Q114 282 96 306', 11, DARK)),
  nose: nose('#d9808a'),
  body: 'M166 322C128 372 118 418 126 450Q130 472 156 472H356Q382 472 386 450C394 418 384 372 346 322Z',
  chest:
    `<path d="M256 360C298 360 316 392 316 422C316 452 290 468 256 468C222 468 196 452 196 422C196 392 214 360 256 360Z" fill="${LIGHT}"/>` +
    both(line('M150 396Q166 400 176 410', 11, DARK) + line('M140 428Q156 430 166 438', 11, DARK)),
  // Левое бедро (cx, cy, rx, ry) и левая задняя ступня (cx, cy, rx, ry, поворот); правые — отражение
  haunch: [160, 424, 54, 50],
  hindFoot: [116, 456, 34, 20, -50],
  tail: MANUL_TAIL,
  tailWidth: 46,
  tailRings: across(MANUL_TAIL, [0.5, 0.7, 0.88], 20)
}

// ------------------------------------------------------------------ Буся

// Ушко маленькое, со скруглённым кончиком, стоит широко, на краю макушки
const BUSYA_EAR = shape('M94 204C82 172 82 138 94 114C100 104 110 102 120 106C150 118 176 130 200 148Z', B_FUR) + `<path d="M108 182C100 160 100 138 106 124C126 132 148 142 166 154Z" fill="${B_EAR}"/>`
// Голова круглая, щёки полные и гладкие
const BUSYA_FACE = 'M256 100C346 100 414 146 426 218C440 298 390 374 256 374C122 374 72 298 86 218C98 146 166 100 256 100Z'

const BUSYA = {
  fur: B_FUR,
  dark: B_SHADE,
  light: B_LIGHT,
  iris: B_IRIS,
  pad: B_PAD,
  toe: B_TOE,
  ear: BUSYA_EAR,
  face: BUSYA_FACE,
  // Пухлые подушечки усов, точки на них и усы. Ни пятен, ни полос: шерсть однотонная
  marks:
    `<path d="M256 256C228 252 198 266 196 292C194 318 226 330 256 316C286 330 318 318 316 292C314 266 284 252 256 256Z" fill="${B_LIGHT}"/>` +
    both(oval(220, 292, 3.5, 3.5, B_SHADE) + oval(230, 306, 3.5, 3.5, B_SHADE) + oval(214, 306, 3.5, 3.5, B_SHADE)) +
    both(line('M194 288Q150 276 108 280', 4) + line('M196 304Q152 306 114 320', 4)),
  nose: nose(B_NOSE),
  // Тело, бёдра и хвост ниже kit() ждёт у каждой кошки, но стикеры Буси их не берут: фигура у неё своя,
  // баклажаном, и хвост полосатый — см. «Буся: фигура баклажаном». Отсюда у неё голова, лапы и ладони
  body: 'M160 318C110 366 98 420 108 452Q114 476 146 476H366Q398 476 404 452C414 420 402 366 352 318Z',
  chest: `<path d="M256 352C300 352 324 388 324 422C324 456 294 472 256 472C218 472 188 456 188 422C188 388 212 352 256 352Z" fill="${B_LIGHT}"/>`,
  haunch: [156, 424, 56, 54],
  hindFoot: [108, 456, 38, 21, -50],
  // Хвост, как у манула, — из-за бедра вверх вдоль бока. Однотонный толстый хвост без колец на маленьком стикере
  // легко принять за лапу, поэтому он к кончику тоньше (tailTip) и кончик отогнут наружу
  tail: 'M368 424C462 432 478 356 486 318',
  tailWidth: 58,
  tailTip: 32,
  tailRings: []
}

// ------------------------------------------------------------------ части кошки

function kit(C) {
  // Круглый глаз. lid — насколько опущено веко: оно и даёт недовольный вид; dx, dy — куда смотрит
  // slant — наклон века: 1 — к носу ниже (недовольный), меньше нуля — к виску ниже (сонный, довольный)
  function eyeball(x, { lid = 0, dx = 0, dy = 0, pupil = 13, slant = 1 } = {}) {
    const s = x === EYES[0] ? 1 : -1
    const inner = 189 + lid + 12 * slant
    const outer = 189 + lid - 10 * slant
    return (
      oval(x, 222, 33, 33, C.iris, outline) +
      oval(x + dx, 224 + dy, pupil, pupil, LINE) +
      oval(x + dx + 5, 218 + dy, 4.5, 4.5, '#fff') +
      (lid === 0 ? '' : `<path d="M${x - s * 40} 186L${x + s * 42} 186L${x + s * 38} ${inner}L${x - s * 38} ${outer}Z" fill="${C.fur}"/>` + line(`M${x - s * 37} ${outer}L${x + s * 37} ${inner}`))
    )
  }
  const EYE = {
    grumpy: each((x) => eyeball(x, { lid: 20 })),
    wide: each((x) => eyeball(x, { pupil: 10 })),
    round: each((x) => eyeball(x, { pupil: 18 })),
    // Большие круглые зрачки: смотрит во все глаза
    big: each((x) => eyeball(x, { pupil: 22, dy: 2 })),
    up: each((x) => eyeball(x, { lid: 8, dx: 8, dy: -8 })),
    down: each((x) => eyeball(x, { lid: 14, dy: 10 })),
    // Довольно прищурилась: веко опущено почти до зрачка
    squint: each((x) => eyeball(x, { lid: 28, dy: 8, pupil: 15, slant: -0.5 })),
    // Стесняется: смотрит в сторону и вниз
    shy: each((x) => eyeball(x, { dx: 12, dy: 9, pupil: 15 })),
    // Внимательно и серьёзно, прямо на собеседника
    serious: each((x) => eyeball(x, { lid: 9, slant: 0, pupil: 17 })),
    // Ночью: зрачки во весь глаз, от меди остался тонкий ободок
    night: each((x) => eyeball(x, { pupil: 27, dy: 1 })),
    // С любопытством вверх и вбок
    curious: each((x) => eyeball(x, { pupil: 21, dx: 7, dy: -7 })),
    // Мечтает: взгляд вверх и вбок, в глазах блеск
    dreamy: each((x) => eyeball(x, { dx: 8, dy: -10, pupil: 19 }) + oval(x + 1, 224, 3.5, 3.5, '#fff')),
    // Исподлобья в сторону: обиделась
    sidelong: each((x) => eyeball(x, { lid: 16, slant: -0.2, dx: -13, dy: -2, pupil: 14 })),
    // Щурится с подозрением
    suspect: each((x) => eyeball(x, { lid: 27, slant: 0.35, dx: 10, dy: 7, pupil: 13 })),
    // Сонная: веки тяжёлые
    sleepy: each((x) => eyeball(x, { lid: 25, dy: 7, pupil: 14, slant: -0.2 })),
    // Насупилась: веки тяжело нависли к носу, смотрит исподлобья, между глазами складки
    frown: each((x) => eyeball(x, { lid: 22, slant: 1.6, dy: -1, pupil: 15 })) + both(line('M238 194Q246 204 244 216', 6)),
    // Пустой взгляд: зрачки маленькие и смотрят врозь, веки чуть опущены к вискам
    blank: eyeball(EYES[0], { lid: 9, slant: -0.8, pupil: 8, dx: -9, dy: 6 }) + eyeball(EYES[1], { lid: 9, slant: -0.8, pupil: 8, dx: 8, dy: -4 }),
    happy: each(smiling),
    wink: smiling(EYES[0]) + eyeball(EYES[1], { pupil: 16 }),
    closed: each((x) => line(`M${x - 28} 222Q${x} 246 ${x + 28} 222`)),
    heart: each((x) => heart(x, 226, 1.1)),
    // Зажмурился от смеха: > <
    squeezed: both(line('M166 200L212 224L166 248')),
    // Грустные: веко опущено к наружному краю
    sad: each((x) => {
      const s = x === EYES[0] ? 1 : -1
      return eyeball(x, { pupil: 18, dy: 4 }) + `<path d="M${x - s * 42} 184L${x + s * 40} 178L${x + s * 38} 190L${x - s * 40} 218Z" fill="${C.fur}"/>` + line(`M${x - s * 39} 218L${x + s * 37} 190`)
    })
  }
  const head = (eyes, mouth, { blush = false } = {}) =>
    both(C.ear) + shape(C.face, C.fur) + C.marks + (blush ? both(oval(160, 300, 20, 12, PINK, 'opacity=".7"')) : '') + EYE[eyes] + MOUTH[mouth] + C.nose

  const limb = (d, w = 50) => line(d, w + W * 2) + line(d, w, C.fur)
  const paw = (x, y, r = 36) => oval(x, y, r, r * 0.8, C.light, outline) + line(`M${x - 10} ${y + r * 0.2}V${y + r * 0.52}`, 6) + line(`M${x + 10} ${y + r * 0.2}V${y + r * 0.52}`, 6)
  // Лапа ладонью к нам, с подушечками
  const palm = (x, y, angle = 0) =>
    move(x, y, `<circle r="39" fill="${C.light}" ${outline}/>` + oval(0, 12, 16, 12, C.pad) + oval(-19, -8, 7.5, 7.5, C.toe) + oval(0, -18, 7.5, 7.5, C.toe) + oval(19, -8, 7.5, 7.5, C.toe), `rotate(${angle})`)
  // Хвост вдоль кривой d: ровный, с кольцами, или к кончику тоньше, если у кошки задан tailTip
  const tail = (d, rings) => (C.tailTip ? shape(taper(d, C.tailWidth, C.tailTip), C.fur) : limb(d, C.tailWidth) + rings.map((ring) => line(ring, 13, C.dark)).join(''))
  const tailRight = tail(C.tail, C.tailRings)
  const tailLeft = mirror(tailRight)
  // Задние лапы. Без них нижний угол тела и хвост на земле читались как ещё две лапы, и казалось, что передних
  // четыре. Теперь по бокам внизу — круглые бёдра в обводке, а из-под бедра выглядывает ступня цвета шерсти:
  // овал носком вниз и наружу, с пальцами на конце. Она чуть выше передних лап — стоит дальше от нас. Светлые
  // круглые лапы внизу — только передние, посередине: их не спутать с задними
  const [hx, hy, hrx, hry] = C.haunch
  const [fx, fy, frx, fry, fa] = C.hindFoot
  const hindFoot = move(fx, fy, oval(0, 0, frx, fry, C.fur, outline) + line(`M${14 - frx} 1V${fry - 7}`, 6) + line(`M${27 - frx} 3V${fry - 5}`, 6), `rotate(${fa})`)
  const hind = both(hindFoot + oval(hx, hy, hrx, hry, C.fur, outline))
  // Тело с задними лапами
  const body = shape(C.body, C.fur) + hind + C.chest
  // Передние лапы на земле. Если одна поднята — машет, держит, думает, — на земле остаётся только другая,
  // footLeft; подняты обе — внизу только задние
  const footLeft = paw(206, 466)
  const feet = footLeft + paw(306, 466)
  // Сидит: хвост, тело и лапы на земле. Голову и всё остальное кладут сверху
  const sitting = tailRight + body + feet
  const thumb = move(432, 330, shape(MANUL_THUMB, C.light) + line('M20-4H40', 6) + line('M18 17H36', 6), 'scale(1.12)')
  return { EYE, head, limb, paw, palm, tail, tailRight, tailLeft, body, feet, footLeft, sitting, thumb }
}

const { head, limb, paw, palm, tail, tailRight, tailLeft, body, feet, footLeft, sitting, thumb } = kit(MANUL)
const busya = kit(BUSYA)

// ------------------------------------------------------------------ вещи

const box =
  shape('M76 336H436L420 476Q419 484 410 484H102Q93 484 92 476Z', '#d9a066') +
  both(shape('M76 336L34 376L86 396L94 358Z', '#c48a4f')) +
  `<path d="M236 336H276V394L256 384L236 394Z" fill="#f2d9ae" stroke="${LINE}" stroke-width="6" stroke-linejoin="round"/>` +
  ['M340 456V428M328 440L340 428L352 440', 'M376 456V428M364 440L376 428L388 440'].map((d) => line(d, 7, '#8a5a2b')).join('')
const fish =
  shape('M348 412L412 374Q404 412 412 452Z', '#6ea8c9') +
  shape('M104 414C140 368 208 354 270 366C322 376 348 400 358 414C348 428 322 452 270 462C208 474 140 460 104 414Z', '#8cc3e0') +
  `<path d="M112 418C150 452 210 464 270 454C318 446 342 426 350 416C300 432 190 440 112 418Z" fill="#c9e5f2"/>` +
  line('M184 378Q206 412 184 448', 7) +
  oval(150, 404, 9, 9, LINE) +
  ['M232 392Q244 404 232 416', 'M266 396Q278 408 266 420', 'M300 398Q312 410 300 422'].map((d) => line(d, 6, '#4f86a6')).join('')
const laptop =
  shape('M122 352Q122 338 136 338H376Q390 338 390 352V466H122Z', '#5b6675') +
  shape('M84 466H428Q428 490 404 490H108Q84 490 84 466Z', '#7d8998') +
  oval(256, 412, 16, 12, '#c8d0da') +
  [[234, 394], [249, 385], [264, 385], [279, 394]].map(([x, y]) => oval(x, y, 6, 7, '#c8d0da')).join('')
const phone = move(448, 250, `<rect x="-26" y="-58" width="52" height="116" rx="12" fill="#49525f" ${outline}/><rect x="-14" y="-42" width="28" height="76" rx="4" fill="#9fd0f5"/>`, 'rotate(14)')
const suitcase = line('M98 396V378Q98 366 110 366H134Q146 366 146 378V396', 22) + line('M98 396V378Q98 366 110 366H134Q146 366 146 378V396', 8, '#a4623a') +
  `<rect x="58" y="394" width="128" height="88" rx="14" fill="#c97b4a" ${outline}/>` + line('M90 398V478', 7) + line('M154 398V478', 7)
const partyHat = shape('M212 112L262 14L300 110Q256 92 212 112Z', BLUE) + line('M232 82Q258 70 288 80', 9, '#ffd54a') + line('M246 52Q260 44 274 50', 8, '#ffd54a') + oval(262, 16, 13, 13, RED, outline)
const confetti = [[70, 92, 20, RED], [112, 44, -30, '#ffd54a'], [168, 74, 60, '#5bc98a'], [356, 66, 15, '#5bc98a'], [404, 34, -40, RED], [448, 96, 35, '#ffd54a'], [44, 168, -15, BLUE], [474, 170, 50, BLUE]]
  .map(([x, y, angle, color]) => `<rect x="${x - 11}" y="${y - 6}" width="22" height="12" rx="3" fill="${color}" transform="rotate(${angle} ${x} ${y})"/>`).join('')
const drop = (x, y, size, angle = 0) => move(x, y, `<path d="M0-26C14-6 20 4 20 14A20 20 0 0 1-20 14C-20 4-14-6 0-26Z" fill="${WATER}" stroke="${LINE}" stroke-width="7" stroke-linejoin="round"/>`, `rotate(${angle}) scale(${size})`)
// Две струи слёз от глаз вниз по щекам
const streams = both(`<path d="M166 246C160 282 150 316 138 344C160 358 184 360 198 352C204 318 208 282 210 248C196 258 180 258 166 246Z" fill="${WATER}" opacity=".9" stroke="${LINE}" stroke-width="6" stroke-linejoin="round"/>`)
const puddle = `<path d="M60 470C60 452 120 446 256 446C392 446 452 452 452 470C452 490 392 496 256 496C120 496 60 490 60 470Z" fill="${WATER}" stroke="${LINE}" stroke-width="7"/>`
const zed = (x, y, size, w) => line(`M${x} ${y}H${x + size}L${x} ${y + size}H${x + size}`, w, BLUE)
const anger = line('M404 62Q410 84 390 90', 10, RED) + line('M432 70Q424 90 442 98', 10, RED) + line('M398 122Q416 112 420 130', 10, RED)
// Блёстка: четыре луча
const sparkle = (x, y, size, color = '#ffd54a') => move(x, y, `<path d="M0-30Q4-4 30 0Q4 4 0 30Q-4 4-30 0Q-4-4 0-30Z" fill="${color}" stroke="${LINE}" stroke-width="6" stroke-linejoin="round"/>`, `scale(${size})`)

// ------------------------------------------------------------------ шестнадцать стикеров с манулом

const up = (inner, dy = -8) => move(0, dy, inner)
const STICKERS = {
  hello: move(-20, -8, tailLeft + body + footLeft + head('happy', 'open', { blush: true }) + limb('M336 392C396 396 440 372 456 322') + palm(462, 296, 14) + line('M506 238Q520 260 516 288', 7)),
  love: up(sitting + head('heart', 'w', { blush: true }) + heart(60, 92, 0.9, 8) + heart(452, 74, 1.2, 7)),
  laugh: up(sitting + head('squeezed', 'laugh', { blush: true }) + drop(112, 206, 0.95, 40) + drop(400, 206, 0.95, -40)),
  cry: up(puddle + body + feet + head('sad', 'wail') + streams, -4),
  sleep:
    shape('M66 408C66 330 150 296 262 296C376 296 452 332 452 410C452 456 412 472 260 472C104 472 66 456 66 408Z', FUR) +
    ['M372 322L384 352', 'M404 340L410 370', 'M430 366L426 394'].map((d) => line(d, 11, DARK)).join('') +
    move(-22, 84, head('closed', 'sleep', { blush: true }), 'scale(.98)') +
    tail('M448 436C400 476 330 478 270 468', ['M414 438L424 474', 'M374 450L380 486', 'M334 452L334 490']) +
    zed(384, 146, 34, 13) + zed(430, 66, 50, 17),
  box: move(0, -22, head('grumpy', 'flat')) + box + paw(160, 338, 34) + paw(352, 338, 34),
  angry: up(sitting + head('grumpy', 'flat') + move(16, -30, anger)),
  like: move(-16, -8, tailLeft + body + footLeft + head('wink', 'w', { blush: true }) + limb('M332 396C370 404 400 396 414 376') + thumb),
  hug: up(tailRight + body + head('happy', 'w', { blush: true }) + limb('M184 378C120 382 74 368 56 336') + limb('M328 378C392 382 438 368 456 336') + palm(52, 316, -24) + palm(460, 316, 24)),
  think: move(-10, -8, tailRight + body + footLeft + head('up', 'side') + limb('M336 404C344 390 330 376 308 366') + paw(296, 356, 34) + line('M436 52C436 18 490 18 490 54C490 80 464 78 464 100', 15, BLUE) + oval(464, 128, 10, 10, BLUE)),
  hooray: move(0, 4, tailRight + body + limb('M170 388C106 380 62 340 50 286') + limb('M342 388C406 380 450 340 462 286') + head('happy', 'laugh', { blush: true }) + palm(48, 262, -16) + palm(464, 262, 16) + partyHat) + confetti,
  fish: up(tailRight + body + head('round', 'w', { blush: true }) + fish + paw(212, 462, 34) + paw(318, 452, 34)),
  work: up(head('down', 'side') + laptop + paw(116, 470, 34) + paw(396, 470, 34), -4),
  call: move(-24, -8, tailLeft + body + footLeft + head('wide', 'open') + limb('M336 396C398 404 440 366 448 318') + phone + paw(446, 300, 32) + line('M494 168Q516 186 516 214', 8, BLUE) + line('M502 132Q540 160 540 208', 8, BLUE)),
  shock: up(tailRight + body + head('wide', 'o') + both(limb('M172 404C134 396 112 372 116 346', 46) + paw(118, 322, 35)) + line('M150 84L136 56', 8) + line('M256 78V44', 8) + line('M362 84L376 56', 8)),
  bye: move(10, -8, tailRight + body + head('wink', 'w', { blush: true }) + limb('M336 392C396 396 440 372 452 322') + palm(456, 296, 14) + suitcase + paw(122, 384, 30))
}

// ------------------------------------------------------------------ Буся: фигура баклажаном

// По чему узнают именно Бусю, а не просто кошку. Фигура как баклажан: голова небольшая, а низ широкий и тяжёлый —
// сидит грушей, зад вдвое шире головы. Хвост в поперечных полосках чуть темнее шерсти. Передние лапы ставит как
// бульдог: широко и носками врозь. Взгляд часто насупленный, недовольный или пустой
const b = busya
const B_STRIPE = '#767d8a' // полоски на хвосте
const SKIN = '#f4cdb0' // рука хозяина
const SKIN_SHADE = '#d9a083'
const SLEEVE = '#5f87b8'

// Рисунок, который потом уменьшают, теряет и толщину обводки. Поэтому толщину линий в нём умножаем на keep(s):
// обводка выходит почти той же, что у остального стикера. Тело и лапы Буси — заливка в обводке, а не толстые
// линии, поэтому сами от этого не толстеют
const thicken = (svg, k) => svg.replace(/stroke-width="([\d.]+)"/g, (_, w) => `stroke-width="${Math.round(w * k * 10) / 10}"`)
const keep = (s) => Math.pow(s, -0.7)

// Голова Буси: середина головы (256, 238) встаёт в (x, y). extra — что дорисовать поверх, в координатах головы
const bHead = (x, y, eyes, mouth, { blush = false, angle = 0, size = 0.6, extra = '' } = {}) =>
  move(x, y, thicken(b.head(eyes, mouth, { blush }) + extra, keep(size)), `rotate(${angle}) scale(${size}) translate(-256 -238)`)
// Та же голова со спины: затылок и уши без розового
const BUSYA_EAR_BACK = 'M94 204C82 172 82 138 94 114C100 104 110 102 120 106C150 118 176 130 200 148Z'
const bNape = (x, y, { angle = 0, size = 0.6 } = {}) =>
  move(x, y, thicken(both(shape(BUSYA_EAR_BACK, B_FUR)) + shape(BUSYA_FACE, B_FUR) + line('M196 334Q256 352 316 334', 7, B_SHADE), keep(size)), `rotate(${angle}) scale(${size}) translate(-256 -238)`)
// Голова в середине стикера, над сидящей Бусей
const bFace = (eyes, mouth, opts) => bHead(256, 168, eyes, mouth, opts)

// Прямой отрезок как кубическая кривая: taper и cubic понимают только её
const straight = (x0, y0, x1, y1) => `M${x0} ${y0}C${x0 + (x1 - x0) / 3} ${y0 + (y1 - y0) / 3} ${x0 + (2 * (x1 - x0)) / 3} ${y0 + (2 * (y1 - y0)) / 3} ${x1} ${y1}`
// Лапа — заливка в обводке вдоль кривой d, к концу чуть тоньше
const bLimb = (d, w = 46) => shape(taper(d, w, w * 0.88), B_FUR)
// Ладонь с подушечками, чуть меньше, чем у манула: голова у Буси меньше
const bPalm = (x, y, angle = 0) => move(x, y, b.palm(0, 0, angle), 'scale(.84)')

// Хвост к кончику тоньше, поперёк — полоски чуть темнее шерсти. Обводка ложится поверх полосок
function bTail(d, { w0 = 50, w1 = 28, stripes = [0.3, 0.48, 0.66, 0.84], spike = 0 } = {}) {
  const contour = spike ? bristle(d, w0, w1, spike, true) : taper(d, w0, w1)
  const band = (t) => {
    const [p, q] = [t - 0.045, t + 0.045].map((u) => {
      const { x, y, dx, dy } = cubic(d, u)
      const k = ((w0 + (w1 - w0) * u) / 2 + spike) / Math.hypot(dx, dy)
      return [xy(x - dy * k, y + dx * k), xy(x + dy * k, y - dx * k)]
    })
    return `M${p[0]}L${p[1]}L${q[1]}L${q[0]}Z`
  }
  const id = 'tail' + (bTail.n = (bTail.n || 0) + 1)
  return (
    `<clipPath id="${id}"><path d="${contour}"/></clipPath><path d="${contour}" fill="${B_FUR}"/>` +
    `<path d="${stripes.map(band).join('')}" fill="${B_STRIPE}" clip-path="url(#${id})"/><path d="${contour}" fill="none" ${outline}/>`
  )
}
// Шерсть дыбом: контур вокруг кривой d, как у taper, но край зубцами. both — зубцы с обеих сторон, иначе только сверху
function bristle(d, w0, w1, spike, both = false) {
  const n = 28
  const a = []
  const c = []
  for (let i = 0; i <= n; i++) {
    const { x, y, dx, dy } = cubic(d, i / n)
    const half = (w0 + ((w1 - w0) * i) / n) / 2
    const tooth = i % 2 === 1 && i > 1 && i < n - 1 ? spike : 0
    const kTop = (half + tooth) / Math.hypot(dx, dy)
    const kBottom = (half + (both ? tooth : 0)) / Math.hypot(dx, dy)
    a.push(xy(x - dy * kBottom, y + dx * kBottom))
    c.unshift(xy(x + dy * kTop, y - dx * kTop))
  }
  return `M${a.join('L')}A${w1 / 2} ${w1 / 2} 0 0 0 ${c.join('L')}A${w0 / 2} ${w0 / 2} 0 0 0 ${a[0]}Z`
}

// Сидит грушей: сверху узко, книзу широко и тяжело. Верх спрятан под головой
const B_PEAR = 'M256 196C310 196 346 238 372 292C400 350 460 380 462 430C464 470 436 486 396 486H116C76 486 48 470 50 430C52 380 112 350 140 292C166 238 202 196 256 196Z'
const B_BELLY = `<path d="M256 296C318 296 352 350 354 402C356 452 318 480 256 480C194 480 156 452 158 402C160 350 194 296 256 296Z" fill="${B_LIGHT}"/>`
// Задняя ступня: овал цвета шерсти носком наружу, с пальцами на конце
const hindFoot = (x, y, a) => move(x, y, oval(0, 0, 38, 21, B_FUR, outline) + line('M-24 1V14', 6) + line('M-11 3V16', 6), `rotate(${a})`)
// Бёдра по бокам внизу, большие: на них и держится вся груша; из-под бедра — задняя ступня
const B_HIND = both(hindFoot(58, 468, -40) + oval(120, 420, 74, 66, B_FUR, outline))
// Хвост из-за правого бедра вверх вдоль бока: земли не касается
const B_TAIL = 'M392 440C478 444 506 370 484 300'
const bSeat = (tail = bTail(B_TAIL)) => tail + shape(B_PEAR, B_FUR) + B_HIND + B_BELLY
// Со спины: груша без светлого пуза, по бокам видны бёдра, хвост лежит на полу
const bBack = (tail = bTail('M300 478C380 500 462 484 476 430', { w0: 46, w1: 28 })) =>
  shape(B_PEAR, B_FUR) + both(line('M90 396Q96 452 150 480', 8, B_SHADE)) + line('M256 300Q248 390 256 470', 7, B_SHADE) + tail

// Передняя лапа бульдогом: от груди вниз и врозь, ступня носком наружу. Это левая, правая — отражение.
// Светлые ступни — только у передних лап, задние цвета шерсти и выглядывают из-под бёдер
const bullPaw = (x, y) => move(x, y, oval(0, 0, 44, 29, B_LIGHT, outline) + line('M-42-8H-28', 6) + line('M-42 8H-28', 6), 'rotate(-16)')
const B_LEG = bLimb('M216 318C190 356 176 404 182 446', 56) + bullPaw(172, 460)
const B_LEGS = B_LEG + mirror(B_LEG)

// Фигура целиком, уменьшенная: середина низа (256, 486) встаёт в (x, y)
const bAt = (x, y, s, inner) => move(x, y, thicken(inner, keep(s)), `scale(${s}) translate(-256 -486)`)

// Боковой лайк: кулачок, а из него в сторону торчит один палец — большой (повыше и потолще) или мизинец (пониже и тоньше)
const sideLike = (x, y, pinky = false) => {
  const finger = pinky
    ? move(16, 16, `<rect x="0" y="-10" width="70" height="20" rx="10" fill="${B_LIGHT}" ${outline}/>` + oval(59, 0, 5, 5.5, B_TOE), 'rotate(24)')
    : move(10, -14, `<rect x="0" y="-18" width="62" height="36" rx="18" fill="${B_LIGHT}" ${outline}/>` + oval(46, 0, 8.5, 10, B_TOE), 'rotate(-30)')
  return move(x, y, finger + oval(0, 0, 36, 32, B_LIGHT, outline) + line('M-16 8V27', 6) + line('M2 10V29', 6), 'scale(1.25)')
}

// ------------------------------------------------------------------ вещи для Буси

// Белая раковина на ножке. Чаша — отдельно от переднего края: Бусю кладут между ними
const sinkBack =
  shape('M222 330H290L284 500H228Z', PORCELAIN) +
  shape('M36 226C42 306 140 352 256 352C372 352 470 306 476 226Z', PORCELAIN) +
  line('M84 292Q160 336 256 338', 7, PORCELAIN_SHADE) +
  shape('M36 226A220 86 0 0 1 476 226A220 86 0 0 1 36 226Z', PORCELAIN) +
  `<path d="M76 230A180 62 0 0 1 436 230A180 62 0 0 1 76 230Z" fill="${PORCELAIN_SHADE}" ${outline}/>` +
  // Смеситель на заднем краю: ножка, носик к чаше и рычажок
  oval(334, 160, 34, 12, STEEL, outline) +
  line('M334 156V112Q334 94 316 94H288V114', 38) +
  line('M334 156V112Q334 94 316 94H288V114', 20, STEEL) +
  line('M342 98L388 76', 26) +
  line('M342 98L388 76', 10, STEEL_DARK)
const sinkFront = shape('M36 226A220 86 0 0 0 476 226L436 230A180 62 0 0 1 76 230Z', PORCELAIN)

// Напольные весы: белый квадрат с закруглёнными углами, чуть сверху, две железные площадки и окошко «5.2»
const scales =
  shape('M40 430L52 468Q58 488 82 488H430Q454 488 460 468L472 430Z', '#d3dae1') +
  shape('M100 322Q104 300 128 300H384Q408 300 412 322L470 422Q478 452 448 452H64Q34 452 42 422Z', PORCELAIN) +
  oval(112, 420, 40, 18, STEEL, outline) +
  oval(398, 326, 30, 12, STEEL, outline) +
  `<rect x="214" y="458" width="84" height="24" rx="6" fill="#2f3a44"/>` +
  ['M246 464H234V470H246V476H234', 'M266 464H278V470H266V476H278'].map((d) => line(d, 3.5, '#9fe0c0')).join('') + oval(256, 476, 2.5, 2.5, '#9fe0c0')

// Лапа крупно: подушка ладони и четыре пальца — одним силуэтом с общей обводкой
const TOES = [[136, 178, -26], [206, 116, -9], [306, 116, 9], [376, 178, 26]]
const pawSilhouette = (fill, stroke) =>
  [oval(256, 252, 152, 118, fill, stroke), ...TOES.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="56" fill="${fill}" ${stroke}/>`)].join('')
const bigPaw =
  pawSilhouette(LINE, `stroke="${LINE}" stroke-width="${W * 2}"`) +
  pawSilhouette(B_LIGHT, '') +
  TOES.map(([x, y, angle]) => move(x, y + 8, oval(0, 0, 30, 37, B_TOE, outline), `rotate(${angle})`)).join('') +
  move(256, 268, shape('M0-64C36-64 78-34 90 6C98 34 86 56 66 56C50 56 42 44 32 44C22 44 14 58 0 58C-14 58-22 44-32 44C-42 44-50 56-66 56C-86 56-98 34-90 6C-78-34-36-64 0-64Z', B_PAD), 'scale(.86)') +
  [[170, 132], [256, 102], [342, 132]].map(([x, y]) => line(`M${x - 6} ${y + 20}L${x - 12} ${y - 6}`, 6, B_FUR) + line(`M${x + 6} ${y + 20}L${x + 12} ${y - 6}`, 6, B_FUR)).join('')
// Лапа крупно, уменьшенная: середина (256, 240) встаёт в (x, y)
const bigPawAt = (x, y, s, angle = 0) => move(x, y, thicken(bigPaw, keep(s)), `rotate(${angle}) scale(${s}) translate(-256 -240)`)

// Пушистый плед: овал из полукруглых бугорков
function fluff(cx, cy, rx, ry, n, fill) {
  const at = (i) => {
    const a = (i / n) * 2 * Math.PI
    return Math.round(cx + rx * Math.cos(a)) + ' ' + Math.round(cy + ry * Math.sin(a))
  }
  const bump = Math.round((Math.PI * Math.max(rx, ry)) / n)
  let d = 'M' + at(0)
  for (let i = 1; i <= n; i++) d += `A${bump} ${bump} 0 0 1 ${at(i)}`
  return shape(d + 'Z', fill)
}
const FLEECE = '#f6d5dc'
const FLEECE_SHADE = '#ebbdc7'

// Ночное небо: тёмный круг, месяц и звёзды
const NIGHT = '#27335c'
const nightSky =
  `<circle cx="256" cy="246" r="236" fill="${NIGHT}" ${outline}/>` +
  shape('M404 58C352 70 330 136 362 180C388 214 438 216 466 192C424 198 386 168 386 122C386 94 392 74 404 58Z', '#ffe08a') +
  [[112, 104, 0.5], [196, 52, 0.34], [300, 74, 0.4], [70, 224, 0.32], [456, 290, 0.3]].map(([x, y, s]) => sparkle(x, y, s, '#fff1b8')).join('')

// Бежевое одеяло с тёмными сердечками
const LINEN = '#e8d9bb'
const LINEN_SHADE = '#cdbb98'
const INK = '#3f3b47'
const inkHeart = (x, y, size, angle = 0) => move(x, y, `<path d="${HEART}" fill="${INK}"/>`, `rotate(${angle}) scale(${size})`)

// Ёлочка: три яруса, игрушки, розовая мишура и звезда
const bauble = (x, y, color) => `<circle cx="${x}" cy="${y}" r="17" fill="${color}" stroke="${LINE}" stroke-width="6"/>` + oval(x - 6, y - 6, 5, 5, '#fff', 'opacity=".8"')
const tree =
  shape('M362 404H404V476H362Z', '#8a5a2b') +
  shape('M383 216L262 410Q320 424 383 420Q446 424 504 410Z', '#3f8d50') +
  shape('M383 128L282 292Q330 304 383 300Q436 304 484 292Z', '#4b9c5b') +
  shape('M383 50L306 174Q342 184 383 180Q424 184 460 174Z', '#57ab66') +
  line('M304 252Q344 274 386 258Q428 242 468 262', 10, '#f39ac0') +
  line('M286 372Q336 394 388 376Q440 358 494 382', 10, '#f39ac0') +
  bauble(338, 200, RED) + bauble(424, 212, BLUE) + bauble(352, 318, '#ffd54a') + bauble(446, 330, RED) + bauble(312, 396, BLUE) + bauble(420, 400, '#ffd54a') +
  sparkle(383, 46, 0.85)

// Картонная коробка чуть сверху, Бусе маловата: задний клапан, нутро, боковые клапаны и передняя стенка
const CARD = '#d9a066'
const CARD_DARK = '#c48a4f'
const CARD_IN = '#9a6634'
const boxBack =
  shape('M172 250H340L352 300H160Z', CARD_DARK) +
  shape('M160 300H352L390 344H122Z', CARD_IN) +
  shape('M160 300L122 344L80 318L124 268Z', CARD_DARK) +
  shape('M352 300L390 344L432 318L388 268Z', CARD_DARK)
const boxFront =
  shape('M122 344H390L380 488H132Z', CARD) +
  oval(256, 424, 30, 13, '#5c3a1c', outline) +
  line('M140 370H372', 6, CARD_DARK)

// Стиральная машина спереди: дверца круглая, внутри барабан в дырочках
const DRUM = '#3a4450'
const washer =
  `<rect x="40" y="16" width="432" height="484" rx="44" fill="${PORCELAIN}" ${outline}/>` +
  line('M48 100H464', 6, PORCELAIN_SHADE) +
  oval(108, 58, 24, 24, STEEL, outline) + line('M108 58L120 42', 6) +
  `<rect x="300" y="42" width="120" height="32" rx="8" fill="#2f3a44"/>` +
  oval(214, 58, 10, 10, STEEL_DARK) + oval(246, 58, 10, 10, STEEL_DARK) +
  `<circle cx="256" cy="304" r="180" fill="${STEEL}" ${outline}/>` +
  `<circle cx="256" cy="304" r="144" fill="${DRUM}" ${outline}/>` +
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
    const a = (i / 12) * 2 * Math.PI
    return oval(Math.round(256 + 112 * Math.cos(a)), Math.round(304 + 112 * Math.sin(a)), 6, 6, '#56616e')
  }).join('') +
  '<clipPath id="door"><circle cx="256" cy="304" r="140"/></clipPath>'

// Подушка с красными завитками
const SWIRL = '#d8455a'
const pillow =
  shape('M14 352Q130 322 256 324Q382 322 498 352Q508 424 498 496H14Q4 424 14 352Z', '#f6f0f2') +
  line('M40 470Q60 400 120 410Q164 420 156 456Q148 480 124 472Q108 464 116 446', 8, SWIRL) +
  line('M262 496Q280 430 330 420Q392 410 430 440', 8, SWIRL) +
  line('M330 420Q350 384 396 384', 7, SWIRL) +
  line('M440 380Q474 392 480 430', 7, '#5a4650')
// Коготки: три белых крючка
const claws = (x, y) => [-14, 0, 14].map((dx) => `<path d="M${x + dx - 4} ${y}Q${x + dx - 2} ${y + 14} ${x + dx + 6} ${y + 18}Q${x + dx + 2} ${y + 8} ${x + dx + 4} ${y}Z" fill="#fff" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`).join('')

// Облачко мечты
const cloud = (x, y, s) => move(x, y, shape('M-60 20C-84 20-90-8-70-18C-74-44-40-56-22-40C-14-66 30-68 38-40C62-50 86-24 70-4C88 10 74 30 54 26Z', '#fff'), `scale(${s})`)
// Пых: облачко воздуха, «хмф»
const puff = (x, y, s) => move(x, y, shape('M-30 8C-44 8-46-10-34-14C-34-30-12-34-4-22C4-34 26-30 26-14C38-10 36 8 22 8Z', '#fff'), `scale(${s})`)

// Тень на лбу: голова Буси той же формы, сверху тёмная, к глазам прозрачная
const BROW_SHADE =
  '<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a2030" stop-opacity=".6"/><stop offset=".38" stop-color="#1a2030" stop-opacity=".3"/><stop offset=".62" stop-color="#1a2030" stop-opacity="0"/></linearGradient>' +
  `<path d="${BUSYA_FACE}" fill="url(#shade)"/>`

// Знак вопроса
const question = (x, y) => line(`M${x} ${y}C${x} ${y - 34} ${x + 54} ${y - 34} ${x + 54} ${y + 2}C${x + 54} ${y + 28} ${x + 28} ${y + 26} ${x + 28} ${y + 48}`, 15, BLUE) + oval(x + 28, y + 76, 10, 10, BLUE)
// Звуковые дуги
const waves = (x, y, s = 1, angle = 0) => move(x, y, line('M0-30Q16 0 0 30', 9, BLUE) + line('M24-50Q50 0 24 50', 9, BLUE) + line('M48-70Q84 0 48 70', 9, BLUE), `rotate(${angle}) scale(${s})`)
// Чёрточки движения: шевелится, дрыгает лапой, катается
const jiggle = (x, y, angle = 0, color = LINE) => move(x, y, line('M0-24Q10 0 0 24', 7, color) + line('M18-36Q34 0 18 36', 7, color), `rotate(${angle})`)

// Швабра с верёвочной насадкой и лужица под ней
const MOP_STICK = '#6fb0e0'
const MOP_ROPE = '#ece6d4'
const mop =
  `<path d="M300 486C300 470 340 462 390 462C440 462 480 470 480 486C480 500 440 506 390 506C340 506 300 500 300 486Z" fill="${WATER}" stroke="${LINE}" stroke-width="6"/>` +
  line('M452 36L404 410', 24) + line('M452 36L404 410', 10, MOP_STICK) +
  oval(453, 30, 14, 10, RED, outline) +
  shape('M346 424C350 406 456 404 462 424L486 486Q470 496 450 488Q436 498 418 488Q402 498 386 488Q370 498 352 488Q336 496 322 486Z', MOP_ROPE) +
  ['M366 428L356 484', 'M390 428L388 486', 'M414 428L418 486', 'M438 428L450 484'].map((d) => line(d, 5, '#c9c0a6')).join('') +
  `<rect x="372" y="398" width="66" height="30" rx="8" fill="${RED}" ${outline}/>`
// Муха и её петляющий путь
const fly =
  `<path d="M300 126C268 76 330 34 366 66C386 84 372 108 394 100" fill="none" stroke="${LINE}" stroke-width="5" stroke-dasharray="1 13" stroke-linecap="round"/>` +
  oval(404, 74, 15, 10, '#e3f2fb', outline + ' transform="rotate(-30 404 74)"') +
  oval(426, 74, 15, 10, '#e3f2fb', outline + ' transform="rotate(30 426 74)"') +
  oval(415, 94, 13, 11, LINE)
// Хмурая тучка над головой
const storm =
  shape('M196 72C174 72 168 46 188 38C186 14 216 4 230 20C240 0 274 0 282 20C298 6 328 16 322 40C342 44 340 72 316 72Z', '#626a78') +
  line('M246 80L236 100L252 100L240 124', 7, '#ffd54a')

// Рука хозяина тыльной стороной к нам: кончики пальцев у (0, 0), запястье и рукав уходят вверх. angle — поворот
const hand = (x, y, angle = 0) =>
  move(x, y,
    shape('M-48-150H48V-300H-48Z', SLEEVE) +
    shape('M-52-84C-72-76-78-50-66-34C-58-26-48-32-48-44Z', SKIN) +
    [[-36, -12], [-12, 0], [12, -4], [36, -16]].map(([fx, tip]) => shape(`M${fx - 11}-70V${tip}A11 11 0 0 0 ${fx + 11} ${tip}V-70Z`, SKIN)).join('') +
    shape('M-50-56C-56-110-42-160 0-160C42-160 56-110 50-56C40-40-40-40-50-56Z', SKIN) +
    shape('M-48-150H48V-178H-48Z', '#4a6f9c'),
  `rotate(${angle})`)
// Рука, которая держит под мышку: кисть сбоку, пальцы обхватывают грудь. Левая, правая — отражение
const holdHand =
  shape('M-20 196L58 182L70 262L-20 282Z', SLEEVE) +
  shape('M56 184C100 168 150 168 184 182C206 192 210 220 196 236C176 254 126 258 72 262Z', SKIN) +
  line('M150 176Q178 188 180 214', 5, SKIN_SHADE) +
  line('M122 176Q150 190 150 220', 5, SKIN_SHADE)

// Кровать сбоку: матрас в простыне, рама на ножках. Слева край на x
const bedSide = (x, y) =>
  shape(`M${x} ${y}H520V${y + 96}H${x}Z`, '#eef2f7') +
  line(`M${x + 10} ${y + 30}H520`, 6, '#cfd9e4') +
  shape(`M${x - 8} ${y + 96}H520V${y + 140}H${x - 8}Z`, '#a8774f') +
  shape(`M${x + 6} ${y + 140}H${x + 40}V${y + 176}H${x + 6}Z`, '#8a5a2b')

// Шкаф с зеркалом на дверце: дверца, зеркало, ручка. Зеркало же служит рамкой отражения (clipPath)
const WOOD = '#c99a6a'
const GLASS = '#d4ebf6'
const wardrobe =
  `<rect x="52" y="10" width="408" height="496" rx="16" fill="${WOOD}" ${outline}/>` +
  `<rect x="96" y="44" width="300" height="420" rx="12" fill="${GLASS}" ${outline}/>` +
  oval(428, 254, 10, 30, '#8a5a2b', outline) +
  '<clipPath id="glass"><rect x="100" y="48" width="292" height="412" rx="10"/></clipPath>'
const shine = line('M124 140L190 74', 10, '#fff') + line('M128 196L230 94', 8, '#fff')

// Напольное зеркало на ножках: деревянная рамка и стекло, в нём clipPath для отражения
const standMirror =
  line('M392 470L410 420', 14, '#8a5a2b') + line('M472 470L452 420', 14, '#8a5a2b') +
  oval(432, 234, 74, 204, WOOD, outline) +
  oval(432, 234, 56, 186, GLASS, outline) +
  '<clipPath id="mirror"><ellipse cx="432" cy="234" rx="52" ry="182"/></clipPath>'

// Буся мостиком сбоку: спина выгнута дугой, шерсть дыбом, хвост трубой, лапы прямые, на цыпочках
// Зад, как всегда, толще: дуга к хвосту шире, чем к голове
const ARCH = 'M106 306C106 146 276 146 284 300'
const archCat = (eyes, mouth) =>
  bTail('M96 262C58 214 58 150 88 100', { w0: 52, w1: 40, spike: 7, stripes: [0.25, 0.45, 0.65, 0.85] }) +
  // Задние лапы цвета шерсти, передние светлые; все чуть врозь, на цыпочках
  [[86, 70, B_FUR], [126, 116, B_FUR], [266, 276, B_LIGHT], [298, 316, B_LIGHT]].map(([x0, x1, foot]) => bLimb(straight(x0, 300, x1, 452), 40) + oval(x1, 460, 22, 13, foot, outline)).join('') +
  shape(bristle(ARCH, 124, 86, 15), B_FUR) +
  bHead(300, 246, eyes, mouth, { size: 0.56, angle: 8 })

// ------------------------------------------------------------------ стикеры с Бусей

const BUSYA_STICKERS = {
  'busya-hello': up(bSeat() + B_LEG + bLimb('M306 302C356 300 404 268 424 216', 44) + bFace('happy', 'open', { blush: true }) + bPalm(430, 196, 14) + line('M484 146Q500 170 496 200', 7)),
  'busya-love': up(bSeat() + B_LEGS + bFace('heart', 'w', { blush: true }) + heart(96, 112, 0.8, 8) + heart(420, 82, 1.1, 7)),
  'busya-laugh': up(bSeat() + B_LEGS + bFace('squeezed', 'laugh', { blush: true }) + drop(126, 150, 0.8, 40) + drop(386, 150, 0.8, -40)),
  'busya-cry': up(puddle + bSeat() + B_LEGS + bFace('sad', 'wail', { extra: streams }), -4),
  // Спит на боку калачиком: голова маленькая слева, зад горой справа, хвост обвил низ
  'busya-sleep':
    shape('M58 432C58 380 100 350 168 342C214 300 290 268 364 280C436 292 470 352 468 414C466 466 426 486 346 486H118C80 486 58 466 58 432Z', B_FUR) +
    line('M390 300Q438 334 442 396', 8, B_SHADE) +
    b.paw(214, 460, 26) +
    bTail('M462 444C432 496 320 502 236 484', { w0: 44, w1: 26 }) +
    bHead(150, 386, 'closed', 'sleep', { blush: true, angle: -10, size: 0.62 }) +
    zed(244, 204, 34, 13) + zed(290, 122, 50, 17),
  'busya-angry': up(bSeat() + B_LEGS + bFace('grumpy', 'grump') + move(-40, 14, anger)),
  // Боковой лайк: лапа в сторону, большой палец вбок. Хвост слева, чтобы не мешал пальцу
  'busya-like': up(bSeat(mirror(bTail(B_TAIL))) + B_LEG + bLimb('M304 304C346 314 380 308 398 286', 44) + bFace('squint', 'small', { blush: true }) + sideLike(400, 270)),
  // Обнимает, но с видом «так уж и быть»
  'busya-hug': up(bSeat() + bLimb('M208 306C156 322 104 320 76 296', 44) + bLimb('M304 306C356 322 408 320 436 296', 44) + bFace('grumpy', 'w', { blush: true }) + bPalm(66, 282, -30) + bPalm(446, 282, 30) + heart(256, 50, 0.6, 9)),
  'busya-think': up(bSeat() + B_LEG + bFace('up', 'side') + bLimb('M308 306C352 298 338 266 300 256', 40) + b.paw(292, 252, 28) + question(390, 52)),
  'busya-hooray': move(0, 4, bSeat() + bLimb('M206 302C160 290 122 246 110 190', 44) + bLimb('M306 302C352 290 390 246 402 190', 44) + bFace('happy', 'laugh', { blush: true, extra: partyHat }) + bPalm(106, 172, -16) + bPalm(406, 172, 16)) + confetti,
  'busya-shock': up(bSeat() + bFace('wide', 'o', { extra: line('M150 72L136 44', 8) + line('M256 70V36', 8) + line('M362 72L376 44', 8) }) + both(bLimb('M208 304C178 298 164 272 166 244', 40) + b.paw(168, 232, 28))),
  'busya-bye': move(30, -8, bSeat() + bLimb('M306 302C352 300 394 270 412 220', 44) + bFace('wink', 'w', { blush: true }) + bPalm(418, 200, 14) + line('M470 150Q486 172 482 202', 7)) + move(-44, -8, suitcase) + move(30, -8, bLimb('M206 300C164 318 120 340 98 360', 44)) + b.paw(124, 350, 30),

  // Лежит в раковине: зад горой над краем, голова свесилась через край, лапы рядом, хвост через край
  'busya-sink':
    sinkBack +
    shape('M78 236C78 150 164 98 264 100C366 102 436 154 436 236Z', B_FUR) +
    line('M328 116Q390 150 396 226', 8, B_SHADE) +
    sinkFront +
    bTail('M428 192C482 210 500 262 488 318', { w0: 42, w1: 26 }) +
    b.paw(286, 312, 26) + b.paw(336, 304, 26) +
    bHead(184, 300, 'blank', 'small', { angle: -36, size: 0.6 }),
  // На спине, пузо кверху, лапы вверх, довольная
  'busya-belly':
    shape('M30 372Q36 344 66 342H446Q476 344 482 372L494 446Q498 474 468 474H44Q14 474 18 446Z', CUSHION) +
    [[70, 420], [130, 372], [380, 368], [452, 432], [250, 454]].map(([x, y]) => oval(x, y, 5, 5, CUSHION_DOT)).join('') +
    bTail('M440 372C486 390 498 430 476 458', { w0: 40, w1: 26 }) +
    bLimb('M388 300C400 250 400 200 386 160', 48) +
    bLimb('M434 318C454 272 460 228 450 188', 46) +
    shape('M150 330C150 262 220 226 300 222C394 218 462 262 462 330C462 392 404 412 306 412C220 412 150 394 150 330Z', B_FUR) +
    `<path d="M216 302C220 262 272 248 318 250C372 252 414 274 412 310C410 346 366 366 308 366C252 366 212 342 216 302Z" fill="${B_LIGHT}"/>` +
    bPalm(384, 144, -14) + bPalm(450, 170, 16) +
    bLimb('M226 272C210 238 214 208 236 190', 38) + bLimb('M268 258C262 224 272 198 294 184', 38) +
    b.paw(240, 184, 24) + b.paw(298, 176, 24) +
    bHead(136, 300, 'happy', 'w', { blush: true, angle: -50, size: 0.62 }) +
    heart(184, 86, 0.6, 9) + heart(110, 140, 0.42, 11),
  // Сидит и важно протягивает лапу к нам: подушечки крупно
  'busya-paw':
    up(bSeat() + B_LEG + bFace('serious', 'small') + bLimb('M306 302C320 330 322 352 318 372', 50) + bigPawAt(318, 384, 0.36)) +
    sparkle(80, 120, 0.7) + sparkle(452, 150, 0.6) + sparkle(430, 60, 0.45),
  // Буханкой на весах: голова маленькая спереди, зад горой
  'busya-loaf':
    scales +
    bTail('M392 290C434 262 452 220 432 184', { w0: 44, w1: 28 }) +
    shape('M100 400C100 344 140 312 200 306C250 252 340 236 396 278C440 312 432 404 420 422C410 440 380 442 330 442H150C116 442 100 428 100 400Z', B_FUR) +
    line('M352 268Q404 296 410 372', 8, B_SHADE) +
    bHead(170, 340, 'squint', 'w', { size: 0.62 }),

  // Лежит, лапкой прижала нос, глаза в сторону, щёки порозовели
  'busya-shy':
    bTail('M440 456C492 440 506 396 490 352', { w0: 44, w1: 26 }) +
    shape('M60 430C60 368 116 336 188 334C240 290 318 262 392 276C456 290 474 360 466 420C460 468 420 484 332 484H120C80 484 60 466 60 430Z', B_FUR) +
    line('M406 292Q450 330 452 392', 8, B_SHADE) +
    bHead(204, 318, 'shy', 'small', { blush: true, size: 0.72, extra: both(['M144 308L154 292', 'M160 310L170 294', 'M176 308L186 292'].map((d) => line(d, 4, '#d9707a')).join('')) }) +
    bLimb('M190 452C184 420 196 384 218 362', 40) +
    move(226, 350, b.paw(0, 0, 28), 'rotate(165)'),
  // Лежит и закрыла мордочку лапой: подглядывает одним глазом
  'busya-peek':
    bTail('M440 456C492 440 506 396 490 352', { w0: 44, w1: 26 }) +
    shape('M60 430C60 368 116 336 188 334C240 290 318 262 392 276C456 290 474 360 466 420C460 468 420 484 332 484H120C80 484 60 466 60 430Z', B_FUR) +
    line('M406 292Q450 330 452 392', 8, B_SHADE) +
    bHead(212, 312, 'big', 'small', { angle: -12, size: 0.74 }) +
    bLimb('M300 450C292 390 240 330 186 300', 50) +
    move(166, 290, b.paw(0, 0, 50), 'rotate(150)'),
  // Сидит ровно и слушает: лапы вместе, взгляд серьёзный
  'busya-listen': up(bSeat() + both(bLimb(straight(228, 316, 226, 446), 50) + b.paw(224, 462, 31)) + bFace('serious', 'small') + waves(388, 168) + mirror(waves(388, 168))),
  // Ночью: лежит, зрачки во весь глаз
  'busya-night':
    nightSky +
    bTail('M398 300C440 270 452 230 436 196', { w0: 40, w1: 26 }) +
    shape('M64 440C64 386 116 356 184 354C240 306 318 282 390 296C450 308 466 370 460 428C456 470 418 484 332 484H120C82 484 64 470 64 440Z', B_FUR) +
    line('M404 312Q444 346 446 404', 8, B_SHADE) +
    bHead(200, 334, 'night', 'small', { angle: -14, size: 0.74 }) +
    b.paw(190, 462, 28) + b.paw(250, 466, 28),
  // Под одеялом: под ним горой зад, снаружи голова, лапа и полосатый хвост
  'busya-blanket':
    bHead(356, 276, 'sleepy', 'small', { angle: 18, size: 0.66 }) +
    shape('M16 470C16 330 50 214 160 194C250 178 302 230 314 290C322 336 340 368 372 384C412 402 462 404 496 410V490Q496 500 486 500H26Q16 500 16 490Z', LINEN) +
    line('M60 330Q150 290 250 330', 7, LINEN_SHADE) +
    line('M40 420Q150 392 270 432', 7, LINEN_SHADE) +
    [[100, 256, -10], [196, 248, 14], [60, 370, 6], [160, 350, -18], [250, 380, 10], [116, 460, -8], [230, 474, 16], [340, 452, -4], [440, 466, 8]].map(([x, y, a]) => inkHeart(x, y, 0.42, a)).join('') +
    bLimb('M318 380C350 404 380 420 406 428', 40) +
    b.paw(414, 432, 28) +
    zed(446, 94, 34, 13),
  // У ёлки: сидит и смотрит на игрушки. Хвост слева, чтобы не лез на ёлку
  'busya-tree': tree + bAt(156, 482, 0.6, bSeat(mirror(bTail(B_TAIL))) + B_LEGS + bFace('curious', 'small', { blush: true })),
  // Сидит в коробке, которая ей мала: бёдра свисают через стенки
  'busya-box': boxBack + shape(B_PEAR, B_FUR) + B_BELLY + boxFront + both(oval(120, 420, 74, 66, B_FUR, outline)) + mirror(bTail('M120 380C60 360 40 300 60 250', { w0: 44, w1: 26 })) + b.paw(214, 344, 28) + b.paw(298, 344, 28) + bFace('squint', 'small'),
  // Спит и тянет лапку к нам: видны подушечки
  'busya-beans':
    fluff(256, 290, 236, 196, 22, FLEECE) +
    bTail('M430 380C482 366 492 316 466 282', { w0: 38, w1: 24 }) +
    shape('M176 340C176 282 230 254 292 252C384 248 452 290 452 350C452 404 396 424 316 424C236 424 176 400 176 340Z', B_FUR) +
    line('M398 268Q440 300 442 354', 7, B_SHADE) +
    bHead(272, 232, 'closed', 'sleep', { angle: 14, size: 0.6, blush: true }) +
    bLimb('M300 390C250 404 206 400 176 386', 52) +
    bigPawAt(150, 372, 0.5, -20),
  // Крошкой спит, свернувшись в розовом пледе
  'busya-kitten':
    fluff(256, 282, 236, 196, 24, FLEECE) +
    oval(256, 300, 176, 120, FLEECE_SHADE) +
    shape('M140 336C140 280 196 250 262 248C350 246 404 282 404 338C404 384 352 400 276 400C196 400 140 384 140 336Z', B_FUR) +
    bTail('M392 366C424 394 384 418 326 410', { w0: 30, w1: 20, stripes: [0.3, 0.55, 0.8] }) +
    bHead(212, 300, 'closed', 'sleep', { angle: -12, size: 0.54, blush: true }) +
    b.paw(204, 372, 20) + b.paw(252, 376, 20) +
    fluff(256, 440, 236, 64, 18, FLEECE) +
    zed(380, 112, 30, 11) + zed(420, 56, 42, 14),
  // Крадётся через подушку: голова и лапы низко, коготки на краю, а зад кверху, хвост трубой
  'busya-sneak':
    bTail('M424 196C474 164 488 104 458 62', { w0: 46, w1: 28 }) +
    shape('M196 340C196 236 276 160 368 164C452 168 496 244 482 340Z', B_FUR) +
    line('M408 182Q458 220 462 300', 8, B_SHADE) +
    shape('M70 344C78 290 136 262 206 262C266 262 306 296 312 344Z', B_FUR) +
    bHead(190, 266, 'big', 'small', { size: 0.66 }) +
    pillow +
    b.paw(150, 344, 34) + claws(150, 366) + b.paw(240, 346, 34) + claws(240, 368),
  // Голова запрокинута, смотрит вверх и в сторону: мечтает
  'busya-dream':
    up(bSeat() + B_LEGS + bHead(246, 170, 'dreamy', 'sleep', { angle: 12, blush: true })) +
    oval(372, 108, 9, 9, '#fff', outline) + oval(398, 78, 13, 13, '#fff', outline) + cloud(442, 44, 0.8) +
    sparkle(90, 80, 0.5) + sparkle(470, 170, 0.4),
  // На спине, глаза закрыты, подбородок кверху, передние лапки поджаты: блаженство
  'busya-bliss':
    bTail('M432 452C472 482 500 456 500 414', { w0: 40, w1: 26 }) +
    shape('M140 290C180 236 300 236 384 282C460 322 494 402 472 452C452 496 360 500 276 472C180 440 110 372 140 290Z', B_FUR) +
    `<path d="M230 316C260 296 330 302 382 336C424 364 436 420 404 442C370 462 300 448 256 420C212 392 198 340 230 316Z" fill="${B_LIGHT}"/>` +
    bHead(194, 220, 'closed', 'w', { angle: -28, size: 0.66, blush: true }) +
    bLimb('M270 300C292 276 316 266 340 270', 36) + move(348, 282, b.paw(0, 0, 25), 'rotate(-30)') +
    bLimb('M302 340C328 318 354 312 378 318', 36) + move(386, 330, b.paw(0, 0, 25), 'rotate(-20)') +
    sparkle(420, 90, 0.6) + sparkle(470, 150, 0.4) + sparkle(60, 70, 0.4),
  // В барабане стиральной машины: зад занял весь барабан, лапы на краю дверцы
  'busya-washer':
    washer +
    '<g clip-path="url(#door)">' +
    bAt(256, 540, 0.9, shape(B_PEAR, B_FUR) + B_HIND + B_BELLY) +
    bHead(256, 254, 'round', 'small', { size: 0.46 }) +
    '</g>' +
    b.paw(222, 446, 24) + b.paw(290, 446, 24),
  // Крупно, кончик языка наружу и пустой взгляд
  'busya-blep':
    shape('M148 330C96 380 62 440 54 512H458C450 440 416 380 364 330Z', B_FUR) +
    `<path d="M256 384C328 384 368 432 372 512H140C144 432 184 384 256 384Z" fill="${B_LIGHT}"/>` +
    bHead(256, 222, 'blank', 'blep', { size: 0.86 }),
  // Повернулась задом и смотрит через плечо исподлобья: обиделась
  'busya-offended':
    bBack() + bHead(300, 180, 'sidelong', 'pout', { angle: 10, size: 0.62, blush: true }) + puff(424, 196, 1) + puff(462, 148, 0.6),
  // Пригнулась, зад и хвост подняты, глаза сузились: подозревает
  'busya-suspect':
    bTail('M434 176C470 136 474 84 446 54', { w0: 40, w1: 26 }) +
    shape('M190 300C196 196 284 136 372 140C452 146 500 214 488 300Z', B_FUR) +
    line('M410 160Q456 196 460 270', 8, B_SHADE) +
    shape('M30 500C30 400 60 330 130 300C180 280 330 280 382 300C452 330 482 400 482 500Z', B_FUR) +
    bHead(256, 304, 'suspect', 'side', { size: 0.86, extra: BROW_SHADE + sparkle(220, 211, 0.26, '#fff') + sparkle(354, 211, 0.26, '#fff') }),

  // С 0.17.0: её привычки
  // Сидит возле швабры с пустым взглядом
  'busya-mop': mop + bAt(196, 490, 0.8, bSeat(mirror(bTail(B_TAIL))) + B_LEGS + bHead(256, 168, 'blank', 'dumb', { angle: 6 })),
  // Тупит: пустой взгляд, рот приоткрыт набок, мимо летает муха
  'busya-dumb': up(bSeat() + B_LEGS + bHead(256, 168, 'blank', 'dumb', { angle: 8 }) + fly),
  // Насупилась: брови к носу, губы надуты, над головой тучка
  'busya-frown': up(bSeat() + B_LEGS + bFace('frown', 'pout') + storm),
  // Недовольна: уголки рта вниз, хвост хлещет
  'busya-grumpy': up(bSeat(bTail('M392 440C480 430 502 340 456 290')) + B_LEGS + bFace('grumpy', 'grump') + jiggle(470, 270, -40) + puff(120, 100, 0.8)),
  // Бульдог: стоит, передние лапы широко и носками врозь, голова низко, за ней — широкий зад
  'busya-bulldog':
    bTail('M330 260C360 200 400 160 440 140', { w0: 46, w1: 28 }) +
    shape('M44 392C44 300 140 246 256 246C372 246 468 300 468 392C468 446 446 480 412 486H100C66 480 44 446 44 392Z', B_FUR) +
    both(line('M72 340Q60 400 84 456', 8, B_SHADE)) +
    both(hindFoot(70, 472, -30)) +
    shape('M150 330C150 280 196 256 256 256C316 256 362 280 362 330C362 400 320 440 256 440C192 440 150 400 150 330Z', B_FUR) +
    `<path d="M256 330C296 330 318 366 318 396C318 426 292 438 256 438C220 438 194 426 194 396C194 366 216 330 256 330Z" fill="${B_LIGHT}"/>` +
    both(bLimb('M188 340C156 376 138 420 136 448', 58) + bullPaw(124, 460)) +
    bHead(256, 262, 'frown', 'flat', { size: 0.62 }),
  // Не даётся на руки: висит под мышками грушей, задние лапы болтаются, вырывается
  'busya-nohold':
    bTail('M256 420C266 450 256 476 236 492', { w0: 38, w1: 24, stripes: [0.35, 0.65] }) +
    both(bLimb('M190 410C184 432 182 450 184 468', 44) + oval(184, 474, 26, 16, B_FUR, outline)) +
    shape('M256 150C302 150 330 186 344 236C364 306 424 340 424 392C424 436 372 456 256 456C140 456 88 436 88 392C88 340 148 306 168 236C182 186 210 150 256 150Z', B_FUR) +
    `<path d="M256 270C312 270 344 320 346 370C348 418 312 444 256 444C200 444 164 418 166 370C168 320 200 270 256 270Z" fill="${B_LIGHT}"/>` +
    both(bLimb('M196 214C160 206 126 184 106 154', 40) + b.paw(98, 142, 26)) +
    both(holdHand) +
    bHead(256, 108, 'grumpy', 'grump', { size: 0.58 }) +
    jiggle(52, 380, 180) + mirror(jiggle(52, 380, 180)),
  // Валяется на спине на коврике и катается с боку на бок: голова вверх ногами, лапы поджаты
  'busya-roll':
    oval(256, 432, 240, 62, '#e7b9a4', outline) + oval(256, 432, 200, 42, 'none', `stroke="#d69a82" stroke-width="7"`) +
    bTail('M446 404C488 398 506 364 494 328', { w0: 40, w1: 26 }) +
    bLimb('M374 346C390 296 394 256 382 220', 46) + bLimb('M418 360C442 314 454 276 446 240', 44) +
    shape('M146 388C146 330 210 298 282 296C374 292 456 326 456 388C456 436 396 452 304 452C212 452 146 436 146 388Z', B_FUR) +
    `<path d="M210 352C220 322 270 312 316 314C372 316 418 330 416 360C414 384 370 394 316 394C256 394 204 380 210 352Z" fill="${B_LIGHT}"/>` +
    bPalm(380, 204, -10) + bPalm(446, 226, 14) +
    bLimb('M226 324C212 290 218 262 242 246', 36) + b.paw(246, 240, 24) +
    bLimb('M268 314C262 280 274 254 298 240', 36) + b.paw(304, 234, 24) +
    bHead(116, 386, 'big', 'w', { angle: 180, size: 0.62, blush: true }) +
    jiggle(30, 300, 180, BLUE) + jiggle(490, 160, 0, BLUE),
  // Лежит на коврике и цепляется за него когтями: коврик собрался складками
  'busya-claws':
    shape('M-10 400H522V506H-10Z', '#cf8a76') + line('M-10 436H522', 7, '#b8705d') + line('M-10 472H522', 7, '#b8705d') +
    bTail('M452 412C496 398 506 350 482 316', { w0: 42, w1: 26 }) +
    shape('M150 404C150 346 210 306 290 302C380 296 462 334 468 404C472 452 424 470 330 470H204C170 470 150 444 150 404Z', B_FUR) +
    line('M392 318Q440 350 444 404', 8, B_SHADE) +
    bLimb('M214 404C168 410 128 408 98 398', 40) + move(86, 398, b.paw(0, 0, 28), 'rotate(90)') + move(68, 404, claws(0, 0), 'rotate(90) scale(1.5)') +
    bLimb('M236 440C186 452 146 454 116 448', 40) + move(104, 448, b.paw(0, 0, 28), 'rotate(90)') + move(86, 454, claws(0, 0), 'rotate(90) scale(1.5)') +
    line('M24 414Q44 426 34 444', 7, '#8f4f40') + line('M14 446Q36 458 26 478', 7, '#8f4f40') + line('M40 470Q58 480 50 498', 7, '#8f4f40') +
    bHead(198, 330, 'squint', 'small', { size: 0.64, blush: true }),
  // Лайк мизинцем: лапа в сторону, мизинец вбок и вниз. Хвост слева, чтобы не мешал пальцу
  'busya-pinky': up(bSeat(mirror(bTail(B_TAIL))) + B_LEG + bLimb('M304 304C346 314 380 308 398 286', 44) + bFace('serious', 'w', { blush: true }) + sideLike(400, 270, true)),
  // Чешут пузо: лежит на спине, хозяин чешет, задняя лапа дрыгается от удовольствия
  'busya-scratch':
    bTail('M434 420C480 430 500 400 494 364', { w0: 40, w1: 26 }) +
    bLimb('M404 340C424 300 434 260 424 222', 44) +
    shape('M90 380C90 320 160 290 240 288C340 284 440 320 444 380C448 440 390 466 290 466C180 466 90 440 90 380Z', B_FUR) +
    `<path d="M178 352C188 318 248 308 300 310C360 312 410 332 408 364C406 394 360 406 300 406C240 406 170 388 178 352Z" fill="${B_LIGHT}"/>` +
    bPalm(424, 206, 10) + jiggle(470, 206, 0) +
    bLimb('M186 330C172 296 178 268 202 250', 34) + b.paw(206, 246, 22) +
    bLimb('M222 318C214 284 224 258 248 244', 34) + b.paw(254, 240, 22) +
    bHead(110, 352, 'closed', 'open', { angle: -40, size: 0.62, blush: true }) +
    hand(300, 346, 40) +
    jiggle(244, 352, 180) + jiggle(340, 382, 20) +
    heart(160, 150, 0.6, 9) + heart(100, 206, 0.42, 11),
  // Пугается зеркала: мостиком, шерсть дыбом, в зеркале — она же
  'busya-mirror':
    standMirror +
    `<g clip-path="url(#mirror)"><g opacity=".55">${move(764, 0, archCat('wide', 'o'), 'scale(-1 1)')}</g></g>` +
    line('M436 60L384 140', 9, '#fff') +
    archCat('wide', 'o') +
    line('M300 112L290 84', 8) + line('M330 106L344 80', 8) + line('M260 126L240 104', 8),
  // Ждёт, когда встанут: сидит спиной к нам у шкафа и смотрит на хозяина через зеркало на дверце
  'busya-wait':
    wardrobe +
    `<g clip-path="url(#glass)">${bAt(316, 430, 0.6, bSeat(mirror(bTail(B_TAIL))) + B_LEGS + bFace('serious', 'small'))}<rect x="96" y="44" width="300" height="420" fill="#fff" opacity=".18"/>${shine}</g>` +
    bAt(186, 514, 0.72, bBack() + bNape(256, 172)),
  // Будит мяуканием: сидит у кровати и орёт на хозяина
  'busya-meow':
    bedSide(270, 312) +
    shape('M410 280C420 252 470 244 520 250V312H414Z', '#f6f0f2') +
    oval(462, 270, 30, 30, SKIN, outline) +
    shape('M430 266C428 232 470 220 494 238C500 246 498 258 490 262C470 250 450 254 430 266Z', '#6b4a33') +
    line('M446 278Q454 284 462 278', 5) +
    shape('M262 318C280 262 340 246 400 256C450 264 474 290 484 318Z', '#7fa7d6') +
    zed(472, 176, 28, 10) + zed(500, 130, 20, 8) +
    waves(332, 206, 0.9, 0) +
    bAt(170, 492, 0.78, bSeat(mirror(bTail(B_TAIL))) + B_LEGS + bHead(262, 172, 'grumpy', 'meow', { angle: 10 })),
  // Будит когтем: встала на задние лапы у кровати и скребёт простыню
  'busya-bed':
    bedSide(268, 236) +
    shape('M262 240C300 214 420 206 520 214V250H262Z', '#7fa7d6') +
    bTail('M70 440C20 420 14 360 40 324', { w0: 44, w1: 28 }) +
    shape('M164 150C210 150 236 190 248 246C266 320 300 360 300 420C300 470 260 490 210 490H112C64 490 30 470 30 420C30 360 66 320 82 246C94 190 118 150 164 150Z', B_FUR) +
    `<path d="M168 250C218 250 246 300 248 350C250 400 218 430 168 430C118 430 92 400 94 350C96 300 118 250 168 250Z" fill="${B_LIGHT}"/>` +
    hindFoot(56, 478, -30) + move(330, 0, hindFoot(56, 478, -30), 'scale(-1 1)') +
    bLimb('M210 226C240 222 268 228 290 238', 40) + b.paw(298, 240, 24) + claws(298, 252) +
    bLimb('M222 262C256 270 280 286 298 300', 40) + b.paw(306, 306, 26) + claws(306, 322) +
    ['M296 344L286 392', 'M310 346L304 396', 'M324 344L322 392'].map((d) => line(d, 5, '#9fb0c2')).join('') +
    bHead(160, 152, 'frown', 'flat', { size: 0.58 })
}

// ------------------------------------------------------------------ шесть реакций

// Реакция стоит под сообщением в 32 точки, и её должно быть видно и тем, кто плохо видит. Голова стикеров для
// этого не годится: широкая и плоская, в маленьком квадрате она занимает полоску посередине, а тонкие линии
// сливаются. Здесь голова круглее и во весь квадрат, обводка такая же толстая, как у значка в трее, мелочей нет —
// от манула только низкие уши по бокам, клочья шерсти на щеках и пятнышки на лбу. Всё, что держит чувство:
// глаза, рот, палец, сердце, слёзы, лапки, — крупно
const R_LINE = 26 // обводка головы
const rLine = (d, w = 24, color = LINE) => line(d, w, color)
const rShape = (d, fill, w = R_LINE) => `<path d="${d}" fill="${fill}" stroke="${LINE}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const R_EYE_Y = 258
const R_EYES = [172, 340]
const rOpen = (x, r = 54, pupil = 24) =>
  `<circle cx="${x}" cy="${R_EYE_Y}" r="${r}" fill="${IRIS}" stroke="${LINE}" stroke-width="18"/><circle cx="${x}" cy="${R_EYE_Y + 3}" r="${pupil}" fill="${LINE}"/>`
const R_EYE = {
  // Подмигивает: левый глаз дугой, правый открыт
  wink: rLine(`M${R_EYES[0] - 50} ${R_EYE_Y + 16}Q${R_EYES[0]} ${R_EYE_Y - 46} ${R_EYES[0] + 50} ${R_EYE_Y + 16}`, 28) + rOpen(R_EYES[1]),
  heart: R_EYES.map((x) => heart(x, R_EYE_Y - 2, 2.15, 9)).join(''),
  // Зажмурился от смеха: > <
  squeezed: rLine('M122 214L208 258L122 302', 28) + rLine('M390 214L304 258L390 302', 28),
  // Во все глаза: зрачки маленькие
  wide: R_EYES.map((x) => rOpen(x, 60, 15)).join(''),
  // Брови домиком
  sad: R_EYES.map((x) => rOpen(x, 50, 24)).join('') + rLine('M104 214L214 180') + rLine('M408 214L298 180'),
  closed: R_EYES.map((x) => rLine(`M${x - 52} ${R_EYE_Y - 10}Q${x} ${R_EYE_Y + 42} ${x + 52} ${R_EYE_Y - 10}`, 28)).join('')
}
const R_MOUTH = {
  w: rLine('M256 356Q254 392 224 392Q204 392 194 372', 22) + rLine('M256 356Q258 392 288 392Q308 392 318 372', 22),
  laugh: rShape('M184 362Q256 386 328 362Q330 452 256 452Q182 452 184 362Z', '#8c2f39', 20) + `<path d="M216 432Q256 404 296 432Q280 446 256 446Q232 446 216 432Z" fill="${PINK}"/>`,
  o: `<ellipse cx="256" cy="404" rx="30" ry="38" fill="#8c2f39" stroke="${LINE}" stroke-width="20"/>`,
  wail: rShape('M204 446Q206 384 256 384Q306 384 308 446Q282 428 256 428Q230 428 204 446Z', '#8c2f39', 20)
}
const rHead = (eyes, mouth) =>
  both(rShape('M112 156C82 128 42 128 20 150C20 184 52 212 96 220Z', EAR)) +
  rShape('M256 96C360 96 440 130 456 220C466 270 462 300 454 320L488 340L456 356L472 386L436 392C404 446 336 476 256 476C176 476 108 446 76 392L40 386L56 356L24 340L58 320C50 300 46 270 56 220C72 130 152 96 256 96Z', FUR) +
  [[208, 142], [256, 130], [304, 142]].map(([x, y]) => oval(x, y, 18, 18, DARK)).join('') +
  `<path d="M256 318C320 318 372 342 376 384C380 432 320 462 256 462C192 462 132 432 136 384C140 342 192 318 256 318Z" fill="${LIGHT}"/>` +
  R_EYE[eyes] +
  rShape('M224 326Q256 314 288 326Q282 348 256 356Q230 348 224 326Z', '#d9808a', 14) +
  R_MOUTH[mouth]
const rThumb = move(410, 422, `<path d="${MANUL_THUMB}" fill="${LIGHT}" stroke="${LINE}" stroke-width="11" stroke-linejoin="round"/>` + line('M20-4H40', 7) + line('M18 17H36', 7), 'scale(2.05)')
const rDrop = (x, y, angle) =>
  move(x, y, `<path d="M0-26C14-6 20 4 20 14A20 20 0 0 1-20 14C-20 4-14-6 0-26Z" fill="${WATER}" stroke="${LINE}" stroke-width="8" stroke-linejoin="round"/>`, `rotate(${angle}) scale(2.2)`)
// Слёзы ручьём из обоих глаз
const rStreams = both(rShape('M146 300C142 344 132 392 118 440C148 456 182 456 198 444C202 398 204 346 204 304C186 314 164 314 146 300Z', WATER, 16))
// Лапки, сложенные под подбородком: «спасибо», «пожалуйста»
const rPaws = both(move(206, 454, `<ellipse rx="62" ry="50" fill="${LIGHT}" stroke="${LINE}" stroke-width="${R_LINE}"/>` + line('M-16 12V38', 14) + line('M16 12V38', 14), 'rotate(-18)'))
const rRays = rLine('M134 74L108 24', 28, '#ffb800') + rLine('M256 64V8', 28, '#ffb800') + rLine('M378 74L404 24', 28, '#ffb800')
const REACTIONS = {
  like: rHead('wink', 'w') + rThumb,
  love: rHead('heart', 'w') + heart(446, 84, 1.9, 11),
  laugh: rHead('squeezed', 'laugh') + rDrop(54, 214, 35) + rDrop(458, 214, -35),
  wow: rHead('wide', 'o') + rRays,
  sad: rHead('sad', 'wail') + rStreams,
  pray: rHead('closed', 'w') + rPaws
}

// ------------------------------------------------------------------ значки

// Голова для 16–64 точек: в трее, в заголовке окна и на панели задач. Подробная голова в них сливается, а крупные
// круглые глаза превращают манула в сову, поэтому здесь только то, что видно и в 16 точках: голова широкая
// и плоская, ушки маленькие, низко по бокам и смотрят в стороны; глаза небольшие и полуприкрытые — прямое веко
// над жёлтой радужкой, к носу чуть ниже, зрачок маленький; пятнышки на лбу, тёмные полоски от уголков глаз
// назад, светлая морда и подбородок, розовый нос, рот уголками вниз, клочья шерсти внизу щёк. Обводка втрое
// толще, чем в стикерах: светлая голова в тёмной обводке видна и на светлой, и на тёмной панели задач
const T = 26 // обводка значка
const trayLine = `stroke="${LINE}" stroke-width="${T}" stroke-linecap="round" stroke-linejoin="round"`
const TRAY_EYE_Y = 262
const trayEye = (x) => {
  const s = x === EYES[0] ? 1 : -1
  const outer = x - s * 42
  const inner = x + s * 42
  // Нижняя часть круга под прямым веком: веко толстое, нижний край тонкий, чтобы глаза не слились в тёмную маску
  const d = `M${outer} 242L${inner} 252A46 46 0 1 ${s === 1 ? 1 : 0} ${outer} 242Z`
  return (
    `<path d="${d}" fill="${IRIS}" stroke="${LINE}" stroke-width="12" stroke-linejoin="round"/>` +
    `<circle cx="${x + s * 6}" cy="${TRAY_EYE_Y + 12}" r="11" fill="${LINE}"/>` +
    line(`M${outer} 242L${inner} 252`, T)
  )
}
const trayHead =
  both(`<path d="M104 178C78 160 46 160 26 178C26 204 50 228 86 236Z" fill="${EAR}" ${trayLine}/>`) +
  `<path d="M256 138C338 138 392 152 420 182C446 206 460 236 464 260L490 280L464 296L482 324L446 330C418 378 340 406 256 406C172 406 94 378 66 330L30 324L48 296L22 280L48 260C52 236 66 206 92 182C120 152 174 138 256 138Z" fill="${FUR}" ${trayLine}/>` +
  [[212, 186], [256, 176], [300, 186]].map(([x, y]) => oval(x, y, 14, 14, DARK)).join('') +
  `<path d="M256 272C306 272 346 296 350 328C354 368 306 394 256 394C206 394 158 368 162 328C166 296 206 272 256 272Z" fill="${LIGHT}"/>` +
  both(line('M130 298L76 314', 16, DARK) + line('M140 330L94 356', 16, DARK)) +
  each(trayEye) +
  `<path d="M234 292Q256 284 278 292Q274 308 256 314Q238 308 234 292Z" fill="#d9808a" stroke="${LINE}" stroke-width="14" stroke-linejoin="round"/>` +
  line('M256 314V328', 14) +
  line('M220 344Q256 326 292 344', 14)
const TRAY_BOX = '9 25 494 494'

// Значок приложения — голова манула без подложки, во весь квадрат: на светлой и на тёмной панели задач её держит
// тёмная обводка. icon.svg — подробная голова, для 64 точек и крупнее; icon-small.svg — упрощённая, как в трее,
// для 16–48
const iconSvg = (comment, box, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="${box}">\n` +
  `  <!-- ${comment} Рисует scripts/stickers.js (npm run stickers), значки .ico из него делает npm run icon -->\n` +
  `  ${inner}\n` +
  '</svg>\n'
const ICON = iconSvg('Значок приложения, 64 точки и крупнее.', '44 26 424 424', head('grumpy', 'flat'))
const ICON_SMALL = iconSvg('Значок приложения, 16–48 точек: голова как в трее.', TRAY_BOX, trayHead)
const tray = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="${TRAY_BOX}">\n` +
  '  <!-- Значок в области уведомлений. Рисует scripts/stickers.js (npm run stickers), tray.ico из него делает npm run icon -->\n' +
  `  ${trayHead}\n` +
  '</svg>\n'

// ------------------------------------------------------------------ запись

// Реакция: голова во весь квадрат, без каймы — она стоит на подложке
const wrapReaction = (inner) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="128" height="128">' + inner + '</svg>\n'
// Белая кайма вокруг всего рисунка: на любом фоне чата и в обеих темах стикер читается одинаково
const wrap = (inner) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">' +
  '<filter id="s" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur in="SourceAlpha" stdDeviation="6" result="b"/>' +
  '<feComponentTransfer in="b" result="t"><feFuncA type="linear" slope="22" intercept="-1.1"/></feComponentTransfer>' +
  '<feFlood flood-color="#fff"/><feComposite in2="t" operator="in" result="w"/><feMerge><feMergeNode in="w"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
  `<g filter="url(#s)"><g transform="translate(256 256) scale(.92) translate(-256 -262)">${inner}</g></g></svg>\n`

const ALL = { ...STICKERS, ...BUSYA_STICKERS }
fs.mkdirSync(OUT, { recursive: true })
for (const file of fs.readdirSync(OUT)) if (file.endsWith('.svg') && !(file.slice(0, -4) in ALL)) fs.rmSync(path.join(OUT, file))
let bytes = 0
for (const [id, inner] of Object.entries(ALL)) {
  const svg = wrap(inner)
  bytes += svg.length
  fs.writeFileSync(path.join(OUT, id + '.svg'), svg)
}
console.log('Стикеров: ' + Object.keys(ALL).length + ' (манул ' + Object.keys(STICKERS).length + ', Буся ' + Object.keys(BUSYA_STICKERS).length + '), всего ' + Math.round(bytes / 1024) + ' КБ, папка ' + path.relative(process.cwd(), OUT))

fs.mkdirSync(REACTIONS_OUT, { recursive: true })
for (const file of fs.readdirSync(REACTIONS_OUT)) if (file.endsWith('.svg') && !(file.slice(0, -4) in REACTIONS)) fs.rmSync(path.join(REACTIONS_OUT, file))
bytes = 0
for (const [id, inner] of Object.entries(REACTIONS)) {
  const svg = wrapReaction(inner)
  bytes += svg.length
  fs.writeFileSync(path.join(REACTIONS_OUT, id + '.svg'), svg)
}
console.log('Реакций: ' + Object.keys(REACTIONS).length + ', всего ' + Math.round(bytes / 1024) + ' КБ, папка ' + path.relative(process.cwd(), REACTIONS_OUT))

fs.writeFileSync(path.join(BUILD, 'icon.svg'), ICON)
fs.writeFileSync(path.join(BUILD, 'icon-small.svg'), ICON_SMALL)
fs.writeFileSync(path.join(BUILD, 'tray.svg'), tray())
console.log('Значки: build/icon.svg, build/icon-small.svg, build/tray.svg. Файлы .ico из них (и значки трея с числом непрочитанных): npm run icon')

const sheet = process.argv.indexOf('--sheet')
if (sheet !== -1) {
  const src = 'file:///' + OUT.split(path.sep).join('/')
  const row = (list, style) => `<div style="${style}">` + list.map((id) => `<figure><img src="${src}/${id}.svg" width="250"><figcaption>${id}</figcaption></figure>`).join('') + '</div>'
  const light = 'background:linear-gradient(135deg,#d3deb4,#a8cfb1 66%,#96c7ba)'
  const dark = 'background:#101921;color:#fff'
  const rows = (ids) => ids.filter((_, i) => i % 4 === 0).map((_, n) => row(ids.slice(n * 4, n * 4 + 4), n % 2 ? dark : light)).join('')
  fs.writeFileSync(
    process.argv[sheet + 1],
    '<meta charset="utf8"><style>body{margin:0;font:16px Segoe UI}div{display:flex;gap:10px;padding:8px}figure{margin:0;text-align:center}</style>' +
      rows(Object.keys(STICKERS)) +
      rows(Object.keys(BUSYA_STICKERS))
  )
}
