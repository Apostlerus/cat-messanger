// Делает значки из рисунков в build: npm run icon (нужен только после правки рисунка; готовые .ico лежат в проекте).
//   icon.svg         → icon.ico (значок приложения, ярлыка и установщика) и icon.png (256 точек);
//   icon-small.svg   → те же 16–48 точек в icon.ico: подробная голова в них сливается, упрощённая читается
//   tray.svg         → tray.ico (значок в области уведомлений)
//   tray-unread.svg  → tray-unread.ico (он же с красной точкой: есть непрочитанное)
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

// Пишет .ico и картинки для проверки
function save(drawn, file, preview) {
  const images = drawn.map((item) => ({
    size: item.size,
    data: item.size === 256 ? Buffer.from(item.png, 'base64') : plain(item.size, Buffer.from(item.rgba, 'base64'))
  }))
  fs.writeFileSync(path.join(BUILD, file), ico(images))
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
  fs.writeFileSync(path.join(BUILD, 'icon.png'), Buffer.from(icon.find((item) => item.size === 256).png, 'base64'))
  save(await draw(win, 'tray.svg', TRAY_SIZES), 'tray.ico', 'tray')
  save(await draw(win, 'tray-unread.svg', TRAY_SIZES), 'tray-unread.ico', 'tray-unread')

  console.log('значки записаны: build/icon.ico (' + SIZES.join(', ') + ' точек), build/icon.png, build/tray.ico и build/tray-unread.ico (' + TRAY_SIZES.join(', ') + ' точек)')
  app.quit()
})
