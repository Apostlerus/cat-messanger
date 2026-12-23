// Показ экрана в звонке. Что показать, человек выбирает в окне Kot: этот модуль даёт список экранов и окон
// с картинками-превью. Выбранный источник страница может получить через getDisplayMedia только один раз и только
// в ближайшие секунды после выбора. В остальное время снимать экран ей нельзя, как и раньше. Звук компьютера
// не передаётся (docs/decisions.md, «показ экрана»).
//
// В самопроверке настоящий экран не снимается никогда. Вместо экранов и окон — скрытые окна с нарисованной
// картинкой, у каждого свой цвет: так проверка видит, какой из них дошёл собеседнику
const { BrowserWindow, desktopCapturer, nativeImage } = require('electron')
const { t } = require('../core/lang')

// Сколько ждать, пока страница попросит выбранный источник
const CHOICE_TIME = 10000
// Размер картинки-превью в списке
const THUMBNAIL = { width: 320, height: 180 }

// Подставные источники самопроверки: имя, вид и цвет фона
const TEST_SOURCES = [
  { id: 'test:screen', name: 'Весь экран', kind: 'screen', color: '#2e7d32' },
  { id: 'test:window', name: 'Окно для проверки', kind: 'window', color: '#1565c0' }
]

const testPage = (name, color) =>
  'data:text/html;charset=utf-8,' +
  encodeURIComponent(
    `<!doctype html><body style="margin:0;background:${color};color:#fff;font:48px sans-serif;display:grid;place-items:center;height:100vh">` +
      `<div>${name}<div id="frame" style="font-size:24px"></div></div>` +
      // Картинка меняется: из окна, где ничего не меняется, кадры не идут
      `<script>let count = 0; setInterval(() => { frame.textContent = 'кадр ' + ++count }, 100)</script></body>`
  )

class ScreenShare {
  // test — подставные источники вместо настоящих (самопроверка); own — окно Kot: себя в списке не показываем
  constructor({ test = false, own = () => null } = {}) {
    this.test = test
    this.own = own
    // Что было в последнем списке: выбрать можно только из него
    this.listed = new Map()
    // Выбор человека, который ещё не забрали: { id, name, at }
    this.chosen = null
    this.windows = new Map()
  }

  // Экраны и окна, которые можно показать: [{ id, name, kind: 'screen' | 'window', thumbnail, icon }]
  async sources() {
    const list = this.test ? await this.testSources() : await this.realSources()
    this.listed = new Map(list.map((one) => [one.id, one.name]))
    return list
  }

  // Человек выбрал, что показать
  choose(id) {
    const name = this.listed.get(id)
    if (name === undefined) throw new Error(t('Этого экрана или окна уже нет. Выберите ещё раз'))
    this.chosen = { id, name, at: Date.now() }
    return { name }
  }

  // Есть ли свежий выбор: только тогда странице можно спросить разрешение снимать экран
  pending() {
    return this.chosen !== null && Date.now() - this.chosen.at < CHOICE_TIME
  }

  // Что отдать странице на её просьбу. Выбор забирается: второй раз тот же источник без нового выбора не дают
  take() {
    if (!this.pending()) return null
    const { id, name } = this.chosen
    this.chosen = null
    if (!this.test) return { video: { id, name } }
    const win = this.windows.get(id)
    return win && !win.isDestroyed() ? { video: win.webContents.mainFrame } : null
  }

  // Звонок кончился или окно заблокировали: несобранный выбор больше не нужен
  forget() {
    this.chosen = null
  }

  close() {
    for (const win of this.windows.values()) if (!win.isDestroyed()) win.destroy()
    this.windows.clear()
  }

  async realSources() {
    const all = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: THUMBNAIL, fetchWindowIcons: true })
    // Номер окна Kot. Хвост после второго двоеточия у Electron и у списка источников бывает разный
    const own = String(this.own() || '').split(':')[1] || null
    const screens = all.filter(({ id }) => id.startsWith('screen:'))
    const list = []
    screens.forEach((one, i) => {
      list.push({ id: one.id, name: screens.length === 1 ? t('Весь экран') : t('Экран {i}', { i: i + 1 }), kind: 'screen', thumbnail: picture(one.thumbnail), icon: '' })
    })
    for (const one of all) {
      if (!one.id.startsWith('window:') || one.id.split(':')[1] === own) continue
      // Окно, которое нечем показать: свёрнутое или пустое
      if (one.thumbnail.isEmpty()) continue
      list.push({ id: one.id, name: one.name || t('Окно без названия'), kind: 'window', thumbnail: picture(one.thumbnail), icon: one.appIcon && !one.appIcon.isEmpty() ? one.appIcon.resize({ width: 32 }).toDataURL() : '' })
    }
    return list
  }

  async testSources() {
    const list = []
    for (const { id, name, kind, color } of TEST_SOURCES) {
      let win = this.windows.get(id)
      if (!win || win.isDestroyed()) {
        win = new BrowserWindow({ show: false, width: 1280, height: 720, webPreferences: { backgroundThrottling: false } })
        await win.loadURL(testPage(name, color))
        this.windows.set(id, win)
      }
      // Снять скрытое окно, которое ни разу не показывали, Electron не может (UnknownVizError).
      // Превью рисуется его цветом: по нему в проверке видно, то ли окно дошло собеседнику
      list.push({ id, name, kind, thumbnail: picture(filled(color)), icon: '' })
    }
    return list
  }
}

// Картинка размером с превью, залитая цветом '#rrggbb'
function filled(color) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  const pixels = Buffer.alloc(THUMBNAIL.width * THUMBNAIL.height * 4)
  for (let at = 0; at < pixels.length; at += 4) pixels.set([b, g, r, 255], at)
  return nativeImage.createFromBitmap(pixels, THUMBNAIL)
}

// Превью для списка: JPEG легче PNG в несколько раз, а картинка тут только чтобы узнать окно
const picture = (image) => (image.isEmpty() ? '' : 'data:image/jpeg;base64,' + image.toJPEG(75).toString('base64'))

module.exports = { ScreenShare }
