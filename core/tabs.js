// Свои вкладки над списком чатов: «Работа», «Семья», «Непрочитанное». Одинаковы на всех своих устройствах,
// собеседники их не видят.
//
// Вкладка — это имя, чаты, отмеченные вручную, и три галочки:
//   personal   все чаты на двоих
//   groups     все группы
//   unread     только чаты, где есть новое. Если больше ничего не выбрано — все такие чаты
// Не выбрано ничего — вкладка пустая (до 0.25.0 в ней были все чаты)
// Сам список чатов вкладки собирает окно: ядро хранит только выбор человека.
//
// Порядок вкладок и какие из готовых спрятаны — отдельная запись, layout:
//   { order: [<id>…], hidden: ['personal' | 'groups'…], ts }
// В order стоят и готовые «Личные» и «Группы» (их id — personal и groups), и свои. «Все» всегда первая и в order
// не входит, спрятать её нельзя.
//
// Почему не в личной базе — так же, как закрепление (core/pins.js): новой записи сборки до 0.20.6 не знают,
// а правило базы должно быть одинаковым у всех сборок. Поэтому вкладки лежат на диске устройства и ходят
// к своим устройствам по каналу kot/devices (core/handover.js):
//   { type: 'tabs', tabs: { <id>: <вкладка> }, layout }   всё разом. Сборки до 0.20.6 его не замечают
// Слушаем только своё устройство, которому верим (trustsLink в core/keyring.js).
//
// Чаты во вкладке названы ключами закрепления: g<имя группы> или p<личность собеседника> — они одинаковы
// на всех своих устройствах, хотя id чата у каждого свой.
//
// Вкладку и порядок меняют с разных устройств и не всегда на связи, поэтому каждая запись целиком:
// из двух верна более поздняя, а при равном времени — та, что больше как текст. Итог не зависит от того,
// в каком порядке дошли сообщения. Удалённая вкладка остаётся записью { gone: true, ts }: иначе устройство,
// которое долго не было на связи, вернуло бы её.
//
// На диске, в хранилище устройства (core/localdb.js): tab/<id> — вкладка, tabs-layout — порядок
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const { isPinKey } = require('./pins')
const { t } = require('./lang')

// Готовые вкладки, которые можно спрятать и переставить. «Все» сюда не входит
const BUILT_IN = ['personal', 'groups']
// Своих вкладок одновременно не больше этого; записей вместе с удалёнными — не больше MAX_RECORDS:
// чужое устройство могло бы прислать сколько угодно
const MAX_TABS = 32
const MAX_RECORDS = 256
const MAX_NAME = 40
const MAX_CHATS = 4096

const isTabId = (id) => typeof id === 'string' && /^t[0-9a-f]{16}$/.test(id)
const isStamp = (ts) => Number.isSafeInteger(ts) && ts > 0
const isFlag = (value) => typeof value === 'boolean'

// Имя вкладки: без пробелов по краям, не пустое и не длиннее MAX_NAME знаков
function tabName(name) {
  if (typeof name !== 'string') return null
  const text = name.replace(/\s+/g, ' ').trim()
  return text === '' || Array.from(text).length > MAX_NAME ? null : text
}

// Вкладка из сети или с диска, проверенная и в одном виде; null — негодная
function cleanTab(value) {
  if (value === null || typeof value !== 'object' || !isStamp(value.ts)) return null
  if (value.gone === true) return { gone: true, ts: value.ts }
  const name = tabName(value.name)
  if (name === null || !Array.isArray(value.chats) || value.chats.length > MAX_CHATS) return null
  if (!isFlag(value.personal) || !isFlag(value.groups) || !isFlag(value.unread)) return null
  if (!value.chats.every(isPinKey)) return null
  const chats = [...new Set(value.chats)].sort()
  return { name, chats, personal: value.personal, groups: value.groups, unread: value.unread, ts: value.ts }
}

// Порядок из сети или с диска; null — негодный
function cleanLayout(value) {
  if (value === null || typeof value !== 'object' || !isStamp(value.ts)) return null
  if (!Array.isArray(value.order) || value.order.length > MAX_RECORDS + BUILT_IN.length) return null
  if (!Array.isArray(value.hidden) || value.hidden.length > BUILT_IN.length) return null
  if (!value.order.every((id) => BUILT_IN.includes(id) || isTabId(id))) return null
  if (!value.hidden.every((id) => BUILT_IN.includes(id))) return null
  return { order: [...new Set(value.order)], hidden: BUILT_IN.filter((id) => value.hidden.includes(id)), ts: value.ts }
}

// Какая из двух записей верна: более поздняя, при равном времени — большая как текст
const newer = (next, old) => old === undefined || old === null || next.ts > old.ts || (next.ts === old.ts && JSON.stringify(next) > JSON.stringify(old))

class Tabs {
  constructor(messenger) {
    this.m = messenger
    this.records = new Map() // id -> вкладка или { gone, ts }
    this.layout = null // { order, hidden, ts }; null — человек ещё ничего не менял
    this.writes = Promise.resolve() // записи на диск идут по одной
    this.closed = false
  }

  async open() {
    for (const { key, value } of await this.m.db.range({ gte: 'tab/', lt: 'tab0' })) {
      const id = key.slice('tab/'.length)
      const tab = isTabId(id) ? cleanTab(value) : null
      if (tab !== null) this.records.set(id, tab)
    }
    this.layout = cleanLayout(await this.m.db.get('tabs-layout'))
  }

  async close() {
    this.closed = true
    await this.writes
  }

  // Что видит окно: свои вкладки (без удалённых) и порядок всех, кроме «Все». Вкладка, которой нет в порядке
  // (её создали на другом устройстве, а порядок ещё не дошёл), встаёт в конец; готовая — на своё место
  list() {
    const live = [...this.records].filter(([, tab]) => !tab.gone)
    const known = new Set([...BUILT_IN, ...live.map(([id]) => id)])
    const order = (this.layout === null ? [] : this.layout.order).filter((id) => known.has(id))
    for (const id of BUILT_IN) if (!order.includes(id)) order.splice(BUILT_IN.indexOf(id), 0, id)
    for (const [id] of live.sort((a, b) => a[1].ts - b[1].ts || (a[0] < b[0] ? -1 : 1))) if (!order.includes(id)) order.push(id)
    const tabs = live.map(([id, tab]) => ({ id, name: tab.name, chats: tab.chats, personal: tab.personal, groups: tab.groups, unread: tab.unread }))
    return { tabs, order, hidden: this.layout === null ? [] : this.layout.hidden }
  }

  // Новая вкладка (без id) или правка своей. Возвращает id
  async save(input) {
    if (input === null || typeof input !== 'object') throw new Error(t('Нет вкладки'))
    const name = tabName(input.name)
    if (name === null) throw new Error(t('Назовите вкладку: от 1 до {maxName} знаков', { maxName: MAX_NAME }))
    const chats = Array.isArray(input.chats) ? input.chats : []
    if (chats.length > MAX_CHATS || !chats.every(isPinKey)) throw new Error(t('Во вкладку можно добавить только известные чаты'))
    let id = input.id
    if (id === undefined || id === null) {
      if (this.list().tabs.length >= MAX_TABS) throw new Error(t('Своих вкладок может быть не больше {maxTabs}', { maxTabs: MAX_TABS }))
      if (this.records.size >= MAX_RECORDS) throw new Error(t('Слишком много вкладок'))
      id = 't' + b4a.toString(crypto.randomBytes(8), 'hex')
    } else {
      const old = isTabId(id) ? this.records.get(id) : undefined
      if (old === undefined || old.gone) throw new Error(t('Такой вкладки нет'))
    }
    const tab = cleanTab({ name, chats, personal: input.personal === true, groups: input.groups === true, unread: input.unread === true, ts: this._stamp(this.records.get(id)) })
    this.records.set(id, tab)
    const changes = [['tab/' + id, tab]]
    // Новая вкладка встаёт в конец ряда
    const { order, hidden } = this.list()
    if (this.layout === null || !this.layout.order.includes(id)) {
      this.layout = { order, hidden, ts: this._stamp(this.layout) }
      changes.push(['tabs-layout', this.layout])
    }
    this._changed(changes)
    await this._save(changes)
    return id
  }

  // Удалить свою вкладку. Чаты из неё никуда не деваются
  async remove(id) {
    const old = isTabId(id) ? this.records.get(id) : undefined
    if (old === undefined || old.gone) throw new Error(t('Такой вкладки нет'))
    const mark = { gone: true, ts: this._stamp(old) }
    this.records.set(id, mark)
    const changes = [['tab/' + id, mark]]
    this._changed(changes)
    await this._save(changes)
  }

  // Новый порядок и какие готовые спрятаны. order — все вкладки, кроме «Все»; неизвестные пропускаются
  async arrange({ order, hidden } = {}) {
    if (!Array.isArray(order) || !Array.isArray(hidden)) throw new Error(t('Нет порядка вкладок'))
    const layout = cleanLayout({ order, hidden, ts: this._stamp(this.layout) })
    if (layout === null) throw new Error(t('Такого порядка вкладок не бывает'))
    this.layout = layout
    const changes = [['tabs-layout', layout]]
    this._changed(changes)
    await this._save(changes)
  }

  // Время новой записи — не раньше прежней, даже если часы ушли назад
  _stamp(old) {
    return Math.max(this.m.now(), old === undefined || old === null ? 0 : old.ts + 1)
  }

  // Своё устройство на связи и мы ему верим (review в core/keyring.js): сказать ему всё.
  // Сказанное раньше, чем мы ему поверили, разбираем сейчас
  share(link) {
    if (this.closed) return
    const later = link.tabsLater
    if (later !== undefined && later !== null) {
      link.tabsLater = null
      this.heard(later)
    }
    link.say({ type: 'tabs', tabs: Object.fromEntries(this.records), layout: this.layout }, 'tabs')
  }

  // Вкладки и порядок от своего устройства
  heard(message) {
    if (this.closed || message === null || typeof message !== 'object') return
    const changes = []
    if (message.tabs !== null && typeof message.tabs === 'object') {
      const entries = Object.entries(message.tabs)
      if (entries.length <= MAX_RECORDS) {
        for (const [id, value] of entries) {
          const tab = isTabId(id) ? cleanTab(value) : null
          if (tab === null || !newer(tab, this.records.get(id))) continue
          if (!this.records.has(id) && this.records.size >= MAX_RECORDS) continue
          this.records.set(id, tab)
          changes.push(['tab/' + id, tab])
        }
      }
    }
    const layout = message.layout === undefined || message.layout === null ? null : cleanLayout(message.layout)
    if (layout !== null && newer(layout, this.layout)) {
      this.layout = layout
      changes.push(['tabs-layout', layout])
    }
    if (changes.length === 0) return
    this._changed(changes)
    this._save(changes).catch(() => {})
  }

  // Окно перечитывает вкладки вместе со списком чатов; остальные свои устройства узнают через review
  _changed() {
    this.m.emit('chats')
    this.m.keyring.review()
  }

  _save(list) {
    const run = this.writes.then(async () => {
      const batch = this.m.db.batch()
      for (const [key, value] of list) batch.put(key, value)
      await batch.flush()
    })
    this.writes = run.catch((err) => {
      if (!this.closed) this.m.emit('warning', 'вкладки: ' + err.message)
    })
    return run
  }
}

module.exports = { Tabs, isTabId, BUILT_IN, MAX_TABS, MAX_NAME }
