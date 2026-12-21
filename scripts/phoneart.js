// Рисунки для телефона: стикеры, реакции, значок приложения и значок уведомления.
// Стикеры копируем без перекодирования. Реакции и значки рисуем из SVG.
//
//   npx electron scripts/phoneart.js      после правки рисунков; готовое лежит в git
const { app, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')

const ROOT = path.join(__dirname, '..')
const CONFIG = path.join(ROOT, 'renderer', 'src', 'entities', 'message', 'config')
const ASSETS = path.join(ROOT, 'mobile', 'assets')
const RES = path.join(ROOT, 'mobile', 'modules', 'kot-core', 'android', 'src', 'main', 'res')
const LIST = path.join(ROOT, 'mobile', 'src', 'shared', 'art', 'files.ts')

const REACTION = 144
// Значок приложения: 108 точек Android при самой большой плотности. Голова занимает среднюю часть: края система
// обрезает по своей форме — кругу, квадрату или «капле»
const ICON = 432
const HEAD = 0.6
// Значок уведомления: 24 точки Android при разной плотности экрана
const NOTICE = { mdpi: 24, hdpi: 36, xhdpi: 48, xxhdpi: 72, xxxhdpi: 96 }

// Рисует svg в квадрате size; scale — какую его часть занять; flat — оставить только силуэт белым: тёмные линии
// становятся прозрачными
function draw(win, file, size, { type = 'image/webp', scale = 1, flat = false } = {}) {
  const svg = fs.readFileSync(file, 'utf8')
  return win.webContents
    .executeJavaScript(`(async () => {
      const img = new Image()
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg)})
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = ${size}
      const ctx = canvas.getContext('2d')
      const side = ${size * scale}
      const from = (${size} - side) / 2
      ctx.drawImage(img, from, from, side, side)
      if (${flat}) {
        const data = ctx.getImageData(0, 0, ${size}, ${size})
        const px = data.data
        for (let i = 0; i < px.length; i += 4) {
          const light = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255
          px[i + 3] = px[i + 3] * Math.min(1, Math.max(0, (light - 0.25) / 0.2))
          px[i] = px[i + 1] = px[i + 2] = 255
        }
        ctx.putImageData(data, 0, 0)
      }
      return canvas.toDataURL(${JSON.stringify(type)}, 0.9).split(',')[1]
    })()`)
    .then((data) => Buffer.from(data, 'base64'))
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
  await win.loadURL('about:blank')

  const rows = {}
  let total = 0
  for (const kind of ['stickers', 'reactions']) {
    const ext = kind === 'stickers' ? '.webp' : '.svg'
    const out = path.join(ASSETS, kind)
    fs.rmSync(out, { recursive: true, force: true })
    fs.mkdirSync(out, { recursive: true })
    rows[kind] = []
    for (const name of fs.readdirSync(path.join(CONFIG, kind)).filter((name) => name.endsWith(ext)).sort()) {
      const file = path.join(CONFIG, kind, name)
      const data = kind === 'stickers' ? fs.readFileSync(file) : await draw(win, file, REACTION)
      const id = path.parse(name).name
      fs.writeFileSync(path.join(out, id + '.webp'), data)
      total += data.length
      rows[kind].push(`  './${kind}/${name}': require('../../../assets/${kind}/${id}.webp')`)
    }
  }
  fs.mkdirSync(path.dirname(LIST), { recursive: true })
  fs.writeFileSync(
    LIST,
    '// Этот файл пишет scripts/phoneart.js. Руками не править.\n' +
      '// Имена слева — те же, под которыми рисунки знает окно компьютера (entities/message/config)\n' +
      `export const STICKER_FILES: Record<string, number> = {\n${rows.stickers.join(',\n')}\n}\n\n` +
      `export const REACTION_FILES: Record<string, number> = {\n${rows.reactions.join(',\n')}\n}\n`
  )

  const portrait = path.join(ROOT, 'build', 'icon.svg')
  fs.writeFileSync(path.join(ASSETS, 'icon.png'), await draw(win, portrait, 256, { type: 'image/png' }))
  fs.writeFileSync(path.join(ASSETS, 'adaptive.png'), await draw(win, portrait, ICON, { type: 'image/png', scale: HEAD }))
  for (const [density, size] of Object.entries(NOTICE)) {
    const dir = path.join(RES, 'drawable-' + density)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'kot_notice.png'), await draw(win, path.join(ROOT, 'build', 'tray.svg'), size, { type: 'image/png', flat: true }))
  }
  console.log('рисунки для телефона: стикеров ' + rows.stickers.length + ', реакций ' + rows.reactions.length + ', ' + (total / 1e6).toFixed(1) + ' МБ; значок приложения и значок уведомления')
  app.quit()
})
