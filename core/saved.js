// Чат «Сохранённые» (с 0.21.0): заметки человека самому себе, списки дел, напоминания, пароли и сообщения,
// сохранённые из других чатов.
//
// Это группа из одного человека: её лента, файлы, поиск, правка и удаление уже есть, а ключи ходят между своими
// устройствами, как у любой группы (core/groups.js). От остальных групп её отличает отметка saved в записи о группе.
// Сборка до 0.21.0 отметки не знает и показывает обычную группу «Сохранённые» с понятными текстами.
//
// Чат заводится, когда его открыли впервые, а не при запуске: к этому времени устройства обычно уже встретились, и второе
// берёт чат первого. Если каждое всё же завело свой, пока они были порознь, верен созданный раньше. Второй, пока он
// пуст, не показывается, а если в нём уже писали — стоит в списке рядом, и ничего не пропадает.
//
// Пароли не показывают окну вместе с лентой (view): их отдаёт reveal, а его зовёт только главный процесс, когда человек
// ввёл код-пароль.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')

const { hex } = require('./base')
const { imageRef } = require('./chat')
const attach = require('./attach')
const notes = require('./notes')
const cards = require('./cards')
const { t } = require('./lang')

const TITLE = 'Сохранённые'

const newItemId = () => hex(crypto.randomBytes(8))

class Saved {
  constructor(messenger) {
    this.m = messenger
    this.queue = Promise.resolve() // чат заводится, а карточки меняются по очереди
    this.checked = new Set() // чаты, в которых уже перечитано то, что приняла прежняя сборка
    this.closed = false
  }

  // Чат ли «Сохранённые» эта группа. Если в неё кого-то позвали со сборки до 0.21.0, это уже обычная группа:
  // карточек от других людей здесь не бывает
  is(record) {
    if (record === null || record.saved !== true || record.state !== 'in') return false
    const chat = this.m.groups.chat(record)
    return chat === null || chat.now === null || (chat.now.people || []).every((person) => person.key === this.m.identity)
  }

  holds(chat) {
    return this.is(this.m.groups.get(chat.gid))
  }

  // Открытые чаты «Сохранённые», верный первым: он создан раньше остальных
  all() {
    const groups = this.m.groups
    return [...groups.records.values()]
      .filter((record) => this.is(record) && groups.chat(record) !== null)
      .sort((a, b) => a.createdAt - b.createdAt || (a.gid < b.gid ? -1 : 1))
      .map((record) => groups.chat(record))
  }

  // Лишний ли это чат «Сохранённые»: не верный и пустой
  async spare(chat) {
    const list = this.all()
    if (list.length < 2 || !list.includes(chat) || list[0] === chat) return false
    return (await chat.feed.visible({ me: this.m.identity })).every((entry) => entry.event !== undefined)
  }

  // Чаты открыты: перечитать в них то, что пришло, пока на этом устройстве была сборка до 0.21.0
  async start() {
    for (const chat of this.all()) await this._recheck(chat)
  }

  // Своё устройство сказало, что эта группа — «Сохранённые»
  async found(record) {
    const chat = this.m.groups.chat(record)
    if (chat !== null) await this._recheck(chat)
    this.m.reminders.soon()
  }

  async _recheck(chat) {
    if (this.checked.has(chat.id) || chat.feed === null) return
    this.checked.add(chat.id)
    await chat.feed.recheck().catch((err) => {
      this.checked.delete(chat.id)
      if (!this.closed) this.m.emit('warning', 'сохранённые: ' + err.message)
    })
  }

  _locked(fn) {
    const run = this.queue.then(fn)
    this.queue = run.catch(() => {})
    return run
  }

  // Чат «Сохранённые»; если его ещё нет, заводит. Возвращает { id }
  open() {
    return this._locked(async () => {
      const [chat] = this.all()
      if (chat !== undefined) return { id: chat.id }
      // Запись уже пришла с другого своего устройства, а ключей ещё нет: второй чат заводить рано
      if ([...this.m.groups.records.values()].some((record) => this.is(record))) throw new Error(t('«Сохранённые» ещё приходят с другого вашего устройства'))
      return this.m.groups.create(TITLE, [], { saved: true })
    })
  }

  // ------------------------------------------------------------------ карточки

  // Новая запись: список дел, напоминание или пароль. Время — по часам устройства
  async add(card) {
    const made = cards.make(card, null, this.m.now(), newItemId)
    const { id } = await this.open()
    const chat = this.m._chat(id)
    this.m.refuse(chat)
    const note = notes.carding(made)
    await chat.send(note.text, Date.now(), null, note.fields)
    return { id }
  }

  // Меняет карточку на месте pos: change(card) даёт новую; null — менять нечего
  _change(id, pos, kind, change) {
    return this._locked(async () => {
      const chat = this.m._chat(id)
      if (!this.holds(chat)) throw new Error(t('Это есть только в «Сохранённых»'))
      this.m.refuse(chat)
      const entry = await this.m._message(chat, pos)
      if (entry.card === undefined || (kind !== null && entry.card.kind !== kind)) throw new Error(t('Такой записи здесь нет'))
      const next = change(entry.card)
      if (next === null || JSON.stringify(next) === JSON.stringify(entry.card)) return
      const note = notes.recard(entry, next)
      await chat.send(note.text, Date.now(), null, note.fields)
    })
  }

  edit(id, pos, card) {
    return this._change(id, pos, null, (old) => cards.make(card, old, this.m.now(), newItemId))
  }

  // Отметить дело item выполненным (on) или снять отметку
  tick(id, pos, item, on) {
    return this._change(id, pos, 'todo', (card) => cards.tick(card, String(item), on, this.m.now()))
  }

  // Напоминание выполнено; повторяющееся ждёт следующего раза
  done(id, pos) {
    return this._change(id, pos, 'remind', (card) => (card.done === null ? cards.finish(card, this.m.now()) : null))
  }

  // until: '10m', '1h' или 'tomorrow'
  snooze(id, pos, until) {
    return this._change(id, pos, 'remind', (card) => cards.snooze(card, until, this.m.now()))
  }

  // Карточка для окна. Вместо пароля — только то, что он есть, вместо заметки к нему — есть ли она
  view(entry) {
    const card = entry.card
    // Картинки коллекций в ленте не стоят: они в панели «Гифки» и «Стикеры» (core/collection.js)
    if (card === undefined || cards.isCollected(entry)) return null
    if (card.kind === 'todo') return { kind: 'todo', title: card.title, items: cards.shown(card).map(({ id, text, done }) => ({ id, text, done })) }
    if (card.kind === 'remind') return { kind: 'remind', text: card.text, at: card.at, plan: card.plan, repeat: card.repeat, done: card.done }
    return { kind: 'secret', title: card.title, login: card.login, site: card.site, noted: card.note !== '' }
  }

  // Пароль и заметка к нему
  async reveal(id, pos) {
    const chat = this.m._chat(id)
    if (!this.holds(chat)) throw new Error(t('Пароли есть только в «Сохранённых»'))
    const entry = await this.m._message(chat, pos)
    if (entry.card === undefined || entry.card.kind !== 'secret') throw new Error(t('Здесь нет пароля'))
    return { password: entry.card.password, note: entry.card.note }
  }

  // ------------------------------------------------------------------ «В сохранённые»

  // Кладёт сюда копию сообщения на месте pos чата id: текст, картинку, файл или голосовое. Байты копируются,
  // поэтому копия останется, даже если сообщение потом уберут. Скачанного не до конца сохранить нельзя
  async keep(id, pos) {
    const m = this.m
    const chat = m._chat(id)
    if (chat.group && this.holds(chat)) throw new Error(t('Это сообщение уже в «Сохранённых»'))
    const entry = await m._message(chat, pos)
    const from = await this._from(chat, entry)
    const part = chat.partOf(entry.base)
    if (part === undefined) throw new Error(t('Чат ещё открывается'))
    const target = m._chat((await this.open()).id)
    m.refuse(target)

    if (entry.image !== undefined) {
      const local = await part.pictures.load(entry.image)
      if (local.state !== 'ready') throw new Error(t('Картинка ещё не скачалась'))
      const { mime, width, height } = entry.image
      const note = notes.kept(from, entry.text)
      await target.send(
        note.text,
        Date.now(),
        async (pictures) => {
          const image = imageRef({ ...(await pictures.put(local.bytes)), mime, width, height })
          if (image === null) throw new Error(t('Картинку не удалось записать'))
          return image
        },
        note.fields
      )
      await target.syncPictures()
      return
    }

    if (entry.file !== undefined) {
      if ((await chat.feed.fileState(pos)) !== 'ready' || !(await part.pictures.has(entry.file))) throw new Error(t('Сначала скачайте этот файл'))
      const { name, mime, byteLength } = entry.file
      await target.send('', Date.now(), null, async (pictures) => {
        const place = await pictures.putStream(part.pictures.blocks(entry.file))
        const file = place.byteLength === byteLength ? attach.fileRef({ ...place, name, mime }) : null
        if (file === null) throw new Error(t('Файл не удалось записать'))
        return notes.attached({ file }, entry.text, null, from)
      })
      await target.syncFiles()
      return
    }

    if (entry.voice !== undefined) {
      const { mime, duration, wave } = entry.voice
      const local = await part.pictures.load(entry.voice, (bytes) => attach.sniffAudio(bytes) === mime)
      if (local.state !== 'ready') throw new Error(t('Голосовое ещё не скачалось'))
      await target.send('', Date.now(), null, async (pictures) => {
        const voice = attach.voiceRef({ ...(await pictures.put(b4a.from(local.bytes))), mime, duration, wave })
        if (voice === null) throw new Error(t('Запись не удалось сохранить'))
        return notes.attached({ voice }, entry.text, null, from)
      })
      await target.syncFiles()
      return
    }

    if (entry.text === '') throw new Error(t('Сохранять здесь нечего'))
    const note = notes.kept(from, entry.text)
    if (entry.preview === undefined) return target.send(note.text, Date.now(), null, note.fields)
    // Превью ссылки сохраняется вместе с сообщением: к сайту второй раз не ходим
    const { image, ...preview } = entry.preview
    const data = image === null ? null : await chat.feed.previewImage(pos)
    await target.send(note.text, Date.now(), null, { ...note.fields, preview: data === null ? preview : { ...preview, image: { ...image, data } } })
  }

  // Откуда сохранено: имена такие, какими человек видит их сейчас
  async _from(chat, entry) {
    const info = await chat.info()
    const named = (person) => notes.cut(person.contactName || person.name || person.peerName || t('собеседник'), 200)
    const mine = entry.identity === this.m.identity
    if (!chat.group) {
      const peer = named({ contactName: info.contactName, name: info.peerName })
      return { who: mine ? '' : peer, mine, chat: peer, group: false, ts: entry.ts }
    }
    return { who: mine ? '' : named(chat.person(entry.identity)), mine, chat: notes.cut(info.group.title, 200), group: true, ts: entry.ts }
  }

  async close() {
    this.closed = true
    await this.queue
  }
}

module.exports = { Saved, TITLE }
