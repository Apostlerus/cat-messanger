// Рисует стикеры с манулом и котов для реакций: npm run stickers
//
// Все шестнадцать стикеров собраны из одних частей (голова, глаза, рот, лапы, хвост), поэтому поправить манула
// можно в одном месте, здесь, и выполнить команду ещё раз. Готовые SVG лежат в renderer/src/entities/message/config/stickers
// и в git; названия и тексты, которые уходят собеседнику, — рядом, в stickers.ts.
//
// Шесть реакций — та же голова манула, крупно и без тела: их показывают маленькими, под сообщением.
// Они лежат рядом, в config/reactions; имена, которые уходят по сети, — в core/notes.js и reactions.ts.
//
// По чему узнают манула: широкая плоская голова, уши низко и по бокам, круглые зрачки, пышные щёки с двумя
// полосками, тёмные пятнышки на лбу, толстый хвост кольцами — и недовольный вид.
//
//   node scripts/stickers.js --sheet <файл.html>   ещё и лист со всеми стикерами на светлом и тёмном фоне
const fs = require('fs')
const path = require('path')

const OUT = path.join(__dirname, '..', 'renderer', 'src', 'entities', 'message', 'config', 'stickers')
const REACTIONS_OUT = path.join(__dirname, '..', 'renderer', 'src', 'entities', 'message', 'config', 'reactions')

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

// ------------------------------------------------------------------ голова

const EYES = [190, 322]
// Круглый глаз. lid — насколько опущено веко: оно и даёт недовольный вид; dx, dy — куда смотрит
function eyeball(x, { lid = 0, dx = 0, dy = 0, pupil = 13 } = {}) {
  const s = x === EYES[0] ? 1 : -1
  const inner = 189 + lid + 12
  const outer = 189 + lid - 10
  return (
    oval(x, 222, 33, 33, IRIS, outline) +
    oval(x + dx, 224 + dy, pupil, pupil, LINE) +
    oval(x + dx + 5, 218 + dy, 4.5, 4.5, '#fff') +
    (lid === 0 ? '' : `<path d="M${x - s * 40} 186L${x + s * 42} 186L${x + s * 38} ${inner}L${x - s * 38} ${outer}Z" fill="${FUR}"/>` + line(`M${x - s * 37} ${outer}L${x + s * 37} ${inner}`))
  )
}
const smiling = (x) => line(`M${x - 28} 232Q${x} 196 ${x + 28} 232`)
const each = (draw) => EYES.map(draw).join('')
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
    return eyeball(x, { pupil: 18, dy: 4 }) + `<path d="M${x - s * 42} 184L${x + s * 40} 178L${x + s * 38} 190L${x - s * 40} 218Z" fill="${FUR}"/>` + line(`M${x - s * 39} 218L${x + s * 37} 190`)
  })
}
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
const ear = shape('M86 214C58 196 48 160 64 132C92 120 130 130 148 152Z', EAR) + `<path d="M92 190C76 178 72 162 78 150C94 146 112 152 122 162Z" fill="${LIGHT}"/>`
// Щёки — клочьями
const FACE =
  'M256 104C330 104 388 128 408 176C424 190 436 206 440 222L458 240L444 254L460 280L440 290L448 318L422 320C398 356 330 372 256 372C182 372 114 356 90 320L64 318L72 290L52 280L68 254L54 240L72 222C76 206 88 190 104 176C124 128 182 104 256 104Z'
const SPOTS = [[212, 130], [256, 124], [300, 130], [190, 152], [234, 148], [278, 148], [322, 152]]

const head = (eyes, mouth, { blush = false } = {}) =>
  both(ear) +
  shape(FACE, FUR) +
  SPOTS.map(([x, y]) => oval(x, y, 7, 9, DARK)).join('') +
  each((x) => oval(x, 226, 50, 48, LIGHT)) +
  `<path d="M256 238C306 238 340 270 340 302C340 336 300 354 256 354C212 354 172 336 172 302C172 270 206 238 256 238Z" fill="${LIGHT}"/>` +
  both(line('M136 238Q108 244 84 262', 11, DARK) + line('M140 268Q114 282 96 306', 11, DARK)) +
  (blush ? both(oval(160, 300, 20, 12, PINK, 'opacity=".7"')) : '') +
  EYE[eyes] +
  MOUTH[mouth] +
  `<path d="M236 256Q256 248 276 256Q274 272 256 278Q238 272 236 256Z" fill="#d9808a" stroke="${LINE}" stroke-width="6" stroke-linejoin="round"/>`

// ------------------------------------------------------------------ тело, лапы, хвост

const limb = (d, w = 50) => line(d, w + W * 2) + line(d, w, FUR)
const paw = (x, y, r = 36) => oval(x, y, r, r * 0.8, LIGHT, outline) + line(`M${x - 10} ${y + r * 0.2}V${y + r * 0.52}`, 6) + line(`M${x + 10} ${y + r * 0.2}V${y + r * 0.52}`, 6)
// Лапа ладонью к нам, с подушечками
const palm = (x, y, angle = 0) =>
  move(x, y, `<circle r="39" fill="${LIGHT}" ${outline}/>` + oval(0, 12, 16, 12, PINK) + oval(-19, -8, 7.5, 7.5, PINK) + oval(0, -18, 7.5, 7.5, PINK) + oval(19, -8, 7.5, 7.5, PINK), `rotate(${angle})`)
const tail = (d, rings) => limb(d, 46) + rings.map((ring) => line(ring, 13, DARK)).join('')
const tailRight = tail('M372 440C436 446 462 408 452 366', ['M404 420L410 460', 'M428 404L456 428', 'M432 380L474 384'])
const tailLeft = mirror(tailRight)
const body =
  shape('M166 322C128 372 118 418 126 450Q130 472 156 472H356Q382 472 386 450C394 418 384 372 346 322Z', FUR) +
  `<path d="M256 360C298 360 316 392 316 422C316 452 290 468 256 468C222 468 196 452 196 422C196 392 214 360 256 360Z" fill="${LIGHT}"/>` +
  both(line('M150 396Q166 400 176 410', 11, DARK) + line('M140 428Q156 430 166 438', 11, DARK))
const feet = paw(206, 466) + paw(306, 466)
// Сидит: хвост, тело и лапы на земле. Голову и всё остальное кладут сверху
const sitting = tailRight + body + feet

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
const thumb = move(432, 330, shape('M-34-6C-34-18-26-22-16-24C-10-40-8-58 4-62C20-66 26-48 20-26H34C48-26 52-12 44-4C50 4 46 16 38 18C40 28 34 36 22 36H-8C-26 36-34 24-34 10Z', LIGHT) + line('M20-4H40', 6) + line('M18 17H36', 6), 'scale(1.12)')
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

// ------------------------------------------------------------------ шестнадцать стикеров

const up = (inner, dy = -8) => move(0, dy, inner)
const STICKERS = {
  hello: move(-20, -8, tailLeft + body + feet + head('happy', 'open', { blush: true }) + limb('M352 408C402 404 440 372 456 322') + palm(462, 296, 14) + line('M506 238Q520 260 516 288', 7)),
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
  like: move(-16, -8, tailLeft + body + feet + head('wink', 'w', { blush: true }) + limb('M346 412C378 410 400 396 414 376') + thumb),
  hug: up(tailRight + body + feet + head('happy', 'w', { blush: true }) + limb('M162 404C108 402 72 376 56 336') + limb('M350 404C404 402 440 376 456 336') + palm(52, 316, -24) + palm(460, 316, 24)),
  think: move(-10, -8, sitting + head('up', 'side') + limb('M330 440C344 412 332 384 308 366') + paw(296, 356, 34) + line('M436 52C436 18 490 18 490 54C490 80 464 78 464 100', 15, BLUE) + oval(464, 128, 10, 10, BLUE)),
  hooray: move(0, 4, sitting + limb('M152 400C100 384 62 340 50 286') + limb('M360 400C412 384 450 340 462 286') + head('happy', 'laugh', { blush: true }) + palm(48, 262, -16) + palm(464, 262, 16) + partyHat) + confetti,
  fish: up(tailRight + body + head('round', 'w', { blush: true }) + fish + paw(212, 462, 34) + paw(318, 452, 34)),
  work: up(head('down', 'side') + laptop + paw(116, 470, 34) + paw(396, 470, 34), -4),
  call: move(-24, -8, tailLeft + body + feet + head('wide', 'open') + limb('M350 412C404 408 440 366 448 318') + phone + paw(446, 300, 32) + line('M494 168Q516 186 516 214', 8, BLUE) + line('M502 132Q540 160 540 208', 8, BLUE)),
  shock: up(tailRight + body + feet + head('wide', 'o') + both(limb('M160 420C126 400 112 372 116 346', 46) + paw(118, 322, 35)) + line('M150 84L136 56', 8) + line('M256 78V44', 8) + line('M362 84L376 56', 8)),
  bye: move(10, -8, tailRight + body + feet + head('wink', 'w', { blush: true }) + limb('M352 408C402 404 440 372 452 322') + palm(456, 296, 14) + suitcase + paw(122, 384, 30))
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

fs.mkdirSync(OUT, { recursive: true })
for (const file of fs.readdirSync(OUT)) if (file.endsWith('.svg') && !(file.slice(0, -4) in STICKERS)) fs.rmSync(path.join(OUT, file))
let bytes = 0
for (const [id, inner] of Object.entries(STICKERS)) {
  const svg = wrap(inner)
  bytes += svg.length
  fs.writeFileSync(path.join(OUT, id + '.svg'), svg)
}
console.log('Стикеров: ' + Object.keys(STICKERS).length + ', всего ' + Math.round(bytes / 1024) + ' КБ, папка ' + path.relative(process.cwd(), OUT))

fs.mkdirSync(REACTIONS_OUT, { recursive: true })
for (const file of fs.readdirSync(REACTIONS_OUT)) if (file.endsWith('.svg') && !(file.slice(0, -4) in REACTIONS)) fs.rmSync(path.join(REACTIONS_OUT, file))
bytes = 0
for (const [id, inner] of Object.entries(REACTIONS)) {
  const svg = wrapReaction(inner)
  bytes += svg.length
  fs.writeFileSync(path.join(REACTIONS_OUT, id + '.svg'), svg)
}
console.log('Реакций: ' + Object.keys(REACTIONS).length + ', всего ' + Math.round(bytes / 1024) + ' КБ, папка ' + path.relative(process.cwd(), REACTIONS_OUT))

const sheet = process.argv.indexOf('--sheet')
if (sheet !== -1) {
  const src = 'file:///' + OUT.split(path.sep).join('/')
  const ids = Object.keys(STICKERS)
  const row = (list, style) => `<div style="${style}">` + list.map((id) => `<figure><img src="${src}/${id}.svg" width="250"><figcaption>${id}</figcaption></figure>`).join('') + '</div>'
  const light = 'background:linear-gradient(135deg,#d3deb4,#a8cfb1 66%,#96c7ba)'
  const dark = 'background:#101921;color:#fff'
  fs.writeFileSync(
    process.argv[sheet + 1],
    '<meta charset="utf8"><style>body{margin:0;font:16px Segoe UI}div{display:flex;gap:10px;padding:8px}figure{margin:0;text-align:center}</style>' +
      [0, 4, 8, 12].map((i, n) => row(ids.slice(i, i + 4), n % 2 ? dark : light)).join('')
  )
}
