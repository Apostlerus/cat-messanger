// Профиль человека сверх имени: строка о себе, состояние, аватарка и то, показывать ли собеседникам, когда он
// был на связи. Имя по-прежнему лежит в базах чатов (putName в core/base.js), всё остальное — здесь.
//
// Почему не в базах. Правило базы (apply) должно быть одинаковым у всех сборок, иначе вид базы у них разойдётся
// (docs/decisions.md), а новых записей сборки до 0.16.0 не знают. Поэтому профиль ходит по каналам между
// устройствами (core/handover.js), как ключи чатов:
//   kot/chats    собеседникам и участникам групп; слушаем только тех, кому верит чат (_trustedPeer в core/messenger.js)
//   kot/devices  своим устройствам: профиль один на все свои (trustsLink в core/keyring.js)
// Сообщения, строки JSON:
//   { type: 'profile', profile }    мой профиль, собеседнику; своему устройству то же под type 'me'
//   { type: 'avatar-get', hash }    пришлите картинку аватарки
//   { type: 'avatar', hash, data }  она сама, base64. Отдаём только свою нынешнюю аватарку
// Сборки до 0.16.0 этих сообщений не знают и их не замечают.
//
// Профиль — пять полей, у каждого своё время. Поле меняют с разных устройств и не всегда на связи, поэтому
// из двух значений верно более позднее, а при равном времени — большее по записи (так же, как у имени).
// Итог не зависит от того, в каком порядке дошли сообщения.
//   about   { text, ts }    строка о себе, до 70 знаков; пустая — нет
//   state   { value, ts }   online, away, busy, dnd: в сети, нет на месте, много дел, не беспокоить
//   avatar  { ref, ts }     ref = null — аватарки нет, иначе { hash, mime, size, width, height, crop }.
//                           crop — какой квадрат картинки показывать: { x, y, side } в её точках; null — всю,
//                           она уже квадратная. Анимацию (GIF, WebP) не пережимаем, и круг из неё вырезает окно
//                           по crop; неподвижную картинку окно обрезает и уменьшает само, до отправки
//   seen    { show, ts }    показывать ли собеседникам точное время, когда был на связи
//   reads   { show, ts }    сообщать ли авторам, что их сообщения прочитаны (с 0.22.0, core/reads.js)
//
// «Был в сети» — когда это устройство последний раз было на связи с каким-то устройством человека. Сервера нет,
// и больше этого не знает никто. Кто скрыл своё время, о том говорим только «недавно», «на этой неделе» и так далее.
// А кто скрыл своё, тот и чужого точно не видит.
//
// На диске, в хранилище устройства (core/localdb.js):
//   me/profile          мой профиль
//   people/<личность>   { profile, seen }: что сказал о себе человек и когда последний раз были на связи.
//                       bases — базы групп какого вида читает его сборка (с 0.22.0); нет — не знаем или 1
//   avatar/<hash>       картинка аватарки, base64. Лишние стираются, когда аватарку сменили
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const { isKey, hex, NAME_FORBIDDEN, NAME_EDGE } = require('./base')
const { bearable, checkOwn } = require('./imagesize')
const { t } = require('./lang')

const STATES = ['online', 'away', 'busy', 'dnd']
const MAX_ABOUT = 70
// Аватарку-анимацию храним как есть, поэтому предел щедрый; неподвижную окно ужимает до 512 точек
const MAX_AVATAR = 2 * 1024 * 1024
const MAX_SIDE = 8192
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
// Как часто сверять, кто на связи. Встречу и уход устройства замечаем сразу, это — на всякий случай
const REVIEW = 5000
// Пока на связи, время «был в сети» записываем не чаще: на случай, если приложение закроют без прощания
const SEEN_SAVE = 60 * 1000
// Картинку у одного устройства просим и одному устройству отдаём не чаще
const AVATAR_AGAIN = 15 * 1000
const DAY = 24 * 60 * 60 * 1000

const isCount = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
const isAbout = (text) =>
  text === '' ||
  (typeof text === 'string' && text.length <= MAX_ABOUT * 2 && [...text].length <= MAX_ABOUT && !NAME_FORBIDDEN.test(text) && !NAME_EDGE.test(text))

// Что это за картинка, по первым байтам. null — не из тех, что годятся в аватарки
function sniff(bytes) {
  const at = (i, list) => bytes.byteLength >= i + list.length && list.every((byte, k) => bytes[i + k] === byte)
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (at(0, [0x47, 0x49, 0x46, 0x38]) && (at(4, [0x37, 0x61]) || at(4, [0x39, 0x61]))) return 'image/gif'
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp'
  return null
}

// Ссылка на аватарку. null — аватарки нет; undefined — ссылка негодная
function avatarRef(ref) {
  if (ref === null) return null
  if (!ref || typeof ref !== 'object') return undefined
  const { hash, mime, size, width, height, crop } = ref
  if (!isKey(hash) || !AVATAR_TYPES.includes(mime) || !isCount(size, 1, MAX_AVATAR)) return undefined
  if (!isCount(width, 1, MAX_SIDE) || !isCount(height, 1, MAX_SIDE)) return undefined
  if (crop === null || crop === undefined) return { hash, mime, size, width, height, crop: null }
  if (typeof crop !== 'object') return undefined
  const { x, y, side } = crop
  if (!isCount(side, 1, Math.min(width, height)) || !isCount(x, 0, width - side) || !isCount(y, 0, height - side)) return undefined
  return { hash, mime, size, width, height, crop: { x, y, side } }
}

// Поля профиля: проверка значения (без времени) и значение, пока о поле ничего не известно
const FIELDS = {
  about: { check: (v) => (isAbout(v.text) ? { text: v.text } : null), empty: { text: '' } },
  state: { check: (v) => (STATES.includes(v.value) ? { value: v.value } : null), empty: { value: 'online' } },
  avatar: {
    check: (v) => {
      const ref = avatarRef(v.ref)
      return ref === undefined ? null : { ref }
    },
    empty: { ref: null }
  },
  seen: { check: (v) => (typeof v.show === 'boolean' ? { show: v.show } : null), empty: { show: true } },
  reads: { check: (v) => (typeof v.show === 'boolean' ? { show: v.show } : null), empty: { show: true } }
}

// Приводит пришедший профиль к виду: годные поля остаются, остальные — как будто их не прислали
function clean(profile) {
  const out = {}
  if (!profile || typeof profile !== 'object') return out
  for (const [field, { check }] of Object.entries(FIELDS)) {
    const v = profile[field]
    if (!v || typeof v !== 'object' || !isCount(v.ts, 1, Number.MAX_SAFE_INTEGER)) continue
    const value = check(v)
    if (value !== null) out[field] = { ...value, ts: v.ts }
  }
  return out
}

// Какое из двух значений поля новее: позже по времени, а при равном — большее по записи
const newer = (a, b) => a.ts > b.ts || (a.ts === b.ts && JSON.stringify(a) > JSON.stringify(b))

// Сводит два профиля: в каждом поле остаётся более новое значение
function merge(old, next) {
  const profile = { ...old }
  let changed = false
  for (const field of Object.keys(FIELDS)) {
    if (next[field] === undefined) continue
    if (profile[field] === undefined || newer(next[field], profile[field])) {
      profile[field] = next[field]
      changed = true
    }
  }
  return { profile, changed }
}

// Значение поля; о чём ничего не известно — пустое
const field = (profile, name) => (profile[name] === undefined ? FIELDS[name].empty : profile[name])

// Насколько давно, если точное время скрыто
function bucket(seen, now) {
  if (seen === null) return null
  const ago = now - seen
  if (ago <= 3 * DAY) return 'recent'
  if (ago <= 7 * DAY) return 'week'
  if (ago <= 30 * DAY) return 'month'
  return 'long'
}

class Profiles {
  constructor(messenger) {
    this.m = messenger
    this.mine = {} // свой профиль
    this.people = new Map() // личность -> { profile, seen }
    this.online = new Set() // кто сейчас на связи
    this.saved = new Map() // личность -> когда записали её «был в сети»
    this.stored = new Set() // каких картинок аватарок мы держим
    this.asked = new Map() // устройство и картинка -> когда просили
    this.given = new Map() // устройство и картинка -> когда отдали
    this.writes = Promise.resolve() // записи на диск идут по одной
    this.timer = null
    this.later = null
    this.closed = false
  }

  async open() {
    this.mine = clean(await this.m.db.get('me/profile'))
    for (const { key, value } of await this.m.db.range({ gte: 'people/', lt: 'people0' })) {
      if (!value || !isKey(key.slice(7))) continue
      const seen = isCount(value.seen, 1, Number.MAX_SAFE_INTEGER) ? value.seen : null
      this.people.set(key.slice(7), { profile: clean(value.profile), seen, bases: isCount(value.bases, 1, 1000) ? value.bases : 1 })
    }
    for (const { key } of await this.m.db.range({ gte: 'avatar/', lt: 'avatar0' })) this.stored.add(key.slice(7))
    this.timer = setInterval(() => this.review(), REVIEW)
  }

  async close() {
    if (this.closed) return this.writes
    // Кто был на связи до самого выхода, того видели сейчас
    if (this.m.db !== null) for (const identity of this.online) this._seen(identity, this.m.now())
    this.closed = true
    clearInterval(this.timer)
    clearTimeout(this.later)
    await this.writes
  }

  _write(fn) {
    const run = this.writes.then(fn)
    this.writes = run.catch((err) => {
      if (!this.closed) this.m.emit('warning', 'профиль: ' + err.message)
    })
    return run
  }

  _put(key, value) {
    return this._write(async () => {
      const batch = this.m.db.batch()
      if (value === null) batch.del(key)
      else batch.put(key, value)
      await batch.flush()
    })
  }

  _person(identity) {
    let person = this.people.get(identity)
    if (person === undefined) {
      person = { profile: {}, seen: null, bases: 1 }
      this.people.set(identity, person)
    }
    return person
  }

  _savePerson(identity) {
    const { profile, seen, bases } = this._person(identity)
    return this._put('people/' + identity, bases > 1 ? { profile, seen, bases } : { profile, seen })
  }

  // Сверить скоро: встреча, уход и новости приходят пачками
  soon() {
    if (this.later !== null || this.closed) return
    this.later = setTimeout(() => {
      this.later = null
      this.review()
    }, 50)
  }

  // Кто на связи, что им сказать и когда кого видели. Зовут по таймеру, при встрече и при уходе устройства
  review() {
    if (this.closed || this.m.closed || this.m.db === null) return
    const now = this.m.now()
    const here = new Set()
    let changed = false
    for (const link of this.m.handover.met()) {
      if (!this.m._trustedPeer(link)) continue
      here.add(link.identity)
      this._later(link, false)
      if (link.bases > this._person(link.identity).bases) {
        this._person(link.identity).bases = link.bases
        this._savePerson(link.identity).catch(() => {})
        changed = true
      }
      link.say({ type: 'profile', profile: this.mine }, 'profile')
      // Картинки ещё нет: прежняя просьба могла потеряться (канал закрылся, нас ещё не признали участником группы)
      const person = this.people.get(link.identity)
      if (person !== undefined) this._want(link, field(person.profile, 'avatar').ref)
    }
    for (const link of this.m.keyring.handover.met()) {
      if (!this.m.keyring.trustsLink(link)) continue
      this._later(link, true)
      link.say({ type: 'me', profile: this.mine }, 'me')
      this._want(link, field(this.mine, 'avatar').ref)
    }
    // Ушедшие: время, когда были на связи, — сейчас
    for (const identity of this.online) {
      if (here.has(identity)) continue
      changed = true
      this._seen(identity, now)
    }
    // Пока на связи, время обновляем изредка: если приложение закроют без прощания, оно останется почти верным
    for (const identity of here) {
      if (!this.online.has(identity)) changed = true
      if (!this.online.has(identity) || now - (this.saved.get(identity) || 0) >= SEEN_SAVE) this._seen(identity, now)
    }
    this.online = here
    if (changed) this.m.emit('chats')
  }

  // Человек на связи, а review его ещё не видел. Следующий review посчитает его сам, а остальное (сказать ему
  // свой профиль, попросить картинку) сделает через soon
  _arrived(identity) {
    this.online.add(identity)
    this._seen(identity, this.m.now())
    this.m.emit('chats')
    this.soon()
  }

  // Профиль, отложенный до того, как устройство признали (core/messenger.js, core/keyring.js)
  _later(link, own) {
    const message = link.profileLater
    if (message === undefined || message === null) return
    link.profileLater = null
    this.heard(link, message, own)
  }

  _seen(identity, now) {
    this._person(identity).seen = now
    this.saved.set(identity, now)
    this._savePerson(identity).catch(() => {})
  }

  // Что сказало устройство на другом конце. own — своё устройство (канал kot/devices).
  // Верит ли ему, решил тот, кто зовёт
  heard(link, message, own) {
    // Сюда приходит только то, чему мы верим. Если этот человек ещё не числится на связи (устройство признали
    // позже, чем с ним встретились: в группе так бывает сразу после входа), он на связи уже сейчас, а не к
    // следующему REVIEW: иначе его аватарка в списке появилась бы раньше, чем отметка «в сети»
    if (!own && !this.online.has(link.identity)) this._arrived(link.identity)
    if (message.type === (own ? 'me' : 'profile')) this._profile(link, message.profile, own)
    else if (message.type === 'avatar-get') this._give(link, message.hash).catch(() => {})
    else if (message.type === 'avatar') this._take(link, message, own).catch(() => {})
  }

  _profile(link, wire, own) {
    const next = clean(wire)
    if (own) {
      const { profile, changed } = merge(this.mine, next)
      this._want(link, field(profile, 'avatar').ref)
      if (!changed) return
      const { tellsReads } = this
      this.mine = profile
      this._put('me/profile', profile).catch(() => {})
      this.review()
      this.m.emit('profile')
      if (this.tellsReads !== tellsReads) this.m.readsSwitched()
      return
    }
    const person = this._person(link.identity)
    const { profile, changed } = merge(person.profile, next)
    this._want(link, field(profile, 'avatar').ref)
    if (!changed) return
    const told = this.wantsReads(link.identity)
    person.profile = profile
    this._savePerson(link.identity).catch(() => {})
    this._collect()
    this.m.emit('chats')
    if (this.wantsReads(link.identity) !== told) this.m.review(link)
  }

  // Попросить картинку аватарки, если её у нас нет. У одного устройства — не чаще раза в 15 секунд:
  // обход (review) повторяет просьбу, пока картинка не придёт
  _want(link, ref) {
    if (ref === null || this.stored.has(ref.hash)) return
    const key = link.device + ref.hash
    const now = Date.now()
    if (now - (this.asked.get(key) || 0) < AVATAR_AGAIN) return
    this.asked.set(key, now)
    link.channel.messages[0].send(JSON.stringify({ type: 'avatar-get', hash: ref.hash }))
  }

  // Отдать свою аватарку. Каждому устройству — не чаще раза в 15 секунд: каналов к нему по одному на общую базу,
  // и спросить оно может по каждому
  async _give(link, hash) {
    const ref = field(this.mine, 'avatar').ref
    if (ref === null || ref.hash !== hash || !this.stored.has(hash)) return
    const key = link.device + hash
    const now = Date.now()
    if (now - (this.given.get(key) || 0) < AVATAR_AGAIN) return
    this.given.set(key, now)
    const data = await this.m.db.get('avatar/' + hash)
    if (typeof data !== 'string' || this.closed) return
    link.channel.messages[0].send(JSON.stringify({ type: 'avatar', hash, data }))
  }

  // Пришла картинка. Берём только ту, что стоит в профиле, и только если байты ей соответствуют
  async _take(link, message, own) {
    const { hash, data } = message
    if (!isKey(hash) || typeof data !== 'string' || data.length > Math.ceil(MAX_AVATAR / 3) * 4 + 4 || this.stored.has(hash)) return
    const profile = own ? this.mine : this._person(link.identity).profile
    const ref = field(profile, 'avatar').ref
    if (ref === null || ref.hash !== hash) return
    const bytes = b4a.from(data, 'base64')
    if (bytes.byteLength !== ref.size || hex(crypto.hash(bytes)) !== hash || sniff(bytes) !== ref.mime || !bearable(bytes, ref.mime)) return
    this.stored.add(hash)
    await this._put('avatar/' + hash, data)
    this.m.emit(own ? 'profile' : 'chats')
  }

  // Стирает картинки, которых больше нет ни в одном профиле
  _collect() {
    const used = new Set()
    const add = (profile) => {
      const ref = field(profile, 'avatar').ref
      if (ref !== null) used.add(ref.hash)
    }
    add(this.mine)
    for (const { profile } of this.people.values()) add(profile)
    for (const hash of [...this.stored]) {
      if (used.has(hash)) continue
      this.stored.delete(hash)
      this._put('avatar/' + hash, null).catch(() => {})
    }
  }

  // ------------------------------------------------------------------ для окна

  // Свой профиль
  me() {
    return {
      about: field(this.mine, 'about').text,
      state: field(this.mine, 'state').value,
      avatar: this._shown(field(this.mine, 'avatar').ref),
      showSeen: field(this.mine, 'seen').show,
      showReads: this.tellsReads
    }
  }

  // Говорим ли мы авторам, что прочитали их сообщения. Кто не говорит, тот и сам чужих отметок не видит
  get tellsReads() {
    return field(this.mine, 'reads').show
  }

  // Видит ли такие отметки этот человек. Если нет, ему о них и не говорим
  wantsReads(identity) {
    return field(this._person(identity).profile, 'reads').show
  }

  // Время своей записи: не раньше прежней, даже если часы ушли назад
  _ts(name) {
    return Math.max(this.m.now(), (this.mine[name] === undefined ? 0 : this.mine[name].ts) + 1)
  }

  _setMine(next) {
    this.mine = merge(this.mine, next).profile
    this._collect()
    this.review()
    this.m.emit('profile')
    this.m.emit('chats') // своя строка в списках участников групп
    return this._put('me/profile', this.mine)
  }

  // Строка о себе, состояние, показывать ли время, сообщать ли о прочтении. Чего нет в изменениях, то не трогаем
  async setMine({ about, state, showSeen, showReads } = {}) {
    const next = {}
    if (about !== undefined) {
      const text = String(about === null ? '' : about).replace(/\s+/gu, ' ').trim()
      if (!isAbout(text)) throw new Error(t('О себе — не больше {maxAbout} знаков, без невидимых и управляющих', { maxAbout: MAX_ABOUT }))
      next.about = { text, ts: this._ts('about') }
    }
    if (state !== undefined) {
      if (!STATES.includes(state)) throw new Error(t('Неизвестное состояние: {state}', { state }))
      next.state = { value: state, ts: this._ts('state') }
    }
    if (showSeen !== undefined) next.seen = { show: showSeen === true, ts: this._ts('seen') }
    if (showReads !== undefined) next.reads = { show: showReads === true, ts: this._ts('reads') }
    const { tellsReads } = this
    await this._setMine(next)
    if (this.tellsReads !== tellsReads) this.m.readsSwitched()
    return this.me()
  }

  // Новая аватарка. bytes — картинка, как её подготовило окно; crop — квадрат, который показывать (у анимации)
  async setAvatar({ bytes, mime, width, height, crop = null }) {
    if (!b4a.isBuffer(bytes) || bytes.byteLength === 0) throw new Error(t('Картинки нет'))
    if (bytes.byteLength > MAX_AVATAR) throw new Error(t('Аватарка больше 2 МБ: выберите картинку поменьше'))
    if (sniff(bytes) !== mime) throw new Error(t('Это не картинка JPEG, PNG, GIF или WebP'))
    checkOwn(bytes, mime)
    const hash = hex(crypto.hash(bytes))
    const ref = avatarRef({ hash, mime, size: bytes.byteLength, width, height, crop })
    if (ref === undefined || ref === null) throw new Error(t('Неверные размеры картинки или обрезки'))
    await this._put('avatar/' + hash, b4a.toString(bytes, 'base64'))
    this.stored.add(hash)
    await this._setMine({ avatar: { ref, ts: this._ts('avatar') } })
    return this.me()
  }

  async clearAvatar() {
    await this._setMine({ avatar: { ref: null, ts: this._ts('avatar') } })
    return this.me()
  }

  // Картинка аватарки: { mime, bytes } или null, если её у нас нет
  async avatar(hash) {
    if (!isKey(hash) || !this.stored.has(hash)) return null
    const data = await this.m.db.get('avatar/' + hash)
    if (typeof data !== 'string') return null
    const bytes = b4a.from(data, 'base64')
    return { mime: sniff(bytes), bytes }
  }

  // Когда это устройство последний раз было на связи с человеком; 0 — никогда. Скрывает ли он своё время, здесь
  // неважно: это для решений самого Kot, а не для показа
  lastSeen(identity) {
    const person = this.people.get(identity)
    return person === undefined || person.seen === null ? 0 : person.seen
  }

  // Базы групп какого вида читает сборка человека; 1 — прежнего или с ним ещё не встречались
  basesOf(identity) {
    const person = this.people.get(identity)
    return person === undefined ? 1 : person.bases
  }

  // Ссылка для окна: только на картинку, которая у нас уже есть
  _shown(ref) {
    return ref === null || !this.stored.has(ref.hash) ? null : ref
  }

  // Коротко о человеке: аватарка и на связи ли он. Для списков: чаты, участники группы
  brief(identity) {
    if (identity === this.m.identity) return { avatar: this._shown(field(this.mine, 'avatar').ref), online: true, state: field(this.mine, 'state').value }
    const person = this.people.get(identity)
    const profile = person === undefined ? {} : person.profile
    const online = this.online.has(identity)
    return { avatar: this._shown(field(profile, 'avatar').ref), online, state: online ? field(profile, 'state').value : null }
  }

  // Всё, что известно о человеке, для его профиля и шапки чата.
  //   seen        когда последний раз были на связи; null — время скрыто или ещё не встречались
  //   seenBucket  если время скрыто: recent, week, month или long; null — не встречались или время видно
  about(identity) {
    if (identity === this.m.identity) return { ...this.brief(identity), about: field(this.mine, 'about').text, seen: null, seenBucket: null }
    const person = this.people.get(identity)
    const profile = person === undefined ? {} : person.profile
    const seen = person === undefined ? null : person.seen
    const exact = field(this.mine, 'seen').show && field(profile, 'seen').show
    return {
      ...this.brief(identity),
      about: field(profile, 'about').text,
      seen: exact ? seen : null,
      seenBucket: exact ? null : bucket(seen, this.m.now())
    }
  }
}

module.exports = { Profiles, clean, merge, sniff, avatarRef, bucket, STATES, MAX_ABOUT, MAX_AVATAR }
