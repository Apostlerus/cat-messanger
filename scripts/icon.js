// Делает значок приложения build/icon.ico из рисунка build/icon.svg.
// Запуск: npm run icon (нужен только после правки рисунка; готовый icon.ico лежит в проекте).
//
// Рисует страница скрытого окна Electron: она умеет превращать SVG в точки нужного размера.
// Файл .ico собирается здесь же: маленькие размеры лежат в нём несжатыми, 256 точек — как PNG.
const { app, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')

const BUILD = path.join(__dirname, '..', 'build')
const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]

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

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(BUILD, 'icon.svg'), 'utf8')
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
  await win.loadURL('about:blank')
  const drawn = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg)})
    await img.decode()
    const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s) }
    return ${JSON.stringify(SIZES)}.map((size) => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, size, size)
      return { size, rgba: base64(new Uint8Array(ctx.getImageData(0, 0, size, size).data.buffer)), png: canvas.toDataURL('image/png').split(',')[1] }
    })
  })()`)

  const images = drawn.map((item) => ({
    size: item.size,
    data: item.size === 256 ? Buffer.from(item.png, 'base64') : plain(item.size, Buffer.from(item.rgba, 'base64'))
  }))
  fs.writeFileSync(path.join(BUILD, 'icon.ico'), ico(images))
  fs.writeFileSync(path.join(BUILD, 'icon.png'), Buffer.from(drawn.find((item) => item.size === 256).png, 'base64'))
  for (const item of drawn.filter((d) => [16, 32, 48].includes(d.size))) {
    fs.writeFileSync(path.join(__dirname, '..', '.data', 'icon-' + item.size + '.png'), Buffer.from(item.png, 'base64'))
  }
  console.log('значок записан: build/icon.ico (' + SIZES.join(', ') + ' точек), build/icon.png')
  app.quit()
})
