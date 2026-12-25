// Манул в новогодней шапке: голова со значка Kot (build/icon.svg), шапка и лапы нарисованы здесь
const LINE = '#391c2b'
const FUR = '#f9e8d8'
const DARK = '#664d4d'
const SHADE = '#d3dfe9'

const shape = (d: string, fill: string, outline = 0) => `<path d="${d}" fill="${fill}"${outline === 0 ? '' : ` stroke="${LINE}" stroke-width="${outline}" stroke-linejoin="round" stroke-linecap="round"`}/>`
const line = (d: string, color: string, width: number) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
const circle = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
// Правая половина — отражение левой
const both = (half: string) => `${half}<g transform="translate(560 0) scale(-1 1)">${half}</g>`

const EAR = shape('M64 205C-10 149 45 48 151 97L147 164Z', '#af9082', 17) + shape('M76 171C42 125 73 99 125 124Z', FUR)
const FACE = shape(
  'M280 54Q179 54 119 131Q87 146 70 191L82 189Q49 206 34 230L55 229Q3 270 12 325L30 317Q16 353 32 390L49 378Q51 409 78 436L92 411Q111 459 173 475L172 464Q186 480 216 489L214 477Q234 494 279 506L300 493L299 504Q330 498 359 475L356 489Q381 482 399 463L397 475Q450 457 468 411L482 436Q509 409 511 378L528 390Q544 353 530 317L548 325Q557 270 505 229L526 230Q511 206 478 189L490 191Q473 146 441 131Q381 54 280 54Z',
  '#c6ae9f',
  16
)
const CHEEK = shape('M57 377Q71 346 104 363Q85 380 79 419Q61 402 57 377M141 406Q145 443 166 465Q132 451 141 406', '#a3877a') + line('M53 289Q83 264 120 257M66 346Q98 310 150 302', DARK, 19)
const SPOTS = [[218, 111], [277, 101], [337, 107], [189, 141], [248, 137], [307, 134], [370, 137]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="11" ry="12" fill="${DARK}"/>`).join('')
const MUZZLE = shape(
  'M280 253C218 256 154 316 169 387Q178 375 196 366Q179 404 205 435Q209 418 221 406C222 437 258 455 270 483Q285 468 286 446Q295 458 297 475Q338 433 340 407Q352 416 356 435Q381 405 369 367Q384 376 395 390C416 318 341 252 280 253Z',
  FUR
)
const EYE =
  shape('M149 202C118 256 149 307 207 304L242 283L256 260Q274 239 254 196Q259 229 239 246Z', FUR) +
  shape('M148 225C158 303 246 312 254 239Z', '#aa8c81') +
  shape('M147 210C137 286 237 287 250 238Z', '#ffce40', 11) +
  circle(209, 236, 18, LINE) +
  circle(211, 238, 5, '#ffffff') +
  line('M130 204Q201 231 254 238', LINE, 14) +
  shape('M152 180Q194 156 236 197Q186 179 152 180', FUR)
const NOSE = line('M282 303V319M244 338Q280 298 322 338', LINE, 11) + shape('M254 278C256 268 307 268 311 278Q310 288 282 304Q257 289 254 278Z', '#df8c8c', 9)
const HEAD = both(EAR) + FACE + both(CHEEK) + SPOTS + MUZZLE + both(EYE) + NOSE

// Пушистая опушка: круги вдоль линии, обведённые все вместе
const fluff = (puffs: number[][]) => puffs.map(([x, y, r]) => circle(x, y, r + 7.5, LINE)).join('') + puffs.map(([x, y, r]) => circle(x, y, r - 7.5, '#ffffff')).join('')
const CAP =
  shape('M136 96C132 -10 214 -128 330 -136C432 -142 516 -70 530 28C506 -4 474 -18 446 -14C452 22 448 60 436 96Z', '#e5383b', 16) +
  shape('M446 -14C410 -58 372 -74 332 -74C364 -92 402 -92 440 -70C470 -52 496 -24 512 6C492 -10 468 -18 446 -14Z', '#b8242c') +
  shape('M168 70C172 -4 222 -76 290 -98C240 -58 212 -4 206 66Z', '#f2686a') +
  line('M446 -14C410 -58 372 -74 332 -74', LINE, 10) +
  fluff([[124, 100, 36], [166, 88, 37], [212, 81, 39], [262, 78, 40], [312, 78, 40], [360, 81, 39], [404, 87, 37], [442, 97, 35]]) +
  line('M112 112C160 122 220 112 286 110C350 110 410 116 454 110', SHADE, 13) +
  fluff([[528, 40, 24], [552, 60, 23], [544, 88, 23], [514, 92, 23], [500, 66, 24], [526, 66, 30]]) +
  line('M512 98C526 104 542 100 552 90', SHADE, 10)

const paw = (x: number, turn: number) =>
  `<g transform="translate(${x} 450) rotate(${turn})">${shape('M-46 28C-52 -10 -34 -32 0 -32C34 -32 52 -10 46 28C40 46 -40 46 -46 28Z', FUR, 14)}${line('M-15 40V14M15 40V14', LINE, 10)}</g>`

const svg = (viewBox: string, inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${inside}</svg>`

// Выглядывает из-за верхнего края карточки: голова обрезана по нему, лапы лежат на нём. PEEK_SIZE — стороны рисунка,
// PEEK_OVER — какая доля его ширины заходит на карточку
export const PEEK_SIZE: [width: number, height: number] = [596, 650]
export const PEEK_OVER = 0.072
export const peekingManul = () =>
  svg('-6 -156 596 650', `<defs><clipPath id="edge"><rect x="-20" y="-170" width="640" height="622"/></clipPath></defs><g clip-path="url(#edge)">${HEAD}${CAP}</g>${paw(150, -4)}${paw(412, 4)}`)

// Одна шапка: на телефоне она надета на слово Kot
export const HAT_SIZE: [width: number, height: number] = [500, 300]
export const santaHat = () => svg('84 -160 500 300', CAP)
