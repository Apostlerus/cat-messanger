// Чат на двоих на этом устройстве: кто в нём, вход и смена ключа. Базы, лента и картинки — общее с группой,
// оно в core/thread.js.
//
// У чата бывает несколько баз (parts): при смене ключа заводится новая, с новым ключом. Почему так и какая
// из них нынешняя, решают правила в core/lineage.js, здесь — сама работа:
//   - переписка читается из всех баз, пишем только в нынешнюю. Если ключ уже сменился, а новая база ещё
//     не получена, сообщение ждёт: прежнюю читают те, ради кого ключ и меняли;
//   - прежние базы остаются открытыми: в них может прийти написанное устройством, которое о смене ещё не знает;
//   - ключ новой базы собеседник получает по каналу kot/chats (core/handover.js), свои устройства — из личной базы.
//
// Откуда берётся новая база:
//   - ключ сменили здесь (rekey): человек нажал «Сменить ключ» или отозвал устройство, которое ключ знает;
//   - о ней сказал собеседник или личная база (consider). Пока не пришла первая запись, такая база ждёт (waiting):
//     в чат она попадёт, только если продолжает его и участники в ней те же. Иначе тот, кто меняет ключ,
//     вписал бы в чат постороннего.
//
// В хранилище устройства (core/localdb.js) две записи. chat/<id> — первая база чата на этом устройстве, какой её
// знают и прежние сборки; line/<id> — все базы и остальное, что нужно после смены ключа. Отдельно — ради возврата
// на прежнюю сборку: обновление, которое не запустилось, откатывается само (core/updates.js).
const crypto = require('hypercore-crypto')

const { openChat, join, ops, members, devices, deviceState, readOrigin, countMessages, hex, unhex } = require('./chat')
const { readOne, logLength, nameNewer, readChains } = require('./base')
const { encodeAddress, encodeInvite } = require('./codec')
const { Thread, Part } = require('./thread')
const lineage = require('./lineage')
const { t } = require('./lang')

// Запись входа повторяется не чаще, чем раз в столько миллисекунд
const JOIN_RETRY = 3000
// Сколько отправка ждёт, пока придёт новая база. Обычно это секунда-другая
const WRITE_WAIT = 8000
// Сколько лента нового чата ждёт первую запись базы: по ней видно, что написано раньше, в прежних базах
const ORIGIN_WAIT = 15 * 1000
// Столько предложенных баз могут ждать проверки сразу. Открытая база стоит места и памяти
const MAX_WAITING = 8

class Chat extends Thread {
  // record  { id, key, encryptionKey, createdAt } и adopted: чат пришёл с другого своего устройства
  constructor(messenger, record, opts) {
    super(messenger, record, opts)
    this.peer = null // личность собеседника (hex)
    this.peerJoined = false // вошло ли в чат хотя бы одно его устройство
    this.peerBehind = false // вошло, но новой базы ещё не получило
    this.peerName = '' // как собеседник называет себя; пусто — никак
    this.gone = new Set() // свои устройства, которым верить нельзя
    this.lost = new Set() // все отозванные устройства чата, свои и собеседника
    this.intruders = new Set() // устройства собеседника, которые подключило уже отозванное (sift в core/lineage.js)
    this.leaked = new Set() // кто из своих отозванных и из чужаков знает нынешний ключ
    this.exposed = new Set() // кто из них ещё может читать собеседника: он пишет в прежнюю базу
    this.tried = new Map() // какие отзывы база уже не приняла
    this.ticks = false
  }

  // Открывает чат с диска или по ключам; если ключей нет (record.key === null), создаёт его на двоих с peer
  open(peer = null) {
    return super.open((base) => [ops.init(base, this.messenger.device), ops.addMember(peer)])
  }

  _connect(store, opts) {
    return openChat(store, opts)
  }

  _start(base, opts) {
    return readOrigin(base, opts)
  }

  // Встречаются с собеседником по ключу любой базы: отставшее устройство знает только прежнюю
  get meeting() {
    return [...this.parts.keys()]
  }

  // ------------------------------------------------------------------ проход по базам

  async _refresh() {
    if (this.closed) return
    const m = this.messenger
    const me = m.identity
    let changed = false // изменилось ли то, что лежит в line/<id>
    let known = false // узнали ли, с чего началась какая-то из баз

    for (const part of this.parts.values()) {
      part.devices = await devices(part.base)
      part.people = await members(part.base)
      if (part.by === null) {
        const init = await readOne(part.base, 'meta/init')
        if (init !== null) part.by = init.value.by
      }
      if (part.origin !== null || part.broken) continue
      part.origin = await this._origin(part)
      if (part.origin !== null) known = changed = true
    }
    if (await this._settle()) changed = true

    const parts = this.attached

    // Участники
    this.peer = null
    this.peerJoined = false
    for (const part of parts) {
      if (this.peer === null) this.peer = this._other(part)
      if (this.peer !== null && part.people.some((person) => person.key === this.peer && person.devices > 0)) this.peerJoined = true
    }

    // Кто отозван и какая база нынешняя
    this.gone = await this._strangers(parts)
    await this._peerChains(parts)
    this.intruders = lineage.sift(parts, (d) => (this.chains.has(d.key) ? this.chains.get(d.key) : null), me)
    this.lost = lineage.revokedIn(parts, this.gone, this.intruders)
    this.now = lineage.current(parts, this.lost, this.intruders)
    this.judged = parts
    const now = this.now

    // Сообщения — в ленту. Сначала решаем, чьи не считать: база, только что попавшая в ленту, читается сразу
    await this.feed.cut(lineage.cutsOf(parts, this.lost))
    await this.feed.withhold(lineage.logsOf(parts, this.intruders))
    for (const part of parts) {
      const left = this.openedAt + ORIGIN_WAIT - Date.now()
      if (part.origin !== null || part.broken || left <= 0) await this._feed(part)
      else if (this.feedTimer === null) this.feedTimer = setTimeout(() => this.refresh().catch(() => {}), left + 10)
    }

    this.member = now.people.some((person) => person.key === me)
    this.revoked = null
    for (const part of parts) {
      const record = part.devices.find((d) => d.key === hex(part.base.local.key))
      if (record === undefined || !record.revoked) continue
      if (this.revoked !== 'done') this.revoked = record.fixed ? 'done' : 'pending'
    }
    const active = this.revoked === null && m.revoked === null

    // Устройство входит само, как только видит свою личность в списке участников.
    // Раньше нельзя: запись входа встала бы в порядке до записи об участнике и была бы отвергнута.
    // Отозванное устройство в чаты больше не входит. Если база уже не последняя, ждём последнюю
    const record = now.devices.find((d) => d.key === hex(now.base.local.key)) || null
    const retry = Date.now() - now.joinAt >= JOIN_RETRY
    if (this.member && record === null && !now.base.writable && active && !this.moving && retry) {
      now.joinAt = Date.now()
      await join(now.base, m.device)
    }
    if (this.since === null && this.accepted) {
      this.since = Date.now()
      changed = true
    }

    await this._names(parts, active && record !== null)
    if (active) await this._revoke(parts)

    // Знает ли нынешний ключ кто-то из отозванных. Пока собеседник пишет в прежнюю базу, то же и о ней
    const rules = { me, gone: this.gone, known: (key) => m.leakedKey(key) }
    this.leaked = lineage.leakedTo(now, parts, rules)
    // Чужак знает ключ базы, в которую вошёл. Хозяин сменит его, когда встретится с нами, но до тех пор вор читал бы
    // всё, что мы пишем. Поэтому ключ меняем сами: новую базу получат только устройства собеседника, принятые вовремя
    for (const device of this.intruders) if (lineage.listed(now, device) !== null) this.leaked.add(device)
    const met = (part) => part.devices.some((d) => d.identity === this.peer && !this.lost.has(d.device))
    this.peerBehind = this.peerJoined && !met(now) && parts.some(met)
    this.exposed = new Set(this.leaked)
    if (this.peerBehind) {
      for (const part of lineage.latest(parts.filter(met))) for (const device of lineage.leakedTo(part, parts, rules)) this.exposed.add(device)
    }
    this._schedule()

    if (changed) await this._store()
    if (known) m.unite().catch(() => {})
    this.review()
    m.groups.review() // устройство собеседника могли только что принять в чат или отозвать
    m.calls.recheck(this)
    this._notify(parts)
  }

  // Кто собеседник в этой базе: её создатель, а если создали её мы — тот, кого мы в неё вписали. null — ещё неизвестно.
  // Просто «второй в списке участников» не годится: создатель может вписать кого угодно, и чат с ним самим назывался
  // бы у нас именем знакомого (до 0.24.2 так и было). А кто создал базу, подделать нельзя: это подпись в первой записи
  _other(part) {
    const me = this.messenger.identity
    const by = part.origin === null ? part.by : part.origin.identity
    if (by === null || by !== me) return by
    const other = part.people.find((person) => person.key !== me)
    return other === undefined ? null : other.key
  }

  // Разбирает базы, о которых сказали, но про которые ещё не ясно, продолжают ли они этот чат
  async _settle() {
    const m = this.messenger
    let changed = false
    for (const part of [...this.parts.values()]) {
      if (!part.waiting) continue
      if (part.broken) {
        await this._drop(part, 'начало предложенной базы не читается')
        changed = true
        continue
      }
      if (part.origin === null) continue
      const attached = this.attached
      if (!attached.some((other) => lineage.related(part, other))) {
        // Об одной из прежних баз может быть ещё неизвестно, что она продолжает
        if (attached.some((other) => other.origin === null && !other.broken)) continue
        if (part.own) m.separate(this, part).catch(() => {})
        else await this._drop(part, 'предложенная база не продолжает этот чат')
        changed = true
        continue
      }
      // Участники приходят отдельными записями: ждём обоих
      if (part.people.length < 2) continue
      const ours = attached.map((other) => this._other(other)).find((peer) => peer !== null) || null
      const theirs = this._other(part)
      const strange = part.people.some((person) => person.key !== m.identity && person.key !== theirs)
      if (strange || !part.people.some((person) => person.key === m.identity) || (ours !== null && theirs !== ours)) {
        await this._drop(part, 'в предложенной базе другие участники')
        changed = true
        continue
      }
      part.waiting = false
      part.live = this.since !== null && part.origin.at !== null && this.since < part.origin.at
      this.attachedAt = ++this.clock
      changed = true
      m.announce(this)
    }
    return changed
  }

  // Отпускает базу, которая оказалась отдельным чатом. Возвращает, была ли она ещё здесь
  release(part) {
    return this._locked(async () => {
      if (this.closed || this.parts.get(part.key) !== part) return false
      await this._remove(part)
      await this._store()
      return true
    })
  }

  // Забирает базы и ленту другого чата: оказалось, что это один и тот же
  async absorb(other) {
    await this._locked(async () => {
      const m = this.messenger
      await other.close()
      for (const key of other.parts.keys()) m.free(key, other)
      // Сообщения баз, которые этот чат уже читал, в его ленте стоят: второй раз их не берём
      const here = new Set([...this.parts.keys(), ...this.strayed.keys()])
      const parts = []
      for (const record of [...this.strayed.values(), ...[...other.parts.values()].map((part) => part.record), ...other.strayed.values()]) {
        if (this.parts.has(record.key) || parts.some((part) => part.key === record.key)) continue
        if (m.claim(record.key, this)) parts.push(new Part({ ...record, mark: ++this.clock }))
        else this.strayed.set(record.key, record)
      }
      for (const part of parts) this.strayed.delete(part.key)
      if (parts.some((part) => !part.waiting)) this.attachedAt = this.clock
      const bases = [...[...this.parts.values(), ...parts].map((part) => part.record), ...this.strayed.values()]
      await this.feed.absorb(other.feed, other.record.key, here, (batch) => {
        batch.put('line/' + this.id, { since: this.since, attachedAt: this.attachedAt, bases })
        batch.del('chat/' + other.id)
        batch.del('line/' + other.id)
      })
      for (const part of parts) await this._openPart(part)
    })
    await this.refresh()
  }

  // Имена: как собеседник называет себя и как мы сами
  async _names(parts, canWrite) {
    const m = this.messenger
    let theirs = null
    for (const part of this.peer === null ? [] : parts) {
      const entry = await readOne(part.base, 'profile/' + this.peer)
      if (entry !== null && (theirs === null || nameNewer(entry.value, theirs))) theirs = entry.value
    }
    this.peerName = theirs === null ? '' : theirs.name

    // Своё имя человек задаёт в личной базе, а в чат его дописывает любое его устройство, принятое в чат.
    // Дописывает, только если имя в личной базе новее, чем в чате: устройство, давно не бывшее на связи
    // со своими, свежее имя старым не затрёт
    const named = m.snapshot === null ? null : m.snapshot.profile
    const now = this.now
    if (named === null || !canWrite || !now.base.writable) return
    const here = await readOne(now.base, 'profile/' + m.identity)
    const behind = here === null ? named.name !== '' : nameNewer(named, here.value)
    const mark = named.ts + ':' + named.name
    // Одну и ту же запись второй раз не пишем, даже если база её не приняла
    if (!behind || now.published === mark) return
    now.published = mark
    await now.base.append(ops.profile(named.name, named.ts))
  }

  // Отзыв своего устройства дописывается в каждую базу, где оно числится: по этой записи о нём узнают собеседник
  // и само отозванное, а его голос перестаёт быть нужен
  async _revoke(parts) {
    for (const part of parts) {
      if (!part.base.writable) continue
      const state = part.devices.map((d) => d.key + (d.revoked ? 'r' : 'a') + (d.fixed ? 'f' : 'u')).join(',')
      for (const d of part.devices) {
        if (d.revoked || d.identity !== this.messenger.identity || !this.gone.has(d.device)) continue
        // База может отзыв не принять: последнее голосующее устройство убрать нельзя.
        // Тогда повторяем, только когда состав устройств изменится
        if (this.tried.get(d.key) === state) continue
        this.tried.set(d.key, state)
        await part.base.append(ops.revoke(unhex(d.key)))
      }
    }
  }

  // Сообщает окну, если изменилось то, что оно показывает
  _notify(parts) {
    const m = this.messenger
    const shown = [this.peer, this.peerJoined, this.peerBehind, this.state, this.moving, this.peerName, this.now.key].join('|')
    if (shown !== this.shown) {
      this.shown = shown
      m.emit('chats')
      m.unite().catch(() => {})
    }
    // Пока собеседник не получил новую базу, его голоса в ней нет, и ✓✓ говорило бы неправду (см. fixed)
    if (this.peerBehind !== this.ticks) {
      this.ticks = this.peerBehind
      m.emit('feed', { id: this.id, added: 0, removed: 0, fixed: 1 })
    }
    // Состав своих устройств в чате изменился: это видно на экране «Мои устройства»
    const own = parts
      .flatMap((part) => part.devices.filter((d) => d.identity === m.identity))
      .map((d) => d.key + (d.revoked ? 'r' : 'a') + (d.fixed ? 'f' : 'u'))
      .concat(this.now.key, ...this.exposed)
      .join(',')
    if (own !== this.own) {
      this.own = own
      m.emit('devices')
      m.reconcile().catch(() => {})
    }
  }

  // Ключ сменился, а новая база ещё не получена. База, которую уже продолжает одна из наших, и та,
  // о которой узнали до неё, писать не мешают. База, занятая другим чатом, вернётся, когда чаты сведут
  get moving() {
    if (this.strayed.size > 0) return true
    const attached = this.attached
    const past = (part) => attached.some((other) => other.origin !== null && other.origin.after.includes(part.key))
    return [...this.parts.values()].some((part) => part.waiting && part.mark > this.attachedAt && !past(part))
  }

  // ready     можно писать
  // joining   наша личность в списке есть, устройство входит
  // waiting   данных чата ещё нет: создатель чата не появлялся в сети
  // revoked   это устройство в чате отозвано
  get state() {
    if (this.revoked !== null) return 'revoked'
    if (this.accepted) return 'ready'
    return this.member ? 'joining' : 'waiting'
  }

  // Почему отсюда сейчас нельзя писать; null — можно
  get refusal() {
    return this.accepted ? null : t('Вы ещё не вошли в этот чат. Вход завершится, когда создатель чата появится в сети')
  }

  // Состояние устройства в чате, своего или собеседника, с учётом всех баз. К состояниям базы (deviceState
  // в core/base.js) прибавляется waiting: нового ключа устройство ещё не получило.
  //   revoking  отозвано, но переписку ещё может читать: ключ не сменён или собеседник нового не получил
  stateOf(device) {
    const parts = this.attached
    const known = parts.some((part) => lineage.listed(part, device) !== null)
    if (this.lost.has(device)) return this.exposed.has(device) ? 'revoking' : known ? 'revoked' : 'absent'
    const here = deviceState(this.now.devices, device)
    return here === 'absent' && known ? 'waiting' : here
  }

  // Закреплено ли сообщение ленты. Пока собеседник не получил новую базу, большинство в ней — мы сами
  fixed(entry) {
    return entry.fixed && !(this.peerBehind && this.partOf(entry.base) === this.now)
  }

  get invite() {
    return encodeInvite({ key: this.base.key, encryptionKey: unhex(this.now.encryptionKey) })
  }

  get address() {
    return this.peer === null ? null : encodeAddress(unhex(this.peer))
  }

  async info() {
    const [last] = await this.feed.read({ limit: 1, me: this.messenger.identity })
    // Сколько чужих сообщений человек на этом устройстве ещё не видел (не больше UNREAD_LIMIT).
    // У чата, пришедшего с другого своего устройства, прежняя переписка не считается
    const unread = await this.feed.unread(this.messenger.identity, { history: this.record.adopted !== true })
    return {
      id: this.id,
      group: null,
      peer: this.address,
      // Имена собеседника: как он называет себя сам и как его подписал владелец устройства.
      // Пустая строка — такого имени нет. Подпись главнее: её выбрал сам человек
      peerName: this.peerName,
      contactName: this.messenger._contactName(this.peer),
      // Что собеседник сказал о себе и на связи ли он (core/profiles.js); null, пока он неизвестен
      peerProfile: this.peer === null ? null : this.messenger.profiles.about(this.peer),
      peerJoined: this.peerJoined,
      state: this.state,
      // Под какими id этот чат был виден раньше: два чата оказались одним (unite в core/messenger.js)
      formerly: [...this.messenger.united].filter(([, now]) => now === this.id).map(([old]) => old),
      // Смена ключа. changedAt — когда появился нынешний ключ; null — ключ первый.
      // moving — нового ключа ждёт это устройство, peerBehind — собеседник
      changedAt: this.now.origin === null ? null : this.now.origin.at,
      moving: this.moving,
      peerBehind: this.peerBehind,
      createdAt: this.record.createdAt,
      size: this.feed.size,
      unread: unread.count,
      lastUnread: unread.last === null ? null : this._glance(unread.last),
      // Упоминания бывают только в группе (core/mentions.js)
      called: 0,
      calls: [],
      lastCall: null,
      last: last ? this._glance(last) : null
    }
  }

  // Сообщение коротко, для списка чатов и уведомлений
  _glance(entry) {
    return {
      text: entry.text,
      image: entry.image !== undefined, // в сообщении картинка; текст тогда — подпись, он может быть пустым
      // Файл (его имя) или голосовое (с 0.17.0); текст тогда — подпись, он может быть пустым
      file: entry.file === undefined ? null : entry.file.name,
      voice: entry.voice !== undefined,
      ts: entry.ts,
      at: entry.at,
      history: entry.history === true,
      mine: entry.identity === this.messenger.identity,
      // Это нужно только группе (core/groupchat.js)
      author: null,
      event: null
    }
  }

  // ------------------------------------------------------------------ смена ключа

  // Почему это устройство сейчас не может сменить ключ; null — может
  _cannot() {
    if (this.messenger.revoked !== null || this.revoked !== null) return t('Это устройство отозвано: сменить ключ с него нельзя')
    if (!this.accepted || this.peer === null) return t('Вы ещё не вошли в этот чат. Вход завершится, когда создатель чата появится в сети')
    if (this.moving) return t('Ключ чата уже сменился, а новая переписка ещё не получена. Повторите, когда собеседник появится в сети')
    return null
  }

  // Меняет ключ чата: заводит новую базу. Без manual — только если нынешний ключ знает отозванное устройство
  async rekey({ manual = false } = {}) {
    await this._locked(async () => {
      await this._refresh()
      if (this.closed || (!manual && this.leaked.size === 0)) return
      const refusal = this._cannot()
      if (refusal !== null) throw new Error(refusal)
      await this._rekey()
    })
    await this.refresh()
  }

  async _rekey() {
    const m = this.messenger
    const parts = this.attached
    const from = []
    for (const part of lineage.latest(parts)) from.push({ key: part.key, count: await countMessages(part.base) })

    // Отозванные, которые в чате числятся. О тех, кто в него не входил, собеседнику знать незачем
    const gone = []
    for (const device of this.lost) {
      const records = parts.flatMap((part) => part.devices.filter((d) => d.device === device).map((d) => ({ part, ...d })))
      if (records.length === 0) continue
      const logs = {}
      for (const { part, key, identity } of records) {
        if (identity !== m.identity) continue
        const seen = await logLength(part.base, key)
        logs[key] = this.feed.cuts.has(key) ? Math.min(seen, this.feed.cuts.get(key)) : seen
      }
      gone.push({ device, identity: records[0].identity, logs })
    }

    const part = new Part({ key: null, encryptionKey: hex(crypto.randomBytes(32)), ns: this._ns(), live: true, own: true })
    await this._openPart(part)
    try {
      // Всё одной записью: оборвётся запуск — останется прежняя база, а не половина новой
      const start = [ops.next(part.base, m.device, { after: parts.map((p) => p.key), from, gone, at: Date.now() }), ops.addMember(unhex(this.peer))]
      const named = m.snapshot === null ? null : m.snapshot.profile
      if (named !== null && named.name !== '') start.push(ops.profile(named.name, named.ts))
      await part.base.append(start)
      part.origin = await readOrigin(part.base)
    } catch (err) {
      this.parts.delete(part.key)
      await part.close()
      m.free(part.key, this)
      throw err
    }
    this.attachedAt = ++this.clock
    await this._store()
    m.announce(this)
  }

  // Нынешний ключ знает отозванное устройство: ключ меняется сам. Делает это то устройство, которое отзывало
  // (оно записало чат в нынешнюю личную базу). Остальные ждут: если все сменят ключ разом, баз будет столько же,
  // сколько устройств. Если то устройство не успело, ключ сменит любое другое
  _schedule() {
    const m = this.messenger
    if (this.leaked.size === 0 || m.keyring.moving || this._cannot() !== null) {
      clearTimeout(this.timer)
      this.timer = null
      return
    }
    if (this.timer !== null) return
    const wait = m.recordedBy(this.now.key) === m.deviceKey ? 0 : m.rekeyWait
    this.timer = setTimeout(() => {
      m.rekeyInTurn(this).finally(() => {
        this.timer = null
      })
    }, wait)
  }

  // О базе сказали: собеседник (по каналу) или личная база (own)
  async consider({ key, encryptionKey }, { own = false } = {}) {
    const added = await this._locked(async () => {
      // База может числиться и за другим чатом: тогда их сведёт unite (core/messenger.js)
      if (this.closed || this.has(key)) return false
      if (!own && [...this.parts.values()].filter((part) => part.waiting).length >= MAX_WAITING) return false
      if (!this.messenger.claim(key, this)) return false
      await this._openPart(new Part({ key, encryptionKey, ns: this._ns(), waiting: true, own, mark: ++this.clock }))
      await this._store()
      return true
    })
    if (!added) return
    this.messenger.announce(this)
    await this.refresh()
  }

  // Через кого подключены устройства собеседника (sift в core/lineage.js). Нужно, только если у него есть отозванные.
  // Чего прочесть не вышло, того не узнать и потом: вход устройства в базу — первая запись его журнала
  async _peerChains(parts) {
    const me = this.messenger.identity
    if (!parts.some((part) => part.devices.some((d) => d.revoked && d.identity !== me))) return
    for (const part of parts) {
      // Первой записи журнала на диске может ещё не быть: до 0.24.2 устройства догоняли историю готовым видом, без
      // журналов, и их докачивает fetchLogs (core/base.js). Тогда читаем снова на следующем проходе
      const fresh = part.devices.filter((d) => d.identity !== me && !Array.isArray(this.chains.get(d.key)))
      if (fresh.length === 0) continue
      const read = await readChains(part.base, fresh)
      for (const d of fresh) this.chains.set(d.key, read.has(d.key) ? read.get(d.key) : null)
    }
  }

  // Собеседник ли на том конце, и не отозвано ли его устройство
  _knows(link) {
    const part = this.parts.get(link.key)
    if (part === undefined || part.waiting || link.identity !== this.peer) return false
    return !this.lost.has(link.device) && !lineage.barred(link.chain, this.attached, this.lost)
  }

  // Можно ли говорить с этим устройством о группах: оно ещё и принято в этот чат
  trusts(link) {
    return this._knows(link) && this.attached.some((part) => lineage.accepted(part, link.device))
  }

  // Отдаёт ключи устройствам собеседника, которые сейчас на связи, и разбирает то, что предложили они.
  // Вызывается после каждого прохода: кто принят и кто отозван, могло измениться
  review() {
    const m = this.messenger
    if (m.revoked !== null || this.revoked !== null || this.peer === null) return
    const parts = this.judged
    const told = new Set() // каналов к одному устройству столько, сколько у нас общих баз: о прочтении — по одному
    for (const link of m.handover.met()) {
      if (!this._knows(link)) continue
      for (const offer of link.offer || []) if (!this.has(offer.key)) this.consider(offer).catch(() => {})
      const bases = parts
        .filter((p) => lineage.entitled(p, parts, link, this.lost))
        .map(({ key, encryptionKey }) => ({ key, encryptionKey }))
      if (bases.length > 0) link.say({ type: 'keys', bases })
      if (told.has(link.device) || !this.trusts(link)) continue
      told.add(link.device)
      this._shareReads(link)
    }
  }

  // ------------------------------------------------------------------ отправка

  // База, в которую можно писать прямо сейчас. Ждёт, пока придёт новая, а если нынешний ключ знает
  // отозванное устройство, сначала меняет его: первое же сообщение после отзыва уходит под новым
  async target() {
    const until = Date.now() + WRITE_WAIT
    let renewed = false
    for (;;) {
      await this.refresh()
      this.messenger.refuse(this)
      if (this.leaked.size > 0 && !renewed && this._cannot() === null) {
        renewed = true
        await this.rekey()
        continue
      }
      if (!this.moving && this.leaked.size === 0 && this.now.base.writable) return this.now
      if (Date.now() >= until) {
        throw new Error(t('Ключ чата сменился, а новая переписка ещё не получена. Отправить можно будет, когда собеседник или другое ваше устройство появится в сети'))
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
}

module.exports = { Chat, Part }
