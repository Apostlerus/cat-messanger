// Свои гифки (с 0.26.0): коллекция, из которой гифку отправляют одним нажатием, как стикер. Пополняют её сами:
// гифкой из переписки («В гифки») или файлом. Поиска гифок нет: Tenor закрыл доступ другим программам 30.06.2026,
// а другие такие службы видели бы, что и когда человек ищет.
//
// Гифка коллекции — запись чата «Сохранённые» (core/saved.js): картинка и карточка { kind: 'gif', hash }
// (core/cards.js). Поэтому коллекция сама, вместе с байтами, ходит между своими устройствами, и в сети для этого
// ничего нового не нужно. В ленте «Сохранённых» такие записи не показываются, а сборка до 0.26.0 покажет там гифку
// с подписью «🎬 Гифка из ваших гифок».
//
// hash — BLAKE2b байтов: по нему видно, что такая гифка уже есть. Убрать гифку — убрать запись у всех (core/notes.js).
// Новые первыми: гифку, которую добавили только что, скорее всего и отправят.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')

const { hex } = require('./base')
const { imageRef, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } = require('./chat')
const { sniff } = require('./pictures')
const { checkOwn } = require('./imagesize')
const { isGif } = require('./cards')
const notes = require('./notes')
const { t } = require('./lang')

// Больше не держим: каждая лежит на всех своих устройствах, а пролистать сотни гифок в панели трудно
const MAX_GIFS = 200
const MIME = 'image/gif'

class Gifs {
  constructor(messenger) {
    this.m = messenger
    this.queue = Promise.resolve() // гифки добавляются по одной: иначе две одинаковые легли бы обе
  }

  _locked(fn) {
    const run = this.queue.then(fn)
    this.queue = run.catch(() => {})
    return run
  }

  // Все гифки из всех чатов «Сохранённые» этого человека, новые первыми
  async _all() {
    const out = []
    for (const chat of this.m.saved.all()) {
      if (chat.feed === null) continue
      for (const entry of await chat.feed.cards('gif', this.m.identity)) {
        if (entry.image === undefined || entry.image.mime !== MIME || entry.removed !== undefined) continue
        out.push({ chat, entry })
      }
    }
    return out.sort((a, b) => b.entry.ts - a.entry.ts || b.entry.pos - a.entry.pos)
  }

  // Для окна: [{ chat, pos, id, width, height }]. chat и pos называют гифку в send и remove,
  // а картинку окно читает как картинку любого сообщения (picture.read)
  async list() {
    return (await this._all()).map(({ chat, entry }) => ({ chat: chat.id, pos: entry.pos, id: entry.id, width: entry.image.width, height: entry.image.height }))
  }

  // Гифка из сообщения на месте pos чата id. Скачанной не до конца добавить нельзя
  async keep(id, pos) {
    const chat = this.m._chat(id)
    const entry = await this.m._message(chat, pos)
    if (entry.image === undefined || entry.image.mime !== MIME) throw new Error(t('Это не гифка'))
    const part = chat.partOf(entry.base)
    if (part === undefined) throw new Error(t('Чат ещё открывается'))
    const local = await part.pictures.load(entry.image)
    if (local.state !== 'ready') throw new Error(t('Гифка ещё не скачалась'))
    await this._put(b4a.from(local.bytes), entry.image.width, entry.image.height)
  }

  // Гифка из файла. width и height — размеры, как их узнало окно; ядро сверяет только заголовок
  async add({ bytes, width, height } = {}) {
    if (!b4a.isBuffer(bytes) || bytes.byteLength === 0) throw new Error(t('Пустой файл'))
    if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error(t('Гифка больше {maxImageBytes} МБ', { maxImageBytes: MAX_IMAGE_BYTES / (1024 * 1024) }))
    if (sniff(bytes) !== MIME) throw new Error(t('Это не гифка'))
    for (const side of [width, height]) {
      if (!Number.isSafeInteger(side) || side < 1 || side > MAX_IMAGE_SIDE) throw new Error(t('Неверные размеры гифки'))
    }
    await this._put(bytes, width, height)
  }

  _put(bytes, width, height) {
    // Отправить её потом будет нельзя, а у собеседника она не откроется
    checkOwn(bytes, MIME)
    return this._locked(async () => {
      const hash = hex(crypto.hash(bytes))
      const all = await this._all()
      if (all.some(({ entry }) => entry.card.hash === hash)) throw new Error(t('Эта гифка уже есть в ваших гифках'))
      if (all.length >= MAX_GIFS) throw new Error(t('Гифок уже {maxGifs}: уберите те, что не нужны', { maxGifs: MAX_GIFS }))
      const chat = this.m._chat((await this.m.saved.open()).id)
      this.m.refuse(chat)
      const note = notes.carding({ kind: 'gif', hash })
      await chat.send(
        note.text,
        Date.now(),
        async (pictures) => {
          const image = imageRef({ ...(await pictures.put(bytes)), mime: MIME, width, height })
          if (image === null) throw new Error(t('Гифку не удалось записать'))
          return image
        },
        note.fields
      )
      await chat.syncPictures()
    })
  }

  // Гифка коллекции на месте pos чата from — её запись, если она там есть
  async _gif(from, pos) {
    const chat = this.m._chat(from)
    if (!chat.group || !this.m.saved.holds(chat)) throw new Error(t('Такой гифки нет'))
    const entry = await this.m._message(chat, pos).catch(() => null)
    if (entry === null || !isGif(entry) || entry.image === undefined || entry.image.mime !== MIME) throw new Error(t('Такой гифки нет'))
    return { chat, entry }
  }

  // Отправляет гифку коллекции в чат id. reply — место сообщения, на которое это ответ; null — не ответ
  async send(id, from, pos, reply = null) {
    const { chat, entry } = await this._gif(from, pos)
    const part = chat.partOf(entry.base)
    const local = part === undefined ? null : await part.pictures.load(entry.image)
    if (local === null || local.state !== 'ready') throw new Error(t('Гифка ещё не скачалась на это устройство'))
    const { width, height } = entry.image
    await this.m.sendPicture(id, { bytes: b4a.from(local.bytes), mime: MIME, width, height, reply })
  }

  // Убирает гифку из коллекции на всех своих устройствах. Там, куда её отправляли, она остаётся
  async remove(from, pos) {
    await this._gif(from, pos)
    await this.m.remove(from, pos, 'all')
  }

  async close() {
    await this.queue
  }
}

module.exports = { Gifs, MAX_GIFS }
