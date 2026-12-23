// Непрочитанное на кнопке Kot в панели задач Windows: кружок с числом в углу кнопки, от десяти — «9+». Красный,
// а при «Не беспокоить» серый: число видно, но не зовёт. То же, что на мануле в трее (setUnread в electron/main.js).
//
// Кружок Windows рисует сама поверх значка, наше дело — дать ей картинку. Она есть, только пока у окна есть кнопка:
// крестик прячет окно в трей, кнопка пропадает вместе с кружком, а у вернувшегося окна она новая и пустая. Поэтому
// после показа окна кружок ставим ещё раз. Когда именно Windows заведёт кнопку, Electron не говорит: повторяем и чуть позже.
//
// Картинки — в electron/badge: файл на размер (16.png при обычном масштабе экрана, 32.png при двойном), в нём в ряд
// красные 1–9 и «9+», за ними такие же серые. Рисует их npm run icon.
const { nativeImage, screen } = require('electron')
const path = require('path')
const { t } = require('../core/lang')

const SIZES = [16, 20, 24, 32]
const LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '9plus']
const NAMES = ['unread', 'quiet'].flatMap((kind) => LABELS.map((label) => kind + '-' + label))
const AGAIN = [0, 500, 2000] // через сколько миллисекунд после показа окна поставить кружок снова

class Badge {
  constructor() {
    this.win = null
    this.name = null // unread-3, quiet-9plus…; null — непрочитанного нет
    this.count = 0
    this.timers = []
  }

  // Новое окно: кружок на его кнопку ставим и сейчас, и каждый раз, как окно покажут
  attach(win) {
    this.win = win
    const again = () => {
      this.timers.forEach(clearTimeout)
      this.timers = AGAIN.map((ms) => setTimeout(() => this.draw(), ms))
    }
    win.on('show', again)
    win.on('restore', again)
    win.on('closed', () => this.timers.forEach(clearTimeout))
    // Масштаб экрана сменили: нужен другой размер
    screen.on('display-metrics-changed', () => this.draw())
    again()
  }

  set(name, count) {
    this.name = name
    this.count = count
    this.draw()
  }

  // Картинка под нынешний масштаб экрана с панелью задач; имени нет среди наших — null
  image(name) {
    const index = NAMES.indexOf(name)
    if (index === -1) return null
    const wanted = 16 * screen.getPrimaryDisplay().scaleFactor
    const size = SIZES.find((one) => one >= wanted) || SIZES[SIZES.length - 1]
    return nativeImage.createFromPath(path.join(__dirname, 'badge', size + '.png')).crop({ x: index * size, y: 0, width: size, height: size })
  }

  draw() {
    if (this.win === null || this.win.isDestroyed()) return
    const image = this.name === null ? null : this.image(this.name)
    this.win.setOverlayIcon(image, image === null ? '' : t('Непрочитанных: {count}', { count: this.count }))
  }
}

module.exports = { Badge, NAMES }
