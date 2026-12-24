// Своя коллекция картинок: гифки (core/gifs.js) и стикеры (core/stickers.js). Из неё картинку отправляют одним
// нажатием. Пополняют её сами: из переписки или файлом.
//
// Картинка коллекции — запись чата «Сохранённые» (core/saved.js): сама картинка и карточка { kind, hash }
// (core/cards.js). Поэтому коллекция сама, вместе с байтами, ходит между своими устройствами, и в сети для этого
// ничего нового не нужно. В ленте «Сохранённых» такие записи не показываются, а сборка, которая такого вида ещё
// не знает, покажет там картинку с понятной подписью.
//
// hash — BLAKE2b байтов: по нему видно, что такая картинка уже есть. Убрать картинку — убрать запись у всех
// (core/notes.js). Новые первыми: то, что добавили только что, скорее всего и отправят.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')

const { hex } = require('./base')
const { imageRef, MAX_IMAGE_SIDE } = require('./chat')
const { sniff } = require('./pictures')
const { checkOwn } = require('./imagesize')
const notes = require('./notes')
const { t } = require('./lang')

class Collection {
  // kind     вид карточки (core/cards.js)
  // mimes    какие картинки сюда ложатся
  // bytes    не больше стольких байтов
  // limit    больше не держим: каждая лежит на всех своих устройствах, а пролистать сотни трудно
  // caption  с какой подписью картинка уходит собеседнику
  // words    что сказать человеку: функции, потому что язык Kot меняется на ходу
  constructor(messenger, { kind, mimes, bytes, limit, caption = '', words }) {
    this.m = messenger
    this.queue = Promise.resolve() // картинки добавляются по одной: иначе две одинаковые легли бы обе
    Object.assign(this, { kind, mimes, bytes, limit, caption, words })
  }

  _locked(fn) {
    const run = this.queue.then(fn)
    this.queue = run.catch(() => {})
    return run
  }

  // Ложится ли сюда картинка из этого сообщения
  suits(entry) {
    return entry.image !== undefined && this.mimes.includes(entry.image.mime)
  }

  // Все картинки из всех чатов «Сохранённые» этого человека, новые первыми
  async _all() {
    const out = []
    for (const chat of this.m.saved.all()) {
      if (chat.feed === null) continue
      for (const entry of await chat.feed.cards(this.kind, this.m.identity)) {
        if (entry.image === undefined || !this.mimes.includes(entry.image.mime) || entry.removed !== undefined) continue
        out.push({ chat, entry })
      }
    }
    return out.sort((a, b) => b.entry.ts - a.entry.ts || b.entry.pos - a.entry.pos)
  }

  // Для окна: { chat, pos, id, width, height }. chat и pos называют картинку в send и remove, а саму её окно читает
  // как картинку любого сообщения (picture.read)
  _view({ chat, entry }) {
    return { chat: chat.id, pos: entry.pos, id: entry.id, width: entry.image.width, height: entry.image.height }
  }

  async list() {
    return (await this._all()).map((one) => this._view(one))
  }

  // Картинка сообщения на месте pos чата id: { bytes, mime, width, height }. bytes — null, пока она не скачана
  async _taken(id, pos) {
    const chat = this.m._chat(id)
    const entry = await this.m._message(chat, pos)
    if (!this.suits(entry)) throw new Error(this.words.wrong())
    const part = chat.partOf(entry.base)
    if (part === undefined) throw new Error(t('Чат ещё открывается'))
    const local = await part.pictures.load(entry.image)
    const { mime, width, height } = entry.image
    return { bytes: local.state === 'ready' ? b4a.from(local.bytes) : null, mime, width, height }
  }

  // Лежит ли уже здесь картинка этого сообщения: она сама, как в list, или null. Нескачанная — тоже null
  async find(id, pos) {
    const { bytes } = await this._taken(id, pos)
    if (bytes === null) return null
    const hash = hex(crypto.hash(bytes))
    const found = (await this._all()).find(({ entry }) => entry.card.hash === hash)
    return found === undefined ? null : this._view(found)
  }

  // Положить картинку из сообщения на месте pos чата id. Скачанной не до конца добавить нельзя
  async keep(id, pos) {
    const picture = await this._taken(id, pos)
    if (picture.bytes === null) throw new Error(this.words.coming())
    await this._put(picture)
  }

  // Положить картинку из файла. width и height — размеры, как их узнало окно; ядро сверяет только заголовок
  async add({ bytes, width, height } = {}) {
    if (!b4a.isBuffer(bytes) || bytes.byteLength === 0) throw new Error(t('Пустой файл'))
    const mime = sniff(bytes)
    if (!this.mimes.includes(mime)) throw new Error(this.words.wrong())
    for (const side of [width, height]) {
      if (!Number.isSafeInteger(side) || side < 1 || side > MAX_IMAGE_SIDE) throw new Error(this.words.sides())
    }
    await this._put({ bytes, mime, width, height })
  }

  async _put({ bytes, mime, width, height }) {
    if (bytes.byteLength > this.bytes) throw new Error(this.words.heavy(this.bytes / (1024 * 1024)))
    // Отправить её потом будет нельзя, а у собеседника она не откроется
    checkOwn(bytes, mime)
    return this._locked(async () => {
      const hash = hex(crypto.hash(bytes))
      const all = await this._all()
      if (all.some(({ entry }) => entry.card.hash === hash)) throw new Error(this.words.twice())
      if (all.length >= this.limit) throw new Error(this.words.full(this.limit))
      const chat = this.m._chat((await this.m.saved.open()).id)
      this.m.refuse(chat)
      const note = notes.carding({ kind: this.kind, hash })
      await chat.send(
        note.text,
        Date.now(),
        async (pictures) => {
          const image = imageRef({ ...(await pictures.put(bytes)), mime, width, height })
          if (image === null) throw new Error(this.words.failed())
          return image
        },
        note.fields
      )
      await chat.syncPictures()
    })
  }

  // Картинка коллекции на месте pos чата from — её запись, если она там есть
  async _one(from, pos) {
    const chat = this.m._chat(from)
    if (!chat.group || !this.m.saved.holds(chat)) throw new Error(this.words.absent())
    const entry = await this.m._message(chat, pos).catch(() => null)
    const own = entry !== null && entry.card !== undefined && entry.card.kind === this.kind
    if (!own || entry.image === undefined || !this.mimes.includes(entry.image.mime)) throw new Error(this.words.absent())
    return { chat, entry }
  }

  // Отправляет картинку коллекции в чат id. reply — место сообщения, на которое это ответ; null — не ответ
  async send(id, from, pos, reply = null) {
    const { chat, entry } = await this._one(from, pos)
    const part = chat.partOf(entry.base)
    const local = part === undefined ? null : await part.pictures.load(entry.image)
    if (local === null || local.state !== 'ready') throw new Error(this.words.away())
    const { mime, width, height } = entry.image
    await this.m.sendPicture(id, { bytes: b4a.from(local.bytes), mime, width, height, text: this.caption, reply })
  }

  // Убирает картинку из коллекции на всех своих устройствах. Там, куда её отправляли, она остаётся
  async remove(from, pos) {
    await this._one(from, pos)
    await this.m.remove(from, pos, 'all')
  }

  async close() {
    await this.queue
  }
}

module.exports = { Collection }
