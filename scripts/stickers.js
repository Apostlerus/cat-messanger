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
const NOSE = 'M236 256Q256 248 276 256Q274 272 256 278Q238 272 236 256Z'
const nose = (fill) => `<path d="${NOSE}" fill="${fill}" stroke="${LINE}" stroke-width="6" stroke-linejoin="round"/>`

const MANUL_EAR = shape('M86 214C58 196 48 160 64 132C92 120 130 130 148 152Z', EAR) + `<path d="M92 190C76 178 72 162 78 150C94 146 112 152 122 162Z" fill="${LIGHT}"/>`
// Щёки — клочьями
const FACE =
  'M256 104C330 104 388 128 408 176C424 190 436 206 440 222L458 240L444 254L460 280L440 290L448 318L422 320C398 356 330 372 256 372C182 372 114 356 90 320L64 318L72 290L52 280L68 254L54 240L72 222C76 206 88 190 104 176C124 128 182 104 256 104Z'
const SPOTS = [[212, 130], [256, 124], [300, 130], [190, 152], [234, 148], [278, 148], [322, 152]]
const MANUL_THUMB = 'M-34-6C-34-18-26-22-16-24C-10-40-8-58 4-62C20-66 26-48 20-26H34C48-26 52-12 44-4C50 4 46 16 38 18C40 28 34 36 22 36H-8C-26 36-34 24-34 10Z'

const iconEye = (x) => {
  const s = x === EYES[0] ? 1 : -1
  return (
    oval(x, 222, 33, 33, IRIS, outline) +
    oval(x, 224, 13, 13, LINE) +
    oval(x + 5, 218, 4.5, 4.5, '#fff') +
    `<path d="M${x - s * 40} 186L${x + s * 42} 186L${x + s * 38} 221L${x - s * 38} 199Z" fill="${FUR}"/>` +
    line(`M${x - s * 37} 199L${x + s * 37} 221`)
  )
}

const iconHead =
  both(MANUL_EAR) + shape(FACE, FUR) +
  SPOTS.map(([x, y]) => oval(x, y, 7, 9, DARK)).join('') +
  each((x) => oval(x, 226, 50, 48, LIGHT)) +
  `<path d="M256 238C306 238 340 270 340 302C340 336 300 354 256 354C212 354 172 336 172 302C172 270 206 238 256 238Z" fill="${LIGHT}"/>` +
  both(line('M136 238Q108 244 84 262', 11, DARK) + line('M140 268Q114 282 96 306', 11, DARK)) +
  each(iconEye) +
  line('M256 276V286') + line('M224 300Q240 286 256 288Q272 286 288 300') +
  nose('#d9808a')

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
const ICON = iconSvg('Значок приложения, 64 точки и крупнее.', '44 26 424 424', iconHead)
const ICON_SMALL = iconSvg('Значок приложения, 16–48 точек: голова как в трее.', TRAY_BOX, trayHead)
const tray = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="${TRAY_BOX}">\n` +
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
