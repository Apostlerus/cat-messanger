// Рисует стикеры с манулом и Бусей, котов для реакций и значки приложения: npm run stickers
//
// Кошка задаётся палитрой и формами (уши, голова, отметины, тело, хвост), а части — голова, глаза, рот, лапы,
// хвост — собирает из неё kit(). Поэтому поправить манула или Бусю можно в одном месте, здесь, и выполнить
// команду ещё раз. Готовые SVG лежат в renderer/src/entities/message/config/stickers и в git; названия и тексты,
// которые уходят собеседнику, — рядом, в stickers.ts.
//
// Шесть реакций — та же голова манула, крупно и без тела: их показывают маленькими, под сообщением.
// Они лежат рядом, в config/reactions; имена, которые уходят по сети, — в core/notes.js и reactions.ts.
//
// Значки тоже отсюда: build/icon.svg и build/icon-small.svg (голова манула без подложки, подробная
// и упрощённая для мелких размеров), build/tray.svg (упрощённая голова
// для области уведомлений, 16–64 точки) и build/tray-unread.svg (то же с красной точкой: есть непрочитанное).
// Файлы .ico из них делает npm run icon.
//
// По чему узнают манула: широкая плоская голова, уши низко и по бокам, круглые зрачки, пышные щёки с двумя
// полосками, тёмные пятнышки на лбу, толстый хвост кольцами — и недовольный вид.
// По чему узнают Бусю, британскую голубую: однотонная сине-серая шерсть без пятен и полос, круглая голова
// с полными щеками, маленькие уши широко по бокам, большие медные глаза, серо-голубой нос, коренастое тело
// и толстый короткий хвост.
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
  pout: line('M256 276V284') + line('M236 300Q246 290 256 292Q266 290 276 300') + line('M246 306Q256 312 266 306', 6)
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

// ------------------------------------------------------------------ шестнадцать стикеров с Бусей

const b = busya
// Голова Буси отдельно: середина головы (256, 238) встаёт в (x, y)
const busyaHead = (x, y, eyes, mouth, { blush = false, angle = 0, size = 1 } = {}) =>
  move(x, y, b.head(eyes, mouth, { blush }), `rotate(${angle}) scale(${size}) translate(-256 -238)`)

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

// ------------------------------------------------------------------ ещё шестнадцать стикеров с Бусей: вещи

// Котёнок сидит: тело Буси без головы, уменьшенное; середина низа встаёт в (x, y). Голову кладут сверху
const kitten = (x, y, s, tail = b.tailRight) => move(x, y, tail + b.body + b.feet, `scale(${s}) translate(-256 -490)`)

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

// Картонная коробка чуть сверху: задний клапан, нутро, передняя стенка и боковые клапаны
const CARD = '#d9a066'
const CARD_DARK = '#c48a4f'
const CARD_IN = '#9a6634'
const boxBack =
  shape('M138 192H374L392 262H120Z', CARD_DARK) +
  shape('M120 262H392L442 320H70Z', CARD_IN) +
  shape('M120 262L70 320L20 290L72 228Z', CARD_DARK) +
  shape('M392 262L442 320L492 290L440 228Z', CARD_DARK)
const boxFront =
  shape('M70 320H442L428 488H84Z', CARD) +
  oval(256, 418, 36, 15, '#5c3a1c', outline) +
  line('M98 352H414', 6, CARD_DARK)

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

const BUSYA_STICKERS = {
  'busya-hello': move(-20, -8, b.tailLeft + b.body + b.footLeft + b.head('happy', 'open', { blush: true }) + b.limb('M336 392C396 396 440 372 456 322') + b.palm(462, 296, 14) + line('M506 238Q520 260 516 288', 7)),
  'busya-love': up(b.sitting + b.head('heart', 'w', { blush: true }) + heart(52, 150, 0.9, 8) + heart(456, 70, 1.2, 7)),
  'busya-laugh': up(b.sitting + b.head('squeezed', 'laugh', { blush: true }) + drop(110, 214, 0.95, 40) + drop(402, 214, 0.95, -40)),
  'busya-cry': up(puddle + b.body + b.feet + b.head('sad', 'wail') + streams, -4),
  'busya-sleep':
    shape('M62 410C62 328 150 292 262 292C378 292 454 330 454 412C454 460 412 476 260 476C102 476 62 460 62 410Z', B_FUR) +
    line('M396 346Q420 368 424 396', 8, B_SHADE) +
    move(-28, 92, b.head('closed', 'sleep', { blush: true }), 'scale(.96)') +
    b.tail('M450 436C402 478 330 480 268 470', []) +
    zed(400, 176, 34, 13) + zed(440, 96, 50, 17),
  'busya-angry': up(b.sitting + b.head('grumpy', 'flat') + move(50, -40, anger)),
  'busya-like': move(-16, -8, b.tailLeft + b.body + b.footLeft + b.head('wink', 'w', { blush: true }) + b.limb('M332 396C370 404 400 396 414 376') + b.thumb),
  'busya-hug': up(b.tailRight + b.body + b.head('happy', 'w', { blush: true }) + b.limb('M176 390C116 398 72 376 56 336') + b.limb('M336 390C396 398 440 376 456 336') + b.palm(52, 316, -24) + b.palm(460, 316, 24)),
  'busya-think': move(-10, -8, b.tailRight + b.body + b.footLeft + b.head('up', 'side') + b.limb('M334 420C346 400 332 380 308 366') + b.paw(296, 356, 34) + line('M436 52C436 18 490 18 490 54C490 80 464 78 464 100', 15, BLUE) + oval(464, 128, 10, 10, BLUE)),
  'busya-hooray': move(0, 4, b.tailRight + b.body + b.limb('M170 388C106 380 62 340 50 286') + b.limb('M342 388C406 380 450 340 462 286') + b.head('happy', 'laugh', { blush: true }) + b.palm(48, 262, -16) + b.palm(464, 262, 16) + partyHat) + confetti,
  'busya-shock': up(b.tailRight + b.body + b.head('wide', 'o') + both(b.limb('M172 404C134 396 112 372 116 346', 46) + b.paw(118, 322, 35)) + line('M150 72L136 44', 8) + line('M256 74V40', 8) + line('M362 72L376 44', 8)),
  'busya-bye': move(10, -8, b.tailRight + b.body + b.head('wink', 'w', { blush: true }) + b.limb('M336 392C396 396 440 372 452 322') + b.palm(456, 296, 14) + suitcase + b.paw(122, 384, 30)),

  // Лежит в раковине, голова свесилась через край набок, передние лапы — через край рядом с ней
  'busya-sink':
    sinkBack +
    shape('M96 238C100 180 176 150 256 150C340 150 410 180 416 238Z', B_FUR) +
    line('M178 172Q196 196 190 224', 7, B_SHADE) +
    sinkFront +
    b.paw(146, 304, 28) +
    b.paw(200, 314, 28) +
    busyaHead(322, 296, 'big', 'w', { angle: 58, size: 0.72 }),
  // На спине, пузом кверху, лапы вверх, довольная
  'busya-belly':
    shape('M30 372Q36 344 66 342H446Q476 344 482 372L494 446Q498 474 468 474H44Q14 474 18 446Z', CUSHION) +
    [[70, 420], [130, 372], [380, 368], [452, 432], [250, 454]].map(([x, y]) => oval(x, y, 5, 5, CUSHION_DOT)).join('') +
    b.tail('M440 352C476 372 486 410 470 440', []) +
    b.limb('M378 246C384 200 378 164 360 140', 50) +
    b.limb('M420 270C440 226 446 190 438 160', 46) +
    shape('M150 306C150 238 226 214 300 214C380 214 448 248 448 314C448 374 392 404 300 404C220 404 150 374 150 306Z', B_FUR) +
    `<path d="M214 284C218 248 270 236 316 238C368 240 410 262 408 298C406 334 362 356 306 356C250 356 210 330 214 284Z" fill="${B_LIGHT}"/>` +
    b.palm(358, 128, -14) +
    b.palm(436, 146, 16) +
    b.limb('M222 256C206 214 212 182 236 164', 40) +
    b.limb('M268 240C258 200 268 172 292 158', 40) +
    b.paw(244, 160, 26) +
    b.paw(300, 154, 26) +
    busyaHead(140, 282, 'happy', 'w', { blush: true, angle: -50, size: 0.68 }) +
    heart(200, 82, 0.6, 9) +
    heart(120, 128, 0.42, 11),
  // Лапа крупно, подушечками к нам
  'busya-paw':
    shape('M178 320C172 386 170 450 174 500H338C342 450 340 386 334 320Z', B_FUR) +
    line('M200 392Q210 436 206 488', 7, B_SHADE) +
    line('M312 392Q302 436 306 488', 7, B_SHADE) +
    bigPaw +
    sparkle(60, 300, 0.8) +
    sparkle(456, 314, 0.65) +
    sparkle(452, 56, 0.5),
  // Буханкой на весах: лап не видно, глаза прищурены
  'busya-loaf':
    scales +
    b.limb('M350 300C380 268 390 232 378 200', 42) +
    shape('M110 378C110 294 178 252 256 252C334 252 402 294 402 378C402 426 346 442 256 442C166 442 110 426 110 378Z', B_FUR) +
    line('M140 414Q196 432 256 432', 7, B_SHADE) +
    busyaHead(256, 318, 'squint', 'w', { size: 0.74 }),

  // Лежит, лапкой прижала нос, глаза в сторону, щёки порозовели
  'busya-shy':
    b.tail('M410 452C462 446 486 406 474 364', []) +
    shape('M64 420C64 346 150 312 256 312C366 312 452 346 452 420C452 462 410 478 256 478C102 478 64 462 64 420Z', B_FUR) +
    line('M380 350Q404 372 408 400', 7, B_SHADE) +
    move(256, 252, b.head('shy', 'small', { blush: true }) + both(['M144 308L154 292', 'M160 310L170 294', 'M176 308L186 292'].map((d) => line(d, 4, '#d9707a')).join('')), 'scale(.9) translate(-256 -238)') +
    b.limb('M204 408C200 380 210 346 228 322', 44) +
    move(238, 304, b.paw(0, 0, 32), 'rotate(165)'),
  // Лежит на боку и закрыла мордочку лапой: подглядывает одним глазом
  'busya-peek':
    b.tail('M420 456C470 440 490 400 478 360', []) +
    shape('M70 430C70 360 150 326 262 326C374 326 454 362 454 432C454 470 412 484 262 484C112 484 70 470 70 430Z', B_FUR) +
    busyaHead(232, 250, 'big', 'small', { angle: -14, size: 0.92 }) +
    b.limb('M318 388C302 350 272 314 230 288', 50) +
    move(196, 262, b.paw(0, 0, 60), 'rotate(150)'),
  // Сидит ровно и смотрит прямо: вся внимание. Передние лапы светлые, как грудка, стоят вплотную посередине
  // и уходят под голову — так они не путаются с задними по бокам
  'busya-listen': up(b.tailRight + b.body + both(line('M233 340V452', 46 + W * 2)) + both(line('M233 340V452', 46, B_LIGHT)) + both(b.paw(226, 468, 31)) + b.head('serious', 'small') + both(line('M60 152Q40 186 60 220', 9, BLUE) + line('M30 128Q0 186 30 244', 9, BLUE))),
  // Ночью: лежит, передние лапы под подбородком, зрачки во весь глаз
  'busya-night':
    nightSky +
    shape('M60 436C60 372 146 340 262 340C378 340 458 374 458 438C458 474 416 486 262 486C108 486 60 474 60 436Z', B_FUR) +
    busyaHead(232, 270, 'night', 'small', { angle: -20, size: 0.86 }) +
    b.paw(236, 462, 30) +
    b.paw(296, 466, 30),
  // Под одеялом в сердечках: снаружи только голова и одна лапа, сонная
  'busya-blanket':
    busyaHead(340, 262, 'sleepy', 'small', { angle: 20, size: 0.84 }) +
    shape('M16 470C16 330 60 250 140 226C210 206 262 232 282 280C296 316 302 352 330 374C370 402 440 398 496 410V490Q496 500 486 500H26Q16 500 16 490Z', LINEN) +
    line('M70 320Q150 290 236 326', 7, LINEN_SHADE) +
    line('M40 420Q150 392 270 432', 7, LINEN_SHADE) +
    [[96, 270, -10], [188, 262, 14], [60, 370, 6], [160, 350, -18], [250, 380, 10], [116, 460, -8], [230, 474, 16], [340, 452, -4], [440, 466, 8]].map(([x, y, a]) => inkHeart(x, y, 0.42, a)).join('') +
    b.limb('M318 372C350 400 378 420 404 430', 40) +
    b.paw(414, 434, 30) +
    zed(446, 94, 34, 13),
  // Котёнок у ёлки: смотрит на игрушки во все глаза. Хвост слева, чтобы не лез на ёлку
  'busya-tree':
    tree +
    kitten(170, 476, 0.58, b.tailLeft) +
    busyaHead(170, 300, 'curious', 'small', { blush: true, size: 0.62 }),
  // Выглядывает из коробки: подбородок на краю, глаза круглые
  'busya-box': boxBack + busyaHead(256, 236, 'big', 'small') + boxFront,
  // Котёнок спит и тянет лапку к нам: видны подушечки
  'busya-beans':
    fluff(256, 290, 236, 196, 22, FLEECE) +
    shape('M190 330C190 270 250 250 320 250C390 250 440 284 440 340C440 390 390 410 320 410C246 410 190 390 190 330Z', B_FUR) +
    busyaHead(318, 214, 'closed', 'sleep', { angle: 16, size: 0.7, blush: true }) +
    b.limb('M330 380C270 400 220 398 180 380', 54) +
    move(146, 372, bigPaw, 'rotate(-20) scale(.52) translate(-256 -230)'),
  // Крошка-котёнок спит, свернувшись в розовом пледе
  'busya-kitten':
    fluff(256, 282, 236, 196, 24, FLEECE) +
    oval(256, 300, 176, 120, FLEECE_SHADE) +
    shape('M150 330C150 270 210 246 276 246C350 246 400 280 400 336C400 380 350 396 276 396C200 396 150 380 150 330Z', B_FUR) +
    busyaHead(236, 290, 'closed', 'sleep', { angle: -12, size: 0.6, blush: true }) +
    b.paw(212, 372, 20) +
    b.paw(262, 376, 20) +
    fluff(256, 440, 236, 64, 18, FLEECE) +
    zed(380, 112, 30, 11) + zed(420, 56, 42, 14),
  // Котёнок лезет через подушку: коготки на краю, смотрит на нас
  'busya-sneak':
    b.limb('M130 330C84 300 70 230 96 170', 32) +
    shape('M84 340C88 274 166 226 256 226C334 226 388 264 400 330Z', B_FUR) +
    busyaHead(304, 226, 'big', 'small', { size: 0.76 }) +
    pillow +
    b.paw(196, 344, 36) +
    claws(196, 366),
  // Голова запрокинута, смотрит вверх и в сторону: мечтает
  'busya-dream':
    up(b.sitting + busyaHead(232, 250, 'dreamy', 'sleep', { angle: 12, blush: true, size: 0.96 })) +
    oval(380, 124, 9, 9, '#fff', outline) +
    oval(404, 96, 13, 13, '#fff', outline) +
    cloud(440, 54, 0.85) +
    sparkle(82, 70, 0.5) +
    sparkle(470, 170, 0.4),
  // На спине, глаза закрыты, подбородок кверху, передние лапки поджаты: блаженство
  'busya-bliss':
    b.tail('M420 440C460 468 492 446 496 408', []) +
    shape('M150 300C190 250 300 250 380 290C450 326 480 400 460 450C440 492 360 496 280 470C190 440 120 380 150 300Z', B_FUR) +
    `<path d="M230 320C260 300 330 306 380 340C420 368 430 420 400 440C366 460 300 446 256 418C214 390 200 342 230 320Z" fill="${B_LIGHT}"/>` +
    busyaHead(204, 214, 'closed', 'w', { angle: -28, size: 0.88, blush: true }) +
    b.limb('M292 318C312 292 336 280 360 284', 38) +
    move(368, 296, b.paw(0, 0, 27), 'rotate(-30)') +
    b.limb('M330 352C354 330 380 324 404 330', 38) +
    move(410, 344, b.paw(0, 0, 27), 'rotate(-20)') +
    sparkle(420, 90, 0.6) +
    sparkle(470, 150, 0.4) +
    sparkle(60, 70, 0.4),
  // Котёнок в барабане стиральной машины: обе лапы на краю дверцы
  'busya-washer':
    washer +
    '<g clip-path="url(#door)">' +
    shape('M150 470C150 400 196 370 256 370C316 370 362 400 362 470Z', B_FUR) +
    both(b.limb('M218 400V440', 36)) +
    busyaHead(256, 300, 'round', 'small', { size: 0.62 }) +
    '</g>' +
    b.paw(214, 446, 26) +
    b.paw(298, 446, 26),
  // Мордочка крупно, кончик языка наружу
  'busya-blep':
    shape('M120 350C110 420 112 470 120 500H392C400 470 402 420 392 350Z', B_FUR) +
    oval(256, 470, 90, 50, B_LIGHT) +
    busyaHead(256, 236, 'round', 'blep', { size: 1.1 }),
  // Сидит вполоборота, надулась и смотрит исподлобья
  'busya-offended':
    b.tail('M150 470C88 476 56 444 62 400', []) +
    shape('M150 476C120 420 140 340 230 316C330 290 420 340 430 420C436 460 410 480 370 480H170Q154 480 150 476Z', B_FUR) +
    line('M330 330Q380 370 392 430', 7, B_SHADE) +
    busyaHead(222, 238, 'sidelong', 'pout', { angle: 8, size: 0.94, blush: true }) +
    puff(440, 270, 1) +
    puff(470, 220, 0.6),
  // Голова пригнута, глаза сузились: подозревает
  'busya-suspect':
    shape('M30 500C30 400 60 330 130 300C180 280 330 280 382 300C452 330 482 400 482 500Z', B_FUR) +
    move(256, 300, b.head('suspect', 'side') + BROW_SHADE, 'scale(.96) translate(-256 -238)') +
    sparkle(222, 274, 0.25, '#fff') +
    sparkle(354, 274, 0.25, '#fff')
}

// ------------------------------------------------------------------ шесть реакций

// Лапки, сложенные вместе под подбородком: «спасибо», «пожалуйста»
const joined =
  move(226, 398, paw(0, 0, 40), 'rotate(-24)') +
  move(286, 398, paw(0, 0, 40), 'rotate(24)') +
  both(line('M168 360L140 344', 9, '#ffd54a') + line('M162 404L132 410', 9, '#ffd54a'))
// Кольца хвоста и тело реакциям не нужны: только голова и то, что держит смысл
const REACTIONS = {
  like: head('wink', 'w', { blush: true }) + move(-6, 56, thumb),
  love: head('heart', 'w', { blush: true }) + heart(84, 96, 0.8, 8) + heart(430, 80, 1, 7),
  laugh: head('squeezed', 'laugh', { blush: true }) + drop(98, 222, 0.9, 40) + drop(414, 222, 0.9, -40),
  wow: head('wide', 'o') + line('M150 84L136 56', 10, '#ffd54a') + line('M256 78V44', 10, '#ffd54a') + line('M362 84L376 56', 10, '#ffd54a'),
  sad: head('sad', 'wail') + streams,
  pray: head('closed', 'w', { blush: true }) + joined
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
const tray = (extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="${TRAY_BOX}">\n` +
  '  <!-- Значок в области уведомлений. Рисует scripts/stickers.js (npm run stickers), tray.ico из него делает npm run icon -->\n' +
  `  ${trayHead}${extra}\n` +
  '</svg>\n'
// Есть непрочитанное: красная точка в правом верхнем углу, в белом кольце, а кольцо — в тёмной обводке.
// Так точка отделена от головы и видна на любой панели
const unread = `<circle cx="410" cy="116" r="88" fill="${RED}" stroke="#fff" stroke-width="22"/><circle cx="410" cy="116" r="99" fill="none" stroke="${LINE}" stroke-width="8"/>`

// ------------------------------------------------------------------ запись

// Реакция: голова во весь квадрат, без каймы — она стоит на подложке
const wrapReaction = (inner) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 46 432 432" width="128" height="128">' + inner + '</svg>\n'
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
fs.writeFileSync(path.join(BUILD, 'tray-unread.svg'), tray(unread))
console.log('Значки: build/icon.svg, build/icon-small.svg, build/tray.svg, build/tray-unread.svg. Файлы .ico из них: npm run icon')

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
