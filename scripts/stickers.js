// Рисует манула для стикеров, реакций и значков приложения: npm run stickers
// Стикеры Буси хранятся рядом с SVG манула в виде готовых busya-*.webp. На листе видны оба набора.
// Названия, по которым распознаются сообщения, — в stickers.ts.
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

// ------------------------------------------------------------------ голова манула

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
  side: line('M256 276V286') + line('M238 298Q262 288 282 292')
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
    up: each((x) => eyeball(x, { lid: 8, dx: 8, dy: -8 })),
    down: each((x) => eyeball(x, { lid: 14, dy: 10 })),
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
  const tail = (d, rings) => limb(d, C.tailWidth) + rings.map((ring) => line(ring, 13, C.dark)).join('')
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

fs.mkdirSync(OUT, { recursive: true })
for (const file of fs.readdirSync(OUT)) if (file.endsWith('.svg') && !(file.slice(0, -4) in STICKERS)) fs.rmSync(path.join(OUT, file))
let bytes = 0
for (const [id, inner] of Object.entries(STICKERS)) {
  const svg = wrap(inner)
  bytes += svg.length
  fs.writeFileSync(path.join(OUT, id + '.svg'), svg)
}
const busyaFiles = fs.readdirSync(OUT).filter((name) => /^busya-.*\.webp$/.test(name)).sort()
for (const name of busyaFiles) bytes += fs.statSync(path.join(OUT, name)).size
const manulCount = Object.keys(STICKERS).length
console.log('Стикеров: ' + (manulCount + busyaFiles.length) + ' (манул ' + manulCount + ', Буся ' + busyaFiles.length + '), всего ' + Math.round(bytes / 1024) + ' КБ, папка ' + path.relative(process.cwd(), OUT))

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
  const row = (list, style) => `<div style="${style}">` + list.map((file) => `<figure><img src="${src}/${file}" width="250"><figcaption>${path.parse(file).name}</figcaption></figure>`).join('') + '</div>'
  const light = 'background:linear-gradient(135deg,#d3deb4,#a8cfb1 66%,#96c7ba)'
  const dark = 'background:#101921;color:#fff'
  const rows = (ids) => ids.filter((_, i) => i % 4 === 0).map((_, n) => row(ids.slice(n * 4, n * 4 + 4), n % 2 ? dark : light)).join('')
  fs.writeFileSync(
    process.argv[sheet + 1],
    '<meta charset="utf8"><style>body{margin:0;font:16px Segoe UI}div{display:flex;gap:10px;padding:8px}figure{margin:0;text-align:center}</style>' +
      rows(Object.keys(STICKERS).map((id) => id + '.svg')) +
      rows(busyaFiles)
  )
}
