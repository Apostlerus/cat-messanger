// npm run stickers рисует реакции и значки приложения. Готовые стикеры обоих наборов
// лежат в config/stickers в формате WebP, их имена и названия сообщений — в stickers.ts.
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
const WATER = '#7cc4f5'

// ------------------------------------------------------------------ простые фигуры

const line = (d, w, color = LINE) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const oval = (x, y, rx, ry, fill, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${more}/>`
const move = (x, y, inner, rest = '') => `<g transform="translate(${x} ${y})${rest === '' ? '' : ' ' + rest}">${inner}</g>`
// То же самое справа, отражённое относительно середины
const mirror = (inner) => `<g transform="translate(512 0) scale(-1 1)">${inner}</g>`
const both = (inner) => inner + mirror(inner)
const HEART = 'M0 26C-30 6-34-10-26-20C-18-29-5-26 0-14C5-26 18-29 26-20C34-10 30 6 0 26Z'
const heart = (x, y, size, w = 7) => move(x, y, `<path d="${HEART}" fill="${RED}" stroke="${LINE}" stroke-width="${w}" stroke-linejoin="round"/>`, `scale(${size})`)

const MANUL_THUMB = 'M-34-6C-34-18-26-22-16-24C-10-40-8-58 4-62C20-66 26-48 20-26H34C48-26 52-12 44-4C50 4 46 16 38 18C40 28 34 36 22 36H-8C-26 36-34 24-34 10Z'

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

// Обе версии рисуются на сетке 560 × 560. Палитра реакций остаётся отдельной.
const INK = '#391c2b'
const SAND = '#c6ae9f'
const CREAM = '#f9e8d8'
const AMBER = '#ffce40'
const SPOT = '#664d4d'
const pair = (left) => left + `<g transform="translate(560 0) scale(-1 1)">${left}</g>`
const paint = (d, fill, width = 0) =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`

// Уши выступают по бокам за щёки. Наклон верхнего века даёт характерный прищур.
const portraitEar =
  paint('M64 205C-10 149 45 48 151 97L147 164Z', '#af9082', 17) +
  paint('M76 171C42 125 73 99 125 124Z', CREAM)
const portraitEye =
  paint('M149 202C118 256 149 307 207 304L242 283L256 260Q274 239 254 196Q259 229 239 246Z', CREAM) +
  paint('M148 225C158 303 246 312 254 239Z', '#aa8c81') +
  paint('M147 210C137 286 237 287 250 238Z', AMBER, 11) +
  oval(209, 236, 18, 18, INK) + oval(211, 238, 5, 5, '#fff') +
  line('M130 204Q201 231 254 238', 14, INK) +
  paint('M152 180Q194 156 236 197Q186 179 152 180', CREAM)
const portraitHead =
  pair(portraitEar) +
  paint(
    'M280 54Q179 54 119 131Q87 146 70 191L82 189Q49 206 34 230L55 229Q3 270 12 325L30 317Q16 353 32 390L49 378Q51 409 78 436L92 411Q111 459 173 475L172 464Q186 480 216 489L214 477Q234 494 279 506L300 493L299 504Q330 498 359 475L356 489Q381 482 399 463L397 475Q450 457 468 411L482 436Q509 409 511 378L528 390Q544 353 530 317L548 325Q557 270 505 229L526 230Q511 206 478 189L490 191Q473 146 441 131Q381 54 280 54Z',
    SAND, 16
  ) +
  pair(
    paint('M57 377Q71 346 104 363Q85 380 79 419Q61 402 57 377M141 406Q145 443 166 465Q132 451 141 406', '#a3877a') +
    line('M53 289Q83 264 120 257M66 346Q98 310 150 302', 19, SPOT)
  ) +
  [[218, 111], [277, 101], [337, 107], [189, 141], [248, 137], [307, 134], [370, 137]]
    .map(([x, y]) => oval(x, y, 11, 12, SPOT)).join('') +
  paint(
    'M280 253C218 256 154 316 169 387Q178 375 196 366Q179 404 205 435Q209 418 221 406C222 437 258 455 270 483Q285 468 286 446Q295 458 297 475Q338 433 340 407Q352 416 356 435Q381 405 369 367Q384 376 395 390C416 318 341 252 280 253Z',
    CREAM
  ) +
  pair(portraitEye) +
  line('M282 303V319M244 338Q280 298 322 338', 11, INK) +
  paint('M254 278C256 268 307 268 311 278Q310 288 282 304Q257 289 254 278Z', '#df8c8c', 9)

// До 48 точек оставляем три крупных пятна, цельную светлую мордочку и глаза без бликов.
const smallEar =
  paint('M56 227C-17 143 55 65 160 111L149 195Z', SAND, 25) +
  paint('M71 202Q37 124 129 139L129 190Z', CREAM)
const smallEye =
  paint('M127 233C117 339 239 350 250 266Z', AMBER, 15) +
  oval(201, 263, 18, 18, INK) +
  line('M111 225L255 266', 20, INK)
const trayHead =
  pair(smallEar) +
  paint(
    'M280 74C214 74 144 101 117 175Q49 213 20 287L41 286Q2 341 22 398L42 391C55 456 136 482 280 482C424 482 505 456 518 391L538 398Q558 341 519 286L540 287Q511 213 443 175C416 101 346 74 280 74Z',
    SAND, 25
  ) +
  oval(280, 365, 106, 89, CREAM) +
  pair(
    oval(221, 151, 18, 18, SPOT) +
    line('M58 350Q97 323 129 320M85 400Q116 371 154 364', 26, INK) +
    smallEye
  ) +
  oval(280, 131, 18, 18, SPOT) +
  line('M280 344V361M234 383Q280 337 326 383', 15, INK) +
  paint('M251 316C254 303 306 303 309 316Q306 330 280 345Q254 330 251 316Z', '#e78c91', 11)

const ICON_BOX = '0 0 560 560'

// Значок приложения — голова манула без подложки, во весь квадрат: на светлой и на тёмной панели задач её держит
// тёмная обводка. icon.svg — подробная голова, для 64 точек и крупнее; icon-small.svg — упрощённая, как в трее,
// для 16–48
const iconSvg = (comment, box, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="${box}">\n` +
  `  <!-- ${comment} Рисует scripts/stickers.js (npm run stickers), значки .ico из него делает npm run icon -->\n` +
  `  ${inner}\n` +
  '</svg>\n'
const ICON = iconSvg('Значок приложения, 64 точки и крупнее.', ICON_BOX, portraitHead)
const ICON_SMALL = iconSvg('Значок приложения, 16–48 точек: голова как в трее.', ICON_BOX, trayHead)
const tray = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="${ICON_BOX}">\n` +
  '  <!-- Значок в области уведомлений. Рисует scripts/stickers.js (npm run stickers), tray.ico из него делает npm run icon -->\n' +
  `  ${trayHead}\n` +
  '</svg>\n'

// ------------------------------------------------------------------ запись

// Реакция: голова во весь квадрат, без каймы — она стоит на подложке
const wrapReaction = (inner) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="128" height="128">' + inner + '</svg>\n'

const stickers = fs.readdirSync(OUT).filter((name) => name.endsWith('.webp')).sort()
const manulFiles = stickers.filter((name) => !name.startsWith('busya-'))
const busyaFiles = stickers.filter((name) => name.startsWith('busya-'))
const stickerBytes = stickers.reduce((sum, name) => sum + fs.statSync(path.join(OUT, name)).size, 0)
console.log('Стикеров: ' + stickers.length + ' (манул ' + manulFiles.length + ', Буся ' + busyaFiles.length + '), всего ' + Math.round(stickerBytes / 1024) + ' КБ, папка ' + path.relative(process.cwd(), OUT))

fs.mkdirSync(REACTIONS_OUT, { recursive: true })
for (const file of fs.readdirSync(REACTIONS_OUT)) if (file.endsWith('.svg') && !(file.slice(0, -4) in REACTIONS)) fs.rmSync(path.join(REACTIONS_OUT, file))
let bytes = 0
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
      rows(manulFiles) +
      rows(busyaFiles)
  )
}
