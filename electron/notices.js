// Уведомления системы о новых сообщениях и просьбах начать чат. Когда их показать и когда убрать, решает
// core/notices.js, одинаково с телефоном; здесь — само уведомление и выключатель в настройках.
//
// У каждого чата уведомление одно: новое сменяет прежнее. Звука у него нет: сообщение озвучивает окно, тем звуком,
// который человек выбрал. Нажали на уведомление — открывается этот чат.
// Выключатель лежит в папке данных, а не у страницы: уведомление бывает нужно раньше, чем она загрузится.
const fs = require('fs')
const { t } = require('../core/lang')

class Banners {
  // create   (параметры) — новое уведомление: { on, show, close }. Самопроверка подставляет своё
  // open     (чат) — нажали на уведомление; '' — чат не назван: Kot был закрыт код-паролем
  // file     где лежит выключатель
  constructor({ create, open, file }) {
    this.create = create
    this.open = open
    this.file = file
    this.shown = new Map() // чат -> уведомление
    this.on = true
    try {
      this.on = JSON.parse(fs.readFileSync(file, 'utf8')).messages !== false
    } catch {
      // Файла нет: выключателя ещё не касались
    }
  }

  // Просьбы core/notices.js: показать, убрать одно, убрать все
  async ask(what, params) {
    if (what === 'notice.show') this._show(params)
    else if (what === 'notice.hide') this._hide(params.tag)
    else if (what === 'notice.clear') this.clear()
  }

  _show({ tag, chat, title, text, count }) {
    this._hide(tag)
    const banner = this.create({ title: count > 1 ? title + ' (' + count + ')' : title, body: text, silent: true })
    banner.on('click', () => this.open(chat))
    this.shown.set(tag, banner)
    banner.show()
  }

  _hide(tag) {
    const banner = this.shown.get(tag)
    this.shown.delete(tag)
    if (banner !== undefined) banner.close()
  }

  clear() {
    for (const tag of [...this.shown.keys()]) this._hide(tag)
  }

  // action: state — включены ли уведомления, set — включить или выключить
  action(action, { on } = {}) {
    if (action === 'set') {
      this.on = on === true
      fs.writeFileSync(this.file, JSON.stringify({ messages: this.on }))
      if (!this.on) this.clear()
    } else if (action !== 'state') throw new Error(t('Неизвестная команда: {action}', { action }))
    return { on: this.on }
  }
}

module.exports = { Banners }
