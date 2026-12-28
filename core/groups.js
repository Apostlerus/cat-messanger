// Группы человека: в каких он состоит, кто его зовёт, кого зовёт он сам, и как об этом узнают другие его устройства.
// Сама группа — её базы, состав и переписка — в core/groupchat.js.
//
// Приглашение. Зовёт админ или его помощник, и только тех, с кем у него самого уже есть чат на двоих: по этому
// чату и идёт разговор (канал kot/chats, core/handover.js). Своих приглашённых каждый видит только сам. Ключей в приглашении нет: пока человек не согласился, ни он не видит
// переписки, ни группа — его адреса.
//   { type: 'invite', group, stamp, title }   вас зовут; stamp — номер приглашения
//   { type: 'uninvite', group, stamp }        приглашение отозвано
//   { type: 'answer', group, stamp, yes }     ответ
//   { type: 'group', group, bases }           ключи всех баз группы: вы в ней
// Сказанное повторяется при каждой новой встрече, пока не станет ненужным, поэтому обрыв связи ничего не теряет.
// Прежние сборки таких сообщений не знают и пропускают их; что сборка группы умеет, она говорит, представляясь.
//
// Свои устройства. Сведения о группах в личную базу не пишутся: сборки до 0.8.0 такой записи не знают, вид базы
// у них вышел бы другим, и она остановилась бы у всех устройств человека. Вместо этого устройства, встретившись
// (канал kot/devices), отдают друг другу всё, что знают:
//   { type: 'group', … }   запись о группе (см. ниже) и ключи её баз
// Записи сводятся так, что порядок встреч не важен (newer, merge). Отозванному устройству не говорят ничего.
//
// Запись о группе, в хранилище устройства под ключом group/<имя группы>:
//   id, createdAt        имя и время на этом устройстве
//   encryptionKey        ключ шифрования первой базы; null — ключей ещё нет
//   state, stamp, at     что человек решил о приглашении stamp и когда:
//                        asked — зовут, ответа нет; yes — согласился; no — отказался; off — приглашение отозвали;
//                        in — вступил или создал сам; left — вышел
//   stamps               приглашения, о которых уже известно
//   by, title            кто звал и как группа тогда называлась
//   clear                свои устройства, отозванные раньше, чем человек узнал ключи группы: они их не знают;
//                        null — ключей ещё не просили
//   invites              кого зовёт этот человек: { личность: { state, stamp, at } }, те же состояния
//   saved                true — это чат «Сохранённые» (с 0.21.0, core/saved.js). Раз поставленная, отметка не снимается
//   gone                 группу удалили (с 0.24.1): приглашения, по которым человек в ней тогда был; null — он создал её сам.
//                        Среди них нынешнее (stamp) — группы на устройстве нет, а запись остаётся, чтобы она не вернулась
//                        с другого своего устройства. Позовут снова — приглашение будет новое, и группа появится опять.
//                        Как она стирается, сказано в core/erased.js
//
// Под ключом me/days — в какие дни Kot на этом устройстве работал: [номер дня]. По ним видно, что ведущего группы
// не видно потому, что его нет, а не потому, что не в сети были мы сами (с 0.22.0)
const crypto = require('hypercore-crypto')

const { hex, unhex, isKey, isName, cleanName, MAX_NAME } = require('./base')
const { encodeAddress, decodeAddress } = require('./codec')
const { GroupChat, MAX_PEOPLE } = require('./groupchat')
const { t } = require('./lang')

// Позже стоит то, что решено окончательнее: пока два устройства не встретились, одно могло ответить,
// а другое — ещё показывать вопрос
const STAGES = ['asked', 'no', 'yes', 'off', 'in', 'left']
// Больше неотвеченных приглашений от одного человека не храним
const MAX_ASKED = 20
// Больше номеров приглашений в одну группу не помним
const MAX_STAMPS = 100
// Ведущего ждут столько дней (leadAfter в core/messenger.js). Проверки сокращают срок, и дни вместе с ним
const LEAD_DAYS = 30
// Номеров дней храним с запасом: срок отсчитывают от последней встречи, а она могла быть и раньше
const MAX_DAYS = 400
const HOUR = 60 * 60 * 1000

const isStamp = (text) => typeof text === 'string' && /^[0-9a-f]{32}$/.test(text)
const isTime = (ts) => Number.isSafeInteger(ts) && ts >= 0
const isBase = (b) => b && isKey(b.key) && isKey(b.encryptionKey)

// Какое из двух решений верно. Об одном приглашении — то, что дальше по STAGES, о разных — более позднее
function newer(a, b) {
  const stage = STAGES.indexOf(a.state) - STAGES.indexOf(b.state)
  if (a.stamp === b.stamp && stage !== 0) return stage > 0
  return a.at > b.at
}

const decision = ({ state, stamp, at }) => ({ state, stamp, at })
const isDecision = (d) => d !== null && typeof d === 'object' && STAGES.includes(d.state) && (d.stamp === null || isStamp(d.stamp)) && isTime(d.at)

// Решение выйти, когда появится кому передать группу: { on, ts }. С 0.16.0
const isLeave = (leave) => leave !== null && typeof leave === 'object' && typeof leave.on === 'boolean' && isTime(leave.ts)
const isLeaving = (record) => isLeave(record.leave) && record.leave.on && record.state !== 'left'

// Удалена ли группа: человек был в ней по этому приглашению, а не по новому. С 0.24.1
const goneOf = (record) => (Array.isArray(record.gone) ? record.gone : []).filter((stamp) => stamp === null || isStamp(stamp))
const isGone = (record) => goneOf(record).includes(record.stamp)

class Groups {
  constructor(messenger) {
    this.messenger = messenger
    this.records = new Map() // имя группы (ключ её первой базы) -> запись
    this.queue = Promise.resolve()
    this.reached = '' // кто из приглашённых на связи: по этой строке видно, что пора перечитать список
    this.departing = new Set() // группы, которые мы как раз передаём, чтобы выйти
    this.days = [] // в какие дни Kot здесь работал
    this.timer = null
  }

  get(gid) {
    return this.records.get(gid) || null
  }

  // Открытая группа на этом устройстве; null — ключей ещё нет
  chat(record) {
    return this.messenger.chats.get(record.id) || null
  }

  _byId(id) {
    for (const record of this.records.values()) if (record.id === id) return record
    return null
  }

  _locked(fn) {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => {})
    return run
  }

  // Открывает группы с диска. Вызывается при запуске ядра
  async open() {
    const m = this.messenger
    const days = await m.db.get('me/days')
    if (Array.isArray(days)) this.days = days.filter(isTime)
    this.timer = setInterval(() => this.beat().catch(() => {}), Math.min(HOUR, Math.max(100, Math.floor(m.leadAfter / LEAD_DAYS / 4))))
    this.timer.unref?.()
    await this.beat()
    for (const { key, value } of await m.db.range({ gte: 'group/', lt: 'group0' })) {
      const record = { ...value, gid: key.slice('group/'.length) }
      this.records.set(record.gid, record)
      if (record.encryptionKey !== null) await this._openChat(record, false, (chat) => m.opens(chat))
    }
  }

  close() {
    clearInterval(this.timer)
  }

  // Отмечает, что сегодня Kot работает, и пересчитывает, не пора ли помощнику вести группу вместо ведущего
  async beat() {
    const m = this.messenger
    if (m.closed) return
    const today = Math.floor(m.now() / (m.leadAfter / LEAD_DAYS))
    if (!this.days.includes(today)) {
      this.days = [...this.days, today].slice(-MAX_DAYS)
      await m._put('me/days', this.days)
    }
    for (const chat of m.chats.values()) {
      if (chat.group && chat.opened && (await chat.look()) && !m.closed) m.emit('chats')
    }
  }

  // Сколько разных дней Kot здесь работал после этого времени
  awake(since) {
    const from = Math.floor(since / (this.messenger.leadAfter / LEAD_DAYS))
    return this.days.filter((day) => day > from).length
  }

  async _openChat(record, fresh, open = (chat) => chat.open().then(() => true)) {
    const m = this.messenger
    const chat = new GroupChat(m, { id: record.id, key: record.gid, encryptionKey: record.encryptionKey, createdAt: record.createdAt }, { fresh })
    if (!(await open(chat))) return null
    m.chats.set(chat.id, chat)
    m.handover.refresh()
    m.calls.addChat(chat)
    return chat
  }

  // more — (пачка) => записать заодно: либо на диске окажется всё, либо ничего
  async _save(record, more = () => {}) {
    const { gid, ...value } = record
    const batch = this.messenger.db.batch()
    batch.put('group/' + gid, value)
    more(batch)
    await batch.flush()
    this.records.set(gid, record)
  }

  // Запись изменилась: говорим об этом своим устройствам, тем, кого зовём, и окну
  async _change(record, fields) {
    await this._save({ ...record, ...fields })
    this.messenger.keyring.review()
    this.review()
    this.messenger.emit('chats')
  }

  _decide(record, state, stamp = record.stamp) {
    return { state, stamp, at: Math.max(this.messenger.now(), record.at + 1) }
  }

  // Свои устройства, отозванные к этой минуте
  _clear() {
    return [...this.messenger.keyring.trusted().gone.keys()]
  }

  // ------------------------------------------------------------------ для окна

  // Поля, которые есть и у чата на двоих (info в core/conversation.js)
  blank(record) {
    return {
      id: record.id,
      peer: null,
      peerName: '',
      contactName: '',
      peerJoined: true,
      formerly: [],
      changedAt: null,
      moving: false,
      peerBehind: false,
      createdAt: record.createdAt,
      size: 0,
      unread: 0,
      called: 0,
      calls: [],
      lastUnread: null,
      lastCall: null,
      last: null
    }
  }

  // Что о группе известно помимо её баз
  summary(record) {
    const m = this.messenger
    const person = (identity) => ({
      address: encodeAddress(unhex(identity)),
      name: this._peerName(identity),
      contactName: m._contactName(identity)
    })
    return {
      // Имя группы, одно у всех её участников: по нему окно красит кружок
      key: record.gid,
      title: record.title,
      // Чат «Сохранённые» (core/saved.js)
      saved: this.messenger.saved.is(record),
      outdated: false,
      leading: false,
      // Помощник ли мы и может ли он сейчас вести группу вместо ведущего: того давно не видно (с 0.22.0)
      helping: false,
      vacant: false,
      heir: null,
      // Мы ведём группу и вышли бы, но на связи никого не было: примет первый, кто появится
      leaving: isLeaving(record),
      // Кому перейдёт группа, если выйти сейчас: помощник или участник на связи. null — никого
      successor: null,
      people: [],
      // Кто зовёт и когда позвал. У своей группы такого человека нет
      by: record.by === null ? null : person(record.by),
      askedAt: record.state === 'asked' ? record.at : null,
      // Согласился, а ключей ещё нет: их отдаст тот, кто звал
      agreed: record.state === 'yes',
      // Кого зовём мы: ещё не ответили или отказались
      invites: Object.entries(record.invites)
        .filter(([, { state }]) => state === 'asked' || state === 'no')
        .map(([identity, { state }]) => ({ ...person(identity), state, reach: this.reach(identity) }))
    }
  }

  _peerName(identity) {
    const chat = this._twosome(identity)
    return chat === null ? '' : chat.peerName
  }

  // Группы, от которых пока есть только приглашение
  waiting() {
    const out = []
    for (const record of this.records.values()) {
      if (this.chat(record) !== null || (record.state !== 'asked' && record.state !== 'yes')) continue
      out.push({ ...this.blank(record), state: record.state === 'asked' ? 'invited' : 'waiting', group: this.summary(record) })
    }
    return out
  }

  // Чат на двоих с этим человеком
  _twosome(identity) {
    for (const chat of this.messenger.chats.values()) if (!chat.group && chat.peer === identity) return chat
    return null
  }

  // На связи ли устройства человека и знают ли они о группах: online, outdated — нужно обновить Kot, offline.
  // У сборок до 0.5.0 канала kot/chats нет вовсе: их видно только по каналу звонков
  reach(identity) {
    const links = this._links().filter((link) => link.identity === identity)
    if (links.some((link) => link.groups)) return 'online'
    const chat = this._twosome(identity)
    return links.length > 0 || (chat !== null && this.messenger.calls.old(chat)) ? 'outdated' : 'offline'
  }

  // То же о каждом чате на двоих, для выбора, кого позвать: [{ chatId, state }]
  candidates() {
    const out = []
    for (const chat of this.messenger.chats.values()) {
      if (!chat.group && chat.peer !== null && chat.accepted && chat.peerJoined) out.push({ chatId: chat.id, state: this.reach(chat.peer) })
    }
    return out
  }

  // ------------------------------------------------------------------ действия человека

  _title(title) {
    const clean = cleanName(title)
    if (clean === '') throw new Error(t('Назовите группу'))
    if (clean.length > MAX_NAME) throw new Error(t('Название длиннее {maxName} знаков', { maxName: MAX_NAME }))
    if (!isName(clean)) throw new Error(t('В названии есть знаки, которые не допускаются'))
    return clean
  }

  // Кого зовут, по адресам. С каждым уже должен быть чат на двоих: приглашение идёт по нему
  _people(addresses) {
    const out = [...new Set(addresses.map((address) => hex(decodeAddress(address))))]
    for (const identity of out) {
      if (identity === this.messenger.identity) throw new Error(t('Себя звать не нужно: вы уже в группе'))
      const chat = this._twosome(identity)
      if (chat === null || !chat.peerJoined) throw new Error(t('Позвать можно того, с кем у вас уже есть чат на двоих'))
    }
    return out
  }

  _refuse() {
    if (this.messenger.revoked !== null) throw new Error(t('Это устройство отозвано: группы с него не ведут'))
  }

  // Группа, которую ведём мы
  _leading(id) {
    this._refuse()
    const record = this._byId(id)
    const chat = record === null ? null : this.chat(record)
    if (chat === null) throw new Error(t('Такой группы нет'))
    if (this.messenger.saved.is(record)) throw new Error(t('«Сохранённые» — не группа: здесь только вы'))
    return { record, chat }
  }

  // saved — это чат «Сохранённые»: зовёт такое только core/saved.js
  create(title, addresses, { saved = false } = {}) {
    const m = this.messenger
    const clean = this._title(title)
    const people = this._people(addresses)
    this._refuse()
    if (people.length >= MAX_PEOPLE) throw new Error(t('В группе может быть не больше {maxPeople} человек вместе с вами', { maxPeople: MAX_PEOPLE }))
    return m._exclusive(async () => {
      const record = { id: hex(crypto.randomBytes(8)), key: null, encryptionKey: hex(crypto.randomBytes(32)), createdAt: Date.now() }
      const chat = new GroupChat(m, record, { fresh: true })
      await chat.open(clean)
      await this._save({
        ...{ gid: chat.gid, id: chat.id, createdAt: record.createdAt, encryptionKey: record.encryptionKey },
        ...{ state: 'in', stamp: null, at: m.now(), stamps: [], by: null, title: clean, clear: this._clear() },
        invites: this._invite({}, people),
        ...(saved ? { saved: true } : {})
      })
      m.chats.set(chat.id, chat)
      m.calls.addChat(chat)
      this.changed(chat)
      this.review()
      return { id: chat.id }
    })
  }

  _invite(invites, people) {
    const out = { ...invites }
    for (const identity of people) {
      const old = out[identity]
      out[identity] = { state: 'asked', stamp: hex(crypto.randomBytes(16)), at: Math.max(this.messenger.now(), old === undefined ? 0 : old.at + 1) }
    }
    return out
  }

  async invite(id, addresses) {
    const people = this._people(addresses)
    const { record: asking, chat } = this._leading(id)
    // Бывший чат «Сохранённые», в который кого-то позвали со сборки до 0.21.0: в нём могут лежать пароли
    if (asking.saved === true) throw new Error(t('В «Сохранённые» никого не зовут'))
    await chat.refresh()
    if (!chat.managing) throw new Error(t('Звать в группу может только тот, кто её ведёт, или его помощник'))
    await this._locked(() => {
      const { record } = this._leading(id)
      const asked = Object.entries(record.invites).filter(([identity, { state }]) => state === 'asked' && !people.includes(identity) && !chat.isMember(identity))
      const fresh = people.filter((identity) => !chat.isMember(identity) && !(record.invites[identity] && record.invites[identity].state === 'asked'))
      if (chat.now.people.length + asked.length + people.length > MAX_PEOPLE) throw new Error(t('В группе может быть не больше {maxPeople} человек вместе с приглашёнными', { maxPeople: MAX_PEOPLE }))
      if (fresh.length > 0) return this._change(record, { invites: this._invite(record.invites, fresh) })
    })
  }

  // Отзывает приглашение, на которое ещё не ответили, или убирает из списка того, кто отказался
  async uninvite(id, address) {
    const identity = hex(decodeAddress(address))
    await this._locked(() => {
      const { record } = this._leading(id)
      const invite = record.invites[identity]
      if (invite === undefined || (invite.state !== 'asked' && invite.state !== 'no')) return
      return this._change(record, { invites: { ...record.invites, [identity]: this._decide(invite, 'off') } })
    })
  }

  // Ответ на приглашение
  async answer(id, yes) {
    this._refuse()
    await this._locked(() => {
      const record = this._byId(id)
      if (record === null || record.state !== 'asked') throw new Error(t('Этого приглашения больше нет'))
      const fields = this._decide(record, yes ? 'yes' : 'no')
      // Ключи придут уже после ответа: кто отозван к этой минуте, тот их не узнает
      if (yes && record.clear === null) fields.clear = this._clear()
      return this._change(record, fields)
    })
  }

  // Исключает человека. Приглашение, по которому он пришёл, больше не действует: согласие, на которое ещё не ответили,
  // вернуло бы его в группу, а его Kot, если ключей не получил, ждал бы их всегда
  async remove(id, address) {
    const identity = hex(decodeAddress(address))
    await this._leading(id).chat.remove(identity)
    await this._locked(() => {
      const { record, chat } = this._leading(id)
      const invite = record.invites[identity]
      if (invite === undefined || (invite.state !== 'asked' && invite.state !== 'in') || chat.isMember(identity)) return
      return this._change(record, { invites: { ...record.invites, [identity]: this._decide(invite, 'off') } })
    })
  }

  // Приглашения, на которые ещё не ответили, больше не действуют
  _callOff(invites) {
    return Object.fromEntries(Object.entries(invites).map(([identity, invite]) => [identity, invite.state === 'asked' ? this._decide(invite, 'off') : invite]))
  }

  async hand(id, address) {
    await this._leading(id).chat.hand(hex(decodeAddress(address)))
    // Дальше звать будет новый админ
    await this._locked(() => {
      const { record } = this._leading(id)
      return this._change(record, { invites: this._callOff(record.invites) })
    })
  }

  async rename(id, title) {
    const clean = this._title(title)
    await this._leading(id).chat.rename(clean)
  }

  // Назначить помощника (on) или снять его
  async help(id, address, on) {
    await this._leading(id).chat.help(hex(decodeAddress(address)), on)
  }

  // Вести группу вместо ведущего, которого давно не видно
  async takeover(id) {
    await this._leading(id).chat.takeover()
  }

  // Группа прочла, кто в ней. Наши приглашения без ответа больше не нужны, если мы в ней уже не ведущий и не
  // помощник или если человек в группе: его позвал и добавил кто-то ещё
  settled(chat) {
    const stale = (record) => {
      const asked = Object.entries(record.invites).filter(([, { state }]) => state === 'asked')
      return asked.filter(([identity]) => !chat.managing || chat.isMember(identity))
    }
    const record = this.get(chat.gid)
    if (record === null || record.state !== 'in' || stale(record).length === 0) return
    this._locked(() => {
      const now = this.get(chat.gid)
      const list = stale(now)
      if (list.length === 0) return
      const done = list.map(([identity, invite]) => [identity, this._decide(invite, chat.isMember(identity) ? 'in' : 'off')])
      return this._change(now, { invites: { ...now.invites, ...Object.fromEntries(done) } })
    }).catch(() => {})
  }

  // Выйти из группы. Тот, кто её ведёт, сначала передаёт её: heir — адрес участника, которому. null — тому,
  // кто первым появится на связи: до тех пор мы остаёмся в группе, а уходим, как только он появится (depart)
  async leave(id, heir = null) {
    const { chat } = this._leading(id)
    const alone = chat.leading && chat.now.people.length === 1
    if (chat.leading && !alone) {
      if (heir === null) {
        await this._locked(() => {
          const { record } = this._leading(id)
          return this._change(record, { leave: { on: true, ts: this._leaveTs(record) } })
        })
        chat.review()
        return
      }
      // Участнику можно передать группу и без чата на двоих с ним; есть ли он в группе, проверит hand
      await chat.hand(hex(decodeAddress(heir)))
    }
    // Админ без участников просто уходит: передавать группу некому
    if (!alone) await chat.leave()
    await this._locked(() => {
      const { record } = this._leading(id)
      return this._change(record, { ...this._decide(record, 'left'), invites: this._callOff(record.invites), leave: { on: false, ts: this._leaveTs(record) } })
    })
    await chat.refresh()
  }

  // Удаляет группу, в которой нас больше нет, со всех своих устройств. У остальных участников всё остаётся
  async erase(id) {
    const { chat } = this._leading(id)
    await chat.refresh()
    if (chat.state !== 'left' && chat.state !== 'removed') throw new Error(t('Удалить можно только группу, из которой вы вышли'))
    const { gid } = chat
    await this._locked(() => {
      const { record } = this._leading(id)
      // Исключённый сам ничего не решал, и другие его устройства ждали бы его обратно
      const fields = record.state === 'left' ? {} : this._decide(record, 'left')
      return this._bury({ ...record, ...fields, invites: this._callOff(record.invites) })
    })
    if (this.messenger.pins.at('g' + gid) !== null) await this.messenger.pins.set('g' + gid, false)
    if (this.messenger.levels.of('g' + gid) !== 'all') await this.messenger.levels.set('g' + gid, 'all')
  }

  // Группы на этом устройстве больше нет: от неё остаётся только запись, уже без ключа
  async _bury(record) {
    const m = this.messenger
    const chat = this.chat(record)
    // Если позовут снова, это будет новый чат: журналы прежнего стёрты, и писать в них заново нельзя
    const rest = { ...record, id: hex(crypto.randomBytes(8)), encryptionKey: null, gone: [...new Set([...goneOf(record), record.stamp])].slice(-MAX_STAMPS) }
    if (chat === null) return this._change(rest, {})
    await m._exclusive(async () => {
      const plan = await m.erased.plan(chat)
      await this._save(rest, (batch) => m.erased.write(batch, plan))
      m.emit('chats')
      await m.erased.bury(chat, plan)
    })
    m.keyring.review()
    this.review()
    m.emit('chats')
    m.emit('devices')
  }

  // Передумали выходить, пока ждали, кому передать группу
  async stay(id) {
    await this._locked(() => {
      const { record } = this._leading(id)
      if (!isLeaving(record)) return
      return this._change(record, { leave: { on: false, ts: this._leaveTs(record) } })
    })
  }

  // Время решения о выходе: позже прежнего, даже если часы этого устройства отстают
  _leaveTs(record) {
    const before = isLeave(record.leave) ? record.leave.ts : 0
    return Math.max(this.messenger.now(), before + 1)
  }

  // Группа видит участника на связи (core/groupchat.js, review). Если мы ждали, кому её передать, чтобы выйти, —
  // передаём ему
  depart(chat, identity) {
    const m = this.messenger
    const record = this.get(chat.gid)
    if (record === null || !isLeaving(record) || !chat.leading || this.departing.has(chat.gid) || m.closed) return
    this.departing.add(chat.gid)
    this.leave(record.id, encodeAddress(unhex(identity)))
      .catch((err) => {
        if (!m.closed) m.emit('warning', 'группы: ' + err.message)
      })
      .finally(() => this.departing.delete(chat.gid))
  }

  // ------------------------------------------------------------------ что говорят группы

  // Группа показала, что человек в ней: согласие исполнено
  entered(chat) {
    const record = this.get(chat.gid)
    if (record === null || record.state !== 'yes') return
    this._locked(() => {
      const now = this.get(chat.gid)
      if (now.state === 'yes') return this._change(now, this._decide(now, 'in'))
    }).catch(() => {})
  }

  // У группы появилась база: каналы по ней и свои устройства. Участникам её ключ назовёт проход, который идёт следом:
  // до него ещё не решено, кто в новой базе есть (judged в core/thread.js)
  changed() {
    this.messenger.handover.refresh()
    this.messenger.keyring.review()
    this.messenger.emit('chats')
  }

  // ------------------------------------------------------------------ разговор с теми, кого зовём, и с теми, кто зовёт

  // Устройства собеседников на связи, которым верит чат на двоих с ними
  _links() {
    const m = this.messenger
    return m.handover.met().filter((link) => {
      const chat = m._byKey(link.key)
      return chat !== null && !chat.group && chat.trusts(link)
    })
  }

  // Разбирает то, что сказали, и говорит то, что положено знать. Вызывается, когда что-то меняется: запись
  // о группе, связь, сказанное на том конце. Одно и то же дважды не говорится (say)
  review() {
    const m = this.messenger
    if (m.closed || !m.loaded || m.revoked !== null) return
    for (const link of this._links()) {
      for (const [topic, message] of [...link.inbox]) {
        link.inbox.delete(topic)
        this._locked(() => this._hear(link.identity, message, link)).catch((err) => {
          if (!m.closed) m.emit('warning', 'группы: ' + err.message)
        })
      }
      for (const record of this.records.values()) {
        const invite = record.invites[link.identity]
        if (invite !== undefined) {
          if (invite.state === 'asked') {
            const chat = this.chat(record)
            link.say({ type: 'invite', group: record.gid, stamp: invite.stamp, title: chat === null ? record.title : chat.title }, 'invite' + record.gid)
          } else if (invite.state === 'off') {
            link.say({ type: 'uninvite', group: record.gid, stamp: invite.stamp }, 'invite' + record.gid)
          }
        }
        if (record.by === link.identity && (record.state === 'yes' || record.state === 'no')) {
          link.say({ type: 'answer', group: record.gid, stamp: record.stamp, yes: record.state === 'yes' }, 'answer' + record.gid)
        }
      }
    }
    const asked = [...this.records.values()].flatMap(({ invites }) => Object.keys(invites).filter((identity) => invites[identity].state === 'asked'))
    const mark = [...new Set(asked)].map((identity) => identity + this.reach(identity)).join()
    if (mark !== this.reached) {
      this.reached = mark
      m.emit('chats')
    }
  }

  // Что сказал собеседник
  async _hear(identity, message, link) {
    if (this.messenger.closed || !isKey(message.group)) return
    const record = this.get(message.group)
    if (message.type === 'invite') return this._invited(identity, message, record, link)
    if (record === null) return
    if (message.type === 'uninvite') {
      if (record.by !== identity || record.stamp !== message.stamp || (record.state !== 'asked' && record.state !== 'yes')) return
      return this._change(record, this._decide(record, 'off'))
    }
    if (message.type === 'answer') return this._answered(identity, message, record, link)
    if (message.type === 'group') {
      if (record.by !== identity || record.state !== 'yes' || !Array.isArray(message.bases)) return
      return this._receive(record, message.bases.filter(isBase), { by: identity })
    }
  }

  async _invited(identity, { group, stamp, title }, record, link) {
    if (!isStamp(stamp) || !isName(title)) return
    const m = this.messenger
    if (record === null) {
      const asked = [...this.records.values()].filter((one) => one.by === identity && one.state === 'asked')
      if (asked.length >= MAX_ASKED) return
      const now = m.now()
      const fresh = { gid: group, id: hex(crypto.randomBytes(8)), createdAt: now, encryptionKey: null, state: 'asked', stamp, at: now }
      return this._change({ ...fresh, stamps: [stamp], by: identity, title, clear: null, invites: {} }, {})
    }
    if (record.stamps.includes(stamp)) {
      // Пока человек думает, группу могли переименовать
      if (record.stamp === stamp && record.state === 'asked' && record.title !== title) await this._change(record, { title })
      return
    }
    const chat = this.chat(record)
    if (chat !== null && chat.member && record.state === 'in') {
      // Мы и так в группе. Или уже нет, а запись об этом ещё не пришла: вернёмся к приглашению, когда придёт
      link.inbox.set('invite' + group, { type: 'invite', group, stamp, title })
      return
    }
    // Вступить в эту группу человек уже согласился, а зовут его и ведущий, и помощник: второй раз не спрашиваем
    const state = record.state === 'yes' ? 'yes' : 'asked'
    await this._change(record, { ...this._decide(record, state, stamp), stamps: [...record.stamps, stamp].slice(-MAX_STAMPS), by: identity, title })
  }

  // Ответ того, кого звали. Согласился — добавляем его в группу и отдаём ключи
  async _answered(identity, { stamp, yes }, record, link) {
    const chat = this.chat(record)
    const invite = record.invites[identity]
    if (chat === null || invite === undefined || invite.stamp !== stamp) return
    if (yes !== true) {
      if (invite.state === 'asked') await this._change(record, { invites: { ...record.invites, [identity]: this._decide(invite, 'no') } })
      return
    }
    if (invite.state === 'asked') {
      if (!chat.managing) return
      try {
        await chat.add(identity)
      } catch (err) {
        // Ключ группы как раз меняется или места больше нет: повторим при следующей встрече
        link.inbox.set('answer' + record.gid, { type: 'answer', group: record.gid, stamp, yes })
        setTimeout(() => this.review(), 1000)
        throw err
      }
      const now = this.get(record.gid)
      await this._change(now, { invites: { ...now.invites, [identity]: this._decide(invite, 'in') } })
    }
    // Ключи могли не дойти: человек в группе, а его устройство всё ещё спрашивает
    if (chat.isMember(identity)) link.say({ type: 'group', group: record.gid, bases: chat.keys(link.bases) }, 'group' + record.gid)
  }

  // Ключи баз группы: от того, кто звал, или от другого своего устройства
  async _receive(record, bases, from) {
    const m = this.messenger
    // Другое своё устройство ещё не знает, что группу удалили
    if (isGone(record)) return
    if (record.encryptionKey === null) {
      const first = bases.find(({ key }) => key === record.gid)
      if (first === undefined) return
      await m.erased.release(record.gid)
      const opened = { ...record, encryptionKey: first.encryptionKey }
      await m._exclusive(async () => {
        if (m.closed || this.chat(record) !== null) return
        await this._save(opened)
        await this._openChat(opened, true)
      })
      this.messenger.keyring.review()
    }
    const chat = this.chat(record)
    if (chat === null) return
    for (const base of bases) if (!chat.has(base.key)) await chat.consider(base, from)
    m.emit('chats')
  }

  // ------------------------------------------------------------------ свои устройства

  // Рассказывает своему устройству о группах и разбирает то, что рассказало оно. Вызывает core/keyring.js,
  // и только для устройства, которому верит
  share(link) {
    const m = this.messenger
    if (m.closed || !m.loaded) return
    for (const [topic, message] of [...link.inbox]) {
      link.inbox.delete(topic)
      this._locked(() => this._merge(message)).catch((err) => {
        if (!m.closed) m.emit('warning', 'группы: ' + err.message)
      })
    }
    for (const record of this.records.values()) {
      const { gid, id, encryptionKey, ...rest } = record
      const chat = this.chat(record)
      link.say({ type: 'group', group: gid, ...rest, bases: chat === null ? [] : chat.keys(link.bases, chat.attached) }, 'group' + gid)
    }
  }

  async _merge(theirs) {
    if (this.messenger.closed || !isKey(theirs.group) || !isDecision(theirs) || !isTime(theirs.createdAt)) return
    const stamps = (Array.isArray(theirs.stamps) ? theirs.stamps : []).filter(isStamp)
    const clear = Array.isArray(theirs.clear) ? theirs.clear.filter(isKey) : null
    const by = isKey(theirs.by) ? theirs.by : null
    const title = isName(theirs.title) ? theirs.title : ''
    const invites = Object.entries(theirs.invites || {}).filter(([identity, invite]) => isKey(identity) && isDecision(invite))
    const bases = (Array.isArray(theirs.bases) ? theirs.bases : []).filter(isBase)
    const saved = theirs.saved === true
    const gone = goneOf(theirs)

    let record = this.get(theirs.group)
    if (record === null) {
      const fresh = { gid: theirs.group, id: hex(crypto.randomBytes(8)), createdAt: theirs.createdAt, encryptionKey: null, ...decision(theirs) }
      record = { ...fresh, stamps, by, title, clear, invites: Object.fromEntries(invites.map(([key, invite]) => [key, decision(invite)])) }
      if (saved) record.saved = true
      if (gone.length > 0) record.gone = gone
      await this._change(record, {})
    } else {
      const next = { ...record, stamps: [...new Set([...record.stamps, ...stamps])].slice(-MAX_STAMPS) }
      if (newer(theirs, record)) Object.assign(next, decision(theirs), { by, title })
      // Согласиться могли с обоих устройств: чисты только те, кого считают такими оба
      next.clear = record.clear === null || clear === null ? (record.clear === null ? clear : record.clear) : record.clear.filter((key) => clear.includes(key))
      next.invites = { ...record.invites }
      for (const [identity, invite] of invites) {
        if (next.invites[identity] === undefined || newer(invite, next.invites[identity])) next.invites[identity] = decision(invite)
      }
      // Выход, ждущий, кому передать группу: верно более позднее решение (сборки до 0.16.0 его не присылают)
      if (isLeave(theirs.leave) && (!isLeave(record.leave) || theirs.leave.ts > record.leave.ts)) next.leave = { on: theirs.leave.on, ts: theirs.leave.ts }
      // Сборка до 0.21.0 отметки не знает и присылает запись без неё
      if (saved && record.saved !== true) next.saved = true
      // Сборка до 0.24.1 об удалённых группах не знает
      if (gone.some((stamp) => !goneOf(record).includes(stamp))) next.gone = [...new Set([...goneOf(record), ...gone])].slice(-MAX_STAMPS)
      // Группу удалили на другом своём устройстве
      if (isGone(next) && this.chat(record) !== null) return this._bury(next)
      if (JSON.stringify(next) !== JSON.stringify(record)) await this._change(next, {})
      record = next
    }
    if (bases.length > 0) await this._receive(record, bases, { own: true })
    const chat = this.chat(record)
    if (chat !== null) await chat.refresh()
    if (saved) await this.messenger.saved.found(record)
  }
}

module.exports = { Groups, newer }
