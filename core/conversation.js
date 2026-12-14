// Чат на этом устройстве: его базы, лента, картинки, вход и смена ключа.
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
const { readOne, readChains, logLength, nameNewer } = require('./base')
const { encodeAddress, encodeInvite } = require('./codec')
const { Feed } = require('./feed')
const { Pictures } = require('./pictures')
const lineage = require('./lineage')
const account = require('./account')

// Запись входа повторяется не чаще, чем раз в столько миллисекунд
const JOIN_RETRY = 3000
// Сколько отправка ждёт, пока придёт новая база. Обычно это секунда-другая
const WRITE_WAIT = 8000
// Сколько лента нового чата ждёт первую запись базы: по ней видно, что написано раньше, в прежних базах
const ORIGIN_WAIT = 15 * 1000
// Столько предложенных баз могут ждать проверки сразу. Открытая база стоит места и памяти
const MAX_WAITING = 8

// Одна база чата. Поля key, origin и devices читают правила (core/lineage.js)
class Part {
  constructor({ key, encryptionKey, ns, origin = null, live = false, waiting = false, own = false, mark = 0 }) {
    this.key = key // hex; null — базу ещё предстоит создать
    this.encryptionKey = encryptionKey
    this.ns = ns // пространство имён в хранилище журналов
    this.origin = origin // с чего база началась (readOrigin в core/chat.js)
    this.live = live // появилась, когда устройство в чате уже было: сообщения в ней — не история
    this.waiting = waiting // ещё неизвестно, продолжает ли она этот чат
    this.own = own // о ней сказала личная база, а не собеседник
    this.mark = mark // когда о ней узнали, по счёту чата (clock)
    this.first = false // первая база чата на этом устройстве

    this.base = null
    this.pictures = null // журналы картинок (core/pictures.js)
    this.devices = []
    this.people = []
    this.fed = false // идут ли её сообщения в ленту
    this.seeking = false // ждём ли из сети первую запись
    this.broken = false // первая запись не читается
    this.joinAt = 0
    this.published = '' // какое своё имя это устройство уже дописало в базу
  }

  get record() {
    const { key, encryptionKey, ns, origin, live, waiting, own, mark } = this
    return { key, encryptionKey, ns, origin, live, waiting, own, mark }
  }

  async close() {
    if (this.pictures !== null) await this.pictures.close().catch(() => {})
    if (this.base !== null) await this.base.close().catch(() => {})
  }
}

class Chat {
  // record  { id, key, encryptionKey, createdAt } и adopted: чат пришёл с другого своего устройства
  // fresh   чат только что появился на этом устройстве, а не открыт с диска
  constructor(messenger, record, { fresh = false } = {}) {
    this.messenger = messenger
    this.record = record
    this.id = record.id
    this.parts = new Map() // ключ базы -> Part, вместе с ожидающими
    this.now = null // нынешняя база
    this.strayed = new Map() // ключ -> запись базы этого чата, которая занята другим чатом
    this.unfit = new Set() // базы, которые предлагали, а они не подошли
    this.clock = 0 // счёт событий чата: о какой базе когда узнали
    this.attachedAt = 0 // когда по этому счёту принята последняя
    // С какого времени устройство в чате; null — ещё не вошло, 0 — давно, до сборки со сменой ключа
    this.since = fresh ? null : 0
    this.feed = null

    this.peer = null // личность собеседника (hex)
    this.peerJoined = false // вошло ли в чат хотя бы одно его устройство
    this.peerBehind = false // вошло, но новой базы ещё не получило
    this.peerName = '' // как собеседник называет себя; пусто — никак
    this.member = false // числится ли наша личность в участниках
    this.revoked = null // отозвано ли это устройство в этом чате: null, 'pending' или 'done'
    this.gone = new Set() // свои устройства, которым верить нельзя
    this.lost = new Set() // все отозванные устройства чата, свои и собеседника
    this.leaked = new Set() // кто из своих отозванных знает нынешний ключ
    this.exposed = new Set() // кто из них ещё может читать собеседника: он пишет в прежнюю базу
    this.chains = new Map() // журнал -> через кого подключено устройство
    this.tried = new Map() // какие отзывы база уже не приняла

    this.opened = false
    this.running = null
    this.again = false
    this.queue = Promise.resolve()
    this.timer = null // отложенная смена ключа
    this.feedTimer = null // лента первой базы ждёт её первую запись
    this.openedAt = Date.now()
    this.closed = false
    this.shown = ''
    this.ticks = false
    this.own = '' // свои устройства в чате: по этой строке видно, что их состав изменился
    this.fetching = new Set() // места ленты, картинки которых сейчас скачиваются
    this.picturesRun = null
    this.picturesAgain = false
  }

  // Действия, которые меняют набор баз, и проходы по ним идут по одному
  _locked(fn) {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => {})
    return run
  }

  // Базы, которые точно принадлежат чату
  get attached() {
    return [...this.parts.values()].filter((part) => !part.waiting)
  }

  // База нынешняя: в неё пишут
  get base() {
    return this.now.base
  }

  get pictures() {
    return this.now.pictures
  }

  has(key) {
    return this.parts.has(key) || this.unfit.has(key)
  }

  // ------------------------------------------------------------------ открытие

  // Открывает чат с диска или по ключам; если ключей нет (record.key === null), создаёт его на двоих с peer
  async open(peer = null) {
    const m = this.messenger
    const saved = await m.db.get('line/' + this.id)
    const list = saved === null ? [] : saved.bases
    if (saved !== null) {
      this.since = saved.since
      this.attachedAt = saved.attachedAt
      this.clock = Math.max(this.attachedAt, ...list.map((b) => b.mark))
    }

    const { key, encryptionKey } = this.record
    const first = new Part({ ...list.find((b) => b.key === key), key, encryptionKey, ns: 'chat-' + this.id })
    first.first = true
    await this._openPart(first)
    if (key === null) await first.base.append([ops.init(first.base, m.device), ops.addMember(peer)])
    this.record.key = first.key
    this.now = first
    for (const record of list) {
      if (record.key === first.key) continue
      if (m.claim(record.key, this)) await this._openPart(new Part(record))
      else this.strayed.set(record.key, record)
    }

    this.feed = new Feed(m.db, this.id, {
      lateTolerance: m.lateTolerance,
      onchange: (changes) => {
        m.emit('feed', { id: this.id, ...changes })
        m.emit('chats') // в списке чатов меняется последнее сообщение
        this.syncPictures().catch(() => {}) // в новых сообщениях могут быть картинки
      }
    })
    await this.feed.ready()
    if (first.origin === null) first.origin = await this._origin(first)
    // Чат был здесь и раньше: ленту не держим, даже если первой записи базы на диске нет
    if (this.since !== null) await this._feed(first)
    // Картинки, не скачанные до прошлого выключения, ставятся на загрузку снова
    await this.syncPictures()

    this.opened = true
    await this.refresh()
  }

  // Ключ базы к этому времени уже занят за чатом (claim в core/messenger.js). У новой базы ключа ещё нет
  async _openPart(part) {
    const m = this.messenger
    part.base = await openChat(m.store.namespace(part.ns), {
      key: part.key === null ? null : unhex(part.key),
      encryptionKey: unhex(part.encryptionKey),
      ackInterval: m.ackInterval,
      wakeup: m.wakeup
    })
    part.key = hex(part.base.key)
    m.claim(part.key, this)
    part.base.on('error', (err) => m.emit('warning', 'чат ' + this.id + ': ' + err.message))
    part.base.on('warning', (err) => m.emit('warning', 'чат ' + this.id + ': ' + err.message))
    part.base.on('update', () => this.refresh().catch(() => {}))
    part.base.on('writable', () => this.refresh().catch(() => {}))
    // Картинки лежат в своём пространстве имён хранилища, рядом с базой, но не в ней
    part.pictures = new Pictures(m.store.namespace(part.ns.replace(/^chat-/, 'pictures-')), unhex(part.encryptionKey))
    this.parts.set(part.key, part)
    // Ищем собеседника и свои устройства по ключу каждой базы: отставшие знают только прежнюю
    m.swarm.join(part.base.discoveryKey, { server: true, client: true })
  }

  // Базы чата и остальное, что нужно помнить после смены ключа
  _store() {
    const bases = [...[...this.parts.values()].map((part) => part.record), ...this.strayed.values()]
    return this.messenger._put('line/' + this.id, { since: this.since, attachedAt: this.attachedAt, bases })
  }

  _ns() {
    return 'chat-' + this.id + '-' + hex(crypto.randomBytes(8))
  }

  // Первая запись базы. Её может не быть на диске: устройство, которое догоняет историю разом, старые
  // журналы целиком не качает. Тогда просим её у сети, а пока null
  async _origin(part) {
    try {
      const origin = await readOrigin(part.base)
      if (origin !== null) return origin
    } catch (err) {
      part.broken = true
      return null
    }
    if (!part.seeking) {
      part.seeking = true
      readOrigin(part.base, { wait: true })
        .catch(() => null)
        .then(() => {
          part.seeking = false
          if (!this.closed) this.refresh().catch(() => {})
        })
    }
    return null
  }

  // Сообщения базы идут в ленту
  async _feed(part) {
    if (part.fed) return
    part.fed = true
    const after = part.origin === null ? [] : part.origin.from
    await this.feed.add(part.base, { first: part.first, live: part.live, after })
  }

  // ------------------------------------------------------------------ проход по базам

  // Перечитывает из баз, кто в чате, какая из них нынешняя, и при необходимости входит в неё.
  // Вызовы идут по очереди, как в ленте
  refresh() {
    if (!this.opened) return Promise.resolve()
    if (this.running !== null) {
      this.again = true
      return this.running
    }
    this.running = this._loop().finally(() => {
      this.running = null
    })
    return this.running
  }

  async _loop() {
    do {
      this.again = false
      if (this.closed) return
      await this._locked(() => this._refresh())
    } while (this.again)
  }

  async _refresh() {
    if (this.closed) return
    const m = this.messenger
    const me = m.identity
    let changed = false // изменилось ли то, что лежит в line/<id>
    let known = false // узнали ли, с чего началась какая-то из баз

    for (const part of this.parts.values()) {
      part.devices = await devices(part.base)
      part.people = await members(part.base)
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
      for (const person of part.people) {
        if (person.key === me) continue
        this.peer = person.key
        if (person.devices > 0) this.peerJoined = true
      }
    }

    // Кто отозван и какая база нынешняя
    this.gone = await this._strangers(parts)
    this.lost = lineage.revokedIn(parts, this.gone)
    this.now = lineage.current(parts, this.lost)
    const now = this.now

    // Сообщения — в ленту. Сначала решаем, чьи не считать: база, только что попавшая в ленту, читается сразу
    await this.feed.cut(lineage.cutsOf(parts, this.lost))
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
    m.calls.recheck(this)
    this._notify(parts)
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
      // Участники приходят отдельными записями: ждём, пока их станет столько же, сколько в чате
      const people = attached.map((other) => other.people).find((list) => list.length > 1) || null
      if (part.people.length < (people === null ? 2 : people.length)) continue
      const names = (list) => list.map((person) => person.key).sort().join()
      if (people === null ? !part.people.some((person) => person.key === m.identity) : names(part.people) !== names(people)) {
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

  async _drop(part, why) {
    this.messenger.emit('warning', 'чат ' + this.id + ': ' + why)
    await this._remove(part)
  }

  async _remove(part) {
    this.parts.delete(part.key)
    this.unfit.add(part.key)
    await this.messenger.swarm.leave(part.base.discoveryKey).catch(() => {})
    await part.close()
    this.messenger.free(part.key, this)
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

  // Свои устройства, которым верить нельзя: отозванные и ещё те, что в чате числятся, а личная база их
  // не признаёт. Такое устройство подключил вор: справку ему выписало отозванное или сама украденная фраза
  async _strangers(parts) {
    const m = this.messenger
    const { gone, known } = m.keyring.trusted()
    const out = new Set(gone.keys())
    if (gone.size === 0) return out
    for (const part of parts) {
      const doubt = part.devices.filter((d) => d.identity === m.identity && !known.has(d.device) && !gone.has(d.device))
      const fresh = doubt.filter((d) => !this.chains.has(d.key))
      if (fresh.length > 0) for (const [writer, chain] of await readChains(part.base, fresh)) this.chains.set(writer, chain)
      for (const d of doubt) {
        const chain = this.chains.get(d.key)
        if (chain !== undefined && !account.trusts(chain, gone, known)) out.add(d.device)
      }
    }
    out.delete(m.deviceKey)
    return out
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

  // ------------------------------------------------------------------ состояние

  // Было ли устройство принято хотя бы в одну из баз чата
  get accepted() {
    return this.attached.some((part) => part.base.writable)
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

  // База, из которой пришло сообщение ленты. У сообщений первой базы ключ в записи не стоит
  partOf(key) {
    return key ? this.parts.get(key) : this.parts.get(this.record.key)
  }

  get invite() {
    return encodeInvite({ key: this.base.key, encryptionKey: unhex(this.now.encryptionKey) })
  }

  get address() {
    return this.peer === null ? null : encodeAddress(unhex(this.peer))
  }

  async info() {
    const [last] = await this.feed.read({ limit: 1 })
    return {
      id: this.id,
      peer: this.address,
      // Имена собеседника: как он называет себя сам и как его подписал владелец устройства.
      // Пустая строка — такого имени нет. Подпись главнее: её выбрал сам человек
      peerName: this.peerName,
      contactName: this.messenger._contactName(this.peer),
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
      // Сколько чужих сообщений человек на этом устройстве ещё не видел (не больше UNREAD_LIMIT).
      // У чата, пришедшего с другого своего устройства, прежняя переписка не считается
      unread: await this.feed.unread(this.messenger.identity, { history: this.record.adopted !== true }),
      last: last
        ? {
            text: last.text,
            image: last.image !== undefined, // в сообщении картинка; текст тогда — подпись, он может быть пустым
            ts: last.ts,
            at: last.at,
            history: last.history === true,
            mine: last.identity === this.messenger.identity
          }
        : null
    }
  }

  // ------------------------------------------------------------------ смена ключа

  // Почему это устройство сейчас не может сменить ключ; null — может
  _cannot() {
    if (this.messenger.revoked !== null || this.revoked !== null) return 'Это устройство отозвано: сменить ключ с него нельзя'
    if (!this.accepted || this.peer === null) return 'Вы ещё не вошли в этот чат. Вход завершится, когда создатель чата появится в сети'
    if (this.moving) return 'Ключ чата уже сменился, а новая переписка ещё не получена. Повторите, когда собеседник появится в сети'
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

  // Отдаёт ключи устройствам собеседника, которые сейчас на связи, и разбирает то, что предложили они.
  // Вызывается после каждого прохода: кто принят и кто отозван, могло измениться
  review() {
    const m = this.messenger
    if (m.revoked !== null || this.revoked !== null || this.peer === null) return
    const parts = this.attached
    for (const link of m.handover.met()) {
      const part = this.parts.get(link.key)
      if (part === undefined || part.waiting || link.identity !== this.peer) continue
      if (this.lost.has(link.device) || lineage.barred(link.chain, parts, this.lost)) continue
      for (const offer of link.offer || []) if (!this.has(offer.key)) this.consider(offer).catch(() => {})
      const bases = parts
        .filter((p) => lineage.entitled(p, parts, link, this.lost))
        .map(({ key, encryptionKey }) => ({ key, encryptionKey }))
      if (bases.length > 0) link.say({ type: 'keys', bases })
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
        throw new Error('Ключ чата сменился, а новая переписка ещё не получена. Отправить можно будет, когда собеседник или другое ваше устройство появится в сети')
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  // attach — (журналы картинок базы) => ссылка на картинку: картинка лежит рядом со своим сообщением
  async send(text, ts, attach = null) {
    const part = await this.target()
    const image = attach === null ? null : await attach(part.pictures)
    await part.base.append(ops.msg(text, ts, image))
    // К возврату сообщение уже стоит в ленте: окну не нужно гадать, когда её перечитывать
    this.feed.release(part.base)
    await this.feed.update()
  }

  // ------------------------------------------------------------------ картинки

  // Проходит по сообщениям, картинки которых ещё не скачаны. Что уже лежит на диске, отмечает сразу;
  // остальное ставит на загрузку и отмечает, когда она кончится. Вызовы идут по очереди
  syncPictures() {
    if (this.picturesRun !== null) {
      this.picturesAgain = true
      return this.picturesRun
    }
    this.picturesRun = this._picturesLoop().finally(() => {
      this.picturesRun = null
    })
    return this.picturesRun
  }

  async _picturesLoop() {
    do {
      this.picturesAgain = false
      if (this.closed) return
      let settled = 0
      for (const { pos, image, base } of await this.feed.wanted()) {
        if (this.closed) return
        const part = this.partOf(base)
        if (part === undefined || this.fetching.has(pos)) continue
        const local = await part.pictures.load(image)
        if (local.state !== 'missing') {
          await this.feed.settle(pos, local.state)
          settled++
          continue
        }
        // Загрузка идёт в фоне и может ждать долго: пока в сети нет никого, у кого картинка есть
        this.fetching.add(pos)
        part.pictures
          .fetch(image)
          .then(async (result) => {
            this.fetching.delete(pos)
            // null — чат закрыли; missing — загрузку прервали, следующий проход начнёт её заново
            if (result === null || result.state === 'missing' || this.closed) return
            await this.feed.settle(pos, result.state)
            this._pictureChanged()
          })
          .catch(() => this.fetching.delete(pos))
      }
      if (settled > 0) this._pictureChanged()
    } while (this.picturesAgain)
  }

  // Картинка скачалась (или оказалась негодной): окну пора перечитать ленту
  _pictureChanged() {
    this.messenger.emit('feed', { id: this.id, added: 0, removed: 0, fixed: 0, pictures: 1 })
  }

  async close() {
    this.closed = true
    clearTimeout(this.timer)
    clearTimeout(this.feedTimer)
    if (this.running !== null) await this.running.catch(() => {})
    await this.queue
    if (this.picturesRun !== null) await this.picturesRun.catch(() => {})
    if (this.feed !== null) await this.feed.close().catch(() => {})
    for (const part of this.parts.values()) await part.close()
  }
}

module.exports = { Chat, Part }
