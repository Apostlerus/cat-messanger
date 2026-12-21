// Делает значки из рисунков в build: npm run icon (нужен только после правки рисунка; готовые .ico лежат в проекте).
//   icon.svg         → icon.ico (значок приложения, ярлыка и установщика) и icon.png (256 точек);
//   icon-small.svg   → те же 16–48 точек в icon.ico: подробная голова в них сливается, упрощённая читается
//   tray.svg         → tray.ico (значок в области уведомлений)
//                    → build/tray/unread-1.ico … unread-9.ico и unread-9plus.ico: он же с красным кружком,
//                      в кружке число непрочитанных, от десяти — «9+»; quiet-*.ico — то же с серым кружком,
//                      когда стоит «Не беспокоить"
//                    → electron/badge/16.png … 32.png: одни кружки с числом, без головы, — на кнопку Kot в панели
//                      задач Windows (electron/badge.js); в файле все двадцать в ряд
//   Для Linux (с 0.24.0): tray.png и build/tray/*.png — те же значки трея в 48 точках, linux/icons — значок
//   приложения по файлу на размер
// Сами рисунки делает scripts/stickers.js (npm run stickers): манул в них тот же, что в стикерах.
//
// Рисует страница скрытого окна Electron: она умеет превращать SVG в точки нужного размера.
// Файл .ico собирается здесь же: маленькие размеры лежат в нём несжатыми, 256 точек — как PNG.
// Для проверки глазами те же значки кладутся картинками в .data: icon-16.png, tray-24.png и так далее.
const { app, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')

const BUILD = path.join(__dirname, '..', 'build')
const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
// В области уведомлений Windows берёт 16 точек при обычном масштабе и до 32 при крупном; 64 — с запасом
const TRAY_SIZES = [16, 20, 24, 32, 40, 48, 64]
const PREVIEW = [16, 20, 24, 32, 48]
// Значки с числом непрочитанных: их двадцать, поэтому без 64 точек — в трее столько не бывает
const BADGE_SIZES = [16, 20, 24, 32, 40, 48]
// Трей Linux берёт одну картинку и сам её уменьшает: до 22–24 точек, на крупном масштабе вдвое больше
const LINUX_TRAY = 48
const LINUX_ICONS = [16, 24, 32, 48, 64, 128, 256]
// До этого размера в icon.ico идёт упрощённый рисунок
const SMALL = 48

// Один размер без сжатия: заголовок, точки снизу вверх (синий, зелёный, красный, прозрачность) и пустая маска
function plain(size, rgba) {
  const header = Buffer.alloc(40)
  header.writeUInt32LE(40, 0)
  header.writeInt32LE(size, 4)
  header.writeInt32LE(size * 2, 8) // высота вдвое: точки и маска
  header.writeUInt16LE(1, 12)
  header.writeUInt16LE(32, 14)
  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4
      const to = (y * size + x) * 4
      pixels[to] = rgba[from + 2]
      pixels[to + 1] = rgba[from + 1]
      pixels[to + 2] = rgba[from]
      pixels[to + 3] = rgba[from + 3]
    }
  }
  const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size)
  header.writeUInt32LE(pixels.length + mask.length, 20)
  return Buffer.concat([header, pixels, mask])
}

function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(images.length, 4)
  let offset = head.length
  images.forEach((image, i) => {
    const at = 6 + 16 * i
    head[at] = image.size === 256 ? 0 : image.size
    head[at + 1] = image.size === 256 ? 0 : image.size
    head.writeUInt16LE(1, at + 4)
    head.writeUInt16LE(32, at + 6)
    head.writeUInt32LE(image.data.length, at + 8)
    head.writeUInt32LE(offset, at + 12)
    offset += image.data.length
  })
  return Buffer.concat([head, ...images.map((image) => image.data)])
}

// Рисует svg во всех размерах: точки каждого размера и он же в PNG
async function draw(win, name, sizes) {
  const svg = fs.readFileSync(path.join(BUILD, name), 'utf8')
  return win.webContents.executeJavaScript(`(async () => {
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg)})
    await img.decode()
    const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s) }
    return ${JSON.stringify(sizes)}.map((size) => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, size, size)
      return { size, rgba: base64(new Uint8Array(ctx.getImageData(0, 0, size, size).data.buffer)), png: canvas.toDataURL('image/png').split(',')[1] }
    })
  })()`)
}

// Значок трея с кружком: голова из svg, а кружок и число рисуются прямо в точках каждого размера — так цифра
// чёткая и в 16 точках. Кружок внизу справа, в белой кайме: она отделяет его от головы и от любой панели задач.
// Две цифры («9+») — в овале пошире
async function drawBadge(win, name, sizes, label, color) {
  const svg = fs.readFileSync(path.join(BUILD, name), 'utf8')
  return win.webContents.executeJavaScript(`(async () => {
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg)})
    await img.decode()
    const label = ${JSON.stringify(label)}
    const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s) }
    return ${JSON.stringify(sizes)}.map((size) => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      // Морда выглядывает из-за счётчика. Верхний отступ внутри SVG — 11% стороны.
      const side = Math.round(size * 0.86)
      ctx.drawImage(img, 0, -Math.floor(side * 0.1), side, side)
      const d = Math.round(size * 0.56)
      const w = label.length > 1 ? Math.round(size * 0.86) : d
      const x = size - w
      const y = size - d
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.roundRect(x - 1, y - 1, w + 1, d + 1, (d + 1) / 2)
      ctx.fill()
      ctx.fillStyle = ${JSON.stringify(color)}
      ctx.beginPath()
      ctx.roundRect(x, y, w, d, d / 2)
      ctx.fill()
      const font = label.length > 1 ? Math.round(d * 0.87) : d
      ctx.fillStyle = '#ffffff'
      ctx.font = '700 ' + font + 'px "Segoe UI", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, x + w / 2, y + d / 2 + Math.round(font * 0.06))
      return { size, rgba: base64(new Uint8Array(ctx.getImageData(0, 0, size, size).data.buffer)), png: canvas.toDataURL('image/png').split(',')[1] }
    })
  })()`)
}

// Кружки с числом для кнопки в панели задач: один размер — одна картинка, в ней они стоят в ряд. Здесь кружок сам по
// себе, поэтому он во весь размер. Порядок тот же, что в electron/badge.js
async function drawOverlays(win, size, badges) {
  const data = await win.webContents.executeJavaScript(`(() => {
    const size = ${size}
    const badges = ${JSON.stringify(badges)}
    const canvas = document.createElement('canvas')
    canvas.width = size * badges.length
    canvas.height = size
    const ctx = canvas.getContext('2d')
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    badges.forEach(([label, color], i) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(i * size + size / 2, size / 2, size / 2, 0, 2 * Math.PI)
      ctx.fill()
      const font = Math.round(size * (label.length > 1 ? 0.62 : 0.8))
      ctx.fillStyle = '#ffffff'
      ctx.font = '700 ' + font + 'px "Segoe UI", sans-serif'
      const box = ctx.measureText('9')
      ctx.fillText(label, i * size + size / 2, Math.round((size + box.actualBoundingBoxAscent) / 2))
    })
    return canvas.toDataURL('image/png').split(',')[1]
  })()`)
  return Buffer.from(data, 'base64')
}

const png = (drawn, size) => Buffer.from(drawn.find((item) => item.size === size).png, 'base64')

// Пишет .ico, значок трея для Linux и картинки для проверки
function save(drawn, file, preview) {
  const images = drawn.map((item) => ({
    size: item.size,
    data: item.size === 256 ? Buffer.from(item.png, 'base64') : plain(item.size, Buffer.from(item.rgba, 'base64'))
  }))
  fs.writeFileSync(path.join(BUILD, file), ico(images))
  if (file !== 'icon.ico') fs.writeFileSync(path.join(BUILD, file.replace('.ico', '.png')), png(drawn, LINUX_TRAY))
  const data = path.join(__dirname, '..', '.data')
  fs.mkdirSync(data, { recursive: true })
  for (const item of drawn.filter((d) => PREVIEW.includes(d.size))) {
    fs.writeFileSync(path.join(data, preview + '-' + item.size + '.png'), Buffer.from(item.png, 'base64'))
  }
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
  await win.loadURL('about:blank')

  const big = await draw(win, 'icon.svg', SIZES)
  const small = await draw(win, 'icon-small.svg', SIZES)
  const icon = SIZES.map((size, i) => (size <= SMALL ? small[i] : big[i]))
  save(icon, 'icon.ico', 'icon')
  fs.writeFileSync(path.join(BUILD, 'icon.png'), png(icon, 256))
  const forLinux = path.join(__dirname, '..', 'linux', 'icons')
  fs.mkdirSync(forLinux, { recursive: true })
  for (const size of LINUX_ICONS) fs.writeFileSync(path.join(forLinux, size + '.png'), png(icon, size))
  save(await draw(win, 'tray.svg', TRAY_SIZES), 'tray.ico', 'tray')

  // Значки с числом: имя файла — unread-3.ico, unread-9plus.ico, quiet-3.ico. Тот же список чисел — в electron/main.js
  fs.rmSync(path.join(BUILD, 'tray'), { recursive: true, force: true })
  fs.mkdirSync(path.join(BUILD, 'tray'))
  const kinds = [['unread', '#e5243b'], ['quiet', '#7b8494']]
  const labels = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '9+']
  const overlays = path.join(__dirname, '..', 'electron', 'badge')
  fs.mkdirSync(overlays, { recursive: true })
  for (const size of [16, 20, 24, 32]) {
    fs.writeFileSync(path.join(overlays, size + '.png'), await drawOverlays(win, size, kinds.flatMap(([, color]) => labels.map((label) => [label, color]))))
  }
  for (const [kind, color] of kinds) {
    for (const label of labels) {
      const file = kind + '-' + label.replace('+', 'plus')
      save(await drawBadge(win, 'tray.svg', BADGE_SIZES, label, color), path.join('tray', file + '.ico'), 'tray-' + file)
    }
  }

  console.log('значки записаны: build/icon.ico (' + SIZES.join(', ') + ' точек), build/icon.png, build/tray.ico (' + TRAY_SIZES.join(', ') + ' точек), в build/tray — 20 значков с числом (' + BADGE_SIZES.join(', ') + ' точек), для Linux — .png рядом и linux/icons')
  app.quit()
})
