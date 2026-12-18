// Группа на этом устройстве: кто в ней, кто её ведёт, вход, состав и смена ключа. Базы, лента и картинки —
// общее с чатом на двоих, оно в core/thread.js. Что записано в базе, описывает core/groupbase.js, какая база
// нынешняя и пора ли её менять, решает core/groupline.js. Приглашения и свои устройства — в core/groups.js.
//
// Как меняется состав.
//   - Добавить человека может только админ, записью в нынешней базе. Ключи всех баз новичок получает от устройства
//     админа, когда согласится вступить: прежнюю переписку он видит всю.
//   - Ушёл, исключён, отозвал устройство — запись в нынешней базе, и ключ пора менять (dutyOf). Новую базу
//     заводит устройство админа: сразу, если исключал он сам, иначе как только узнает.
//   - Передал группу — новую базу заводит устройство того, кому передали.
//
// Участники находят друг друга по первой базе группы: она есть у всех. По каналу kot/chats (core/handover.js)
// они передают друг другу ключи баз и говорят, какие сообщения дошли: этим в группе и отличается ✓✓.
const crypto = require('hypercore-crypto')

const { openGroup, readStart, readGroup, blankGroup, countMessages, join, ops, MAX_PEOPLE } = require('./groupbase')
const { logLength, deviceState, nameNewer, hex, unhex } = require('./base')
const { encodeAddress } = require('./codec')
const { Thread, Part } = require('./thread')
const rules = require('./groupline')

// Запись входа повторяется не чаще, чем раз в столько миллисекунд
const JOIN_RETRY = 3000
// Сколько отправка ждёт, пока придёт новая база. Обычно это секунда-другая
const WRITE_WAIT = 8000
// Столько баз, предложенных одним человеком, могут ждать проверки сразу
const MAX_WAITING = 4

class GroupChat extends Thread {
  // record  { id, key, encryptionKey, createdAt }: key — первая база группы, он же её имя; null — создать
  constructor(messenger, record, opts) {
    super(messenger, record, opts)
    this.group = true
    this.word = 'группа'
    this.peer = null // собеседника в группе нет: по этому полю чаты на двоих отличают от неё
    this.lost = new Map() // отозванные устройства участников (lostIn в core/groupline.js)
    this.names = new Map() // личность -> { name, ts }: как человек называет себя
    this.title = ''
    this.heir = null // кому передали группу, а новой базы ещё нет
    this.duty = null // что это устройство должно сделать как ведущее группу
    this.outdated = false // группу перевели на базу, которой эта сборка не знает
    this.told = new Set() // какие свои отзывы уже дописаны, и в какую базу
    this.by = new Map() // ключ ожидающей базы -> кто её предложил
  }

  open(title = null) {
    return super.open((base) => [ops.create(base, this.messenger.device, { title, at: Date.now() })])
  }

  _connect(store, opts) {
    return openGroup(store, opts)
  }

  // База попадает в список раньше, чем её прочтёт _refresh: до этого состав у неё пустой, а не undefined
  _openPart(part) {
    if (part.profiles === undefined) Object.assign(part, blankGroup())
    return super._openPart(part)
  }

  _start(base, opts) {
    return readStart(base, opts)
  }

  get feedOptions() {
    return { receipts: this.messenger.identity }
  }

  // В ленте новое: пора сказать авторам, что дошло
  _fedMore() {
    this.review()
  }

  // Имя группы: ключ её первой базы
  get gid() {
    return this.record.key
  }

  get meeting() {
    return this.gid === null ? [] : [this.gid]
  }

  // Что человек решил о группе (core/groups.js)
  get choice() {
    const record = this.messenger.groups.get(this.gid)
    return record === null ? 'in' : record.state
  }

  // ------------------------------------------------------------------ проход по базам

  async _refresh() {
    if (this.closed) return
    const m = this.messenger
    const me = m.identity
    let changed = false
    for (const part of this.parts.values()) {
      if (part.dirty) {
        part.dirty = false
        try {
          Object.assign(part, await readGroup(part.base))
        } catch (err) {
          part.dirty = true
          throw err
        }
      }
      if (part.origin !== null || part.broken) continue
      part.origin = await this._origin(part)
      if (part.origin !== null) changed = true
    }
    if (await this._settle()) changed = true

    const parts = this.attached
    const own = await this._ownLost(parts)
    this.lost = rules.lostIn(parts, me, own)
    this.now = rules.current(parts, this.lost)
    const now = this.now

    // Сначала решаем, чьи сообщения не считать: база, только что попавшая в ленту, читается сразу
    await this.feed.cut(rules.cutsOf(parts, this.lost))
    for (const part of parts) if (part.origin !== null || part.broken || part.key === this.gid) await this._feed(part)

    this.member = now.people.some((person) => person.key === me)
    this.heir = rules.heirOf(now, parts)
    this.revoked = null
    const mine = this._mine(now)
    if (this.lost.get(me).has(m.deviceKey) || parts.some((part) => part.gone.some((d) => d.identity === me && d.device === m.deviceKey))) this.revoked = 'done'
    const active = this.revoked === null && m.revoked === null
    const inside = active && this.member && (this.choice === 'in' || this.choice === 'yes')

    // Устройство входит само, как только видит свою личность в списке участников
    if (inside && mine === null && !now.base.writable && !this.moving && Date.now() - now.joinAt >= JOIN_RETRY) {
      now.joinAt = Date.now()
      await join(now.base, m.device)
    }
    if (this.since === null && now.base.writable) {
      this.since = Date.now()
      changed = true
    }

    this._names(parts)
    if (inside && mine !== null && now.base.writable) {
      await this._sayName()
      await this._sayGone(parts, own)
    }
    this.duty = active ? rules.dutyOf(now, parts, this.lost, me) : null
    this._schedule()

    if (changed) await this._store()
    if (this.member) m.groups.entered(this)
    this.review()
    m.calls.recheck(this) // участника могли исключить, а его устройство — отозвать
    this._notify(parts)
  }

  // Запись этого устройства в базе
  _mine(part) {
    return part.devices.find((d) => d.key === hex(part.base.local.key)) || null
  }

  // Базы, о которых сказали. В группу попадает та, что завёл имевший на это право (authorized). Может статься, что
  // запись, по которой это видно, ещё не дошла: тогда база ждёт
  async _settle() {
    let changed = false
    this.outdated = false
    for (let again = true; again; ) {
      again = false
      for (const part of [...this.parts.values()]) {
        if (!part.waiting) continue
        const foreign = part.origin !== null && part.origin.group !== this.gid
        if (part.broken || foreign) {
          await this._drop(part, foreign ? 'предложенная база — от другой группы' : 'начало предложенной базы не читается')
          changed = true
          continue
        }
        if (part.origin === null) continue
        if (!rules.authorized(part, this.attached, this.gid)) continue
        if (part.origin.newer) this.outdated = true
        if (part.admin === null) continue // о создателе базы знаем, а её вид ещё не пришёл
        part.waiting = false
        part.live = this.since !== null && part.origin.at !== null && this.since < part.origin.at
        this.attachedAt = ++this.clock
        this.by.delete(part.key)
        changed = again = true
      }
    }
    return changed
  }

  // Свои устройства, которым верить нельзя: Map «устройство -> keep». Отозванные до того, как человек вступил
  // в группу, её ключей не знают (clear в core/groups.js), и группе до них дела нет
  async _ownLost(parts) {
    const { gone } = this.messenger.keyring.trusted()
    const record = this.messenger.groups.get(this.gid)
    const clear = new Set(record === null || record.clear === null ? [] : record.clear)
    const listed = (device) => parts.some((part) => part.devices.some((d) => d.device === device))
    const out = new Map()
    for (const device of await this._strangers(parts)) {
      if (!clear.has(device) || listed(device)) out.set(device, gone.get(device) || [])
    }
    return out
  }

  _names(parts) {
    this.names = new Map()
    let title = null
    for (const part of parts) {
      for (const { key, name, ts } of part.profiles) {
        const old = this.names.get(key)
        if (old === undefined || nameNewer({ name, ts }, old)) this.names.set(key, { name, ts })
      }
      if (part.title !== null && (title === null || nameNewer(part.title, title))) title = part.title
    }
    this.titled = title
    this.title = title === null ? '' : title.name
  }

  // Своё имя человек задаёт в личной базе, а сюда его дописывает любое его устройство, если здесь оно старее
  async _sayName() {
    const m = this.messenger
    const named = m.snapshot === null ? null : m.snapshot.profile
    if (named === null) return
    const here = this.names.get(m.identity)
    const behind = here === undefined ? named.name !== '' : nameNewer(named, here)
    const mark = named.ts + ':' + named.name
    if (!behind || this.now.published === mark) return
    this.now.published = mark
    await this.now.base.append(ops.profile(named.name, named.ts))
  }

  // Отзыв своего устройства: по этой записи участники перестают ему верить, а админ меняет ключ
  async _sayGone(parts, own) {
    const me = this.messenger.identity
    for (const [device, keep] of own) {
      if (parts.some((part) => part.gone.some((d) => d.identity === me && d.device === device))) continue
      if (this.told.has(this.now.key + device)) continue
      this.told.add(this.now.key + device)
      await this.now.base.append(ops.gone(device, keep))
    }
  }

  // Сообщает окну, если изменилось то, что оно показывает
  _notify(parts) {
    const m = this.messenger
    const people = parts.map((part) => part.people.map((person) => person.key + (person.devices > 0 ? '+' : '-')).join())
    const shown = JSON.stringify([this.state, this.moving, this.outdated, this.now.key, this.now.admin, this.heir, this.title, people, [...this.names]])
    if (shown !== this.shown) {
      this.shown = shown
      m.emit('chats')
    }
    const own = JSON.stringify([this.now.key, parts.map((part) => part.devices.filter((d) => d.identity === m.identity)), this.duty !== null])
    if (own !== this.own) {
      this.own = own
      m.emit('devices')
      m.reconcile().catch(() => {})
    }
  }

  // ------------------------------------------------------------------ состояние

  // Ключ сменился, а новая база ещё не получена: имел ли её создатель право её завести, уже видно. О базе,
  // про которую этого не видно, помним недолго: её мог выдумать любой участник, и ждать её вечно нельзя
  get moving() {
    const past = (part) => this.attached.some((other) => other.origin !== null && other.origin.after.includes(part.key))
    return [...this.parts.values()].some((part) => {
      if (!part.waiting || past(part)) return false
      if (part.origin !== null && rules.authorized(part, this.attached, this.gid)) return true
      return part.origin === null && Date.now() - part.heardAt < WRITE_WAIT
    })
  }

  // ready     можно писать
  // joining   наша личность в списке есть, устройство входит
  // waiting   данных группы ещё нет
  // left      человек вышел; removed — его исключили. Прежняя переписка остаётся
  // revoked   это устройство здесь отозвано
  get state() {
    if (this.revoked !== null) return 'revoked'
    if (this.choice === 'left') return 'left'
    if (this.member) return this.since !== null ? 'ready' : 'joining'
    const out = this.attached.flatMap((part) => part.outs).find((one) => one.identity === this.messenger.identity)
    if (this.now === null || this.now.admin === null || (out === undefined && this.since === null)) return 'waiting'
    return out !== undefined && out.reason === 'left' ? 'left' : 'removed'
  }

  // Почему отсюда сейчас нельзя писать; null — можно
  get refusal() {
    const state = this.state
    if (state === 'left') return 'Вы вышли из этой группы'
    if (state === 'removed') return 'Вас исключили из этой группы'
    if (this.outdated) return 'Группу ведут в более новой версии Kot. Обновите приложение'
    return state === 'ready' ? null : 'Вы ещё не вошли в эту группу. Вход завершится, когда кто-нибудь из неё появится в сети'
  }

  // Ведём ли группу мы
  get leading() {
    return this.member && this.now.admin === this.messenger.identity && this.heir === null
  }

  // Состояние своего устройства в группе, для экрана «Мои устройства»: те же, что у чата.
  //   revoking  отозвано, но ключ ещё не сменён: это дело админа
  stateOf(device) {
    const me = this.messenger.identity
    const known = this.attached.some((part) => part.devices.some((d) => d.device === device && d.identity === me))
    const state = this.state
    if (this.lost.get(me)?.has(device)) {
      const safe = this.now.origin !== null && this.now.origin.gone.some((d) => d.identity === me && d.device === device)
      return safe || state === 'left' || state === 'removed' ? 'revoked' : 'revoking'
    }
    const here = deviceState(this.now.devices, device)
    return here === 'absent' && known && this.member ? 'waiting' : here === 'revoked' || here === 'revoking' ? 'absent' : here
  }

  // Дошло ли сообщение хотя бы до одного чужого устройства. Закреплённое видело устройство того, кто завёл базу
  fixed(entry) {
    const part = this.partOf(entry.base)
    return entry.got === true || (entry.fixed && part !== undefined && part.admin !== null && part.admin !== this.messenger.identity)
  }

  // Человек группы для окна
  person(identity) {
    const here = this.now.people.find((person) => person.key === identity)
    const named = this.names.get(identity)
    return {
      address: encodeAddress(unhex(identity)),
      me: identity === this.messenger.identity,
      // Как человек называет себя и как его подписал владелец устройства
      name: named === undefined ? '' : named.name,
      contactName: this.messenger._contactName(identity),
      member: here !== undefined,
      admin: here !== undefined && here.role === 'admin',
      // Вошло ли в группу хотя бы одно его устройство, в любую из её баз
      joined: this.attached.some((part) => part.people.some((person) => person.key === identity && person.devices > 0)),
      // Аватарка, на связи ли, в каком состоянии, строка о себе (core/profiles.js). Состояние зовётся presence:
      // state у приглашённых уже занято ответом на приглашение
      ...this._brief(identity)
    }
  }

  _brief(identity) {
    const { avatar, online, state, about, seen, seenBucket } = this.messenger.profiles.about(identity)
    return { avatar, online, presence: state, about, seen, seenBucket }
  }

  async info() {
    const record = this.messenger.groups.get(this.gid)
    // В «Сохранённых» событий группы не показывают, в списке чатов — тоже
    const saved = record !== null && this.messenger.saved.is(record)
    const recent = await this.feed.read({ limit: saved ? 20 : 1, me: this.messenger.identity })
    const last = recent.filter((entry) => !saved || entry.event === undefined).pop()
    const everyone = new Set(this.attached.flatMap((part) => [...part.people, ...part.profiles].map(({ key }) => key)))
    for (const part of this.attached) for (const out of part.outs) everyone.add(out.identity)
    const address = (identity) => (identity === null ? null : encodeAddress(unhex(identity)))
    return {
      ...this.messenger.groups.blank(record),
      state: record !== null && record.state === 'asked' ? 'invited' : record !== null && record.state === 'yes' && !this.member ? 'waiting' : this.state,
      changedAt: this.now.key === this.gid || this.now.origin === null ? null : this.now.origin.at,
      moving: this.moving,
      size: this.feed.size,
      // Написанное до вступления непрочитанным не считается
      unread: await this.feed.unread(this.messenger.identity, { history: false }),
      last: last
        ? {
            text: last.text,
            image: last.image !== undefined,
            // Файл (его имя) или голосовое (с 0.17.0); текст тогда — подпись, он может быть пустым
            file: last.file === undefined ? null : last.file.name,
            voice: last.voice !== undefined,
            ts: last.ts,
            at: last.at,
            history: last.history === true,
            mine: last.identity === this.messenger.identity,
            author: address(last.identity),
            event: this.event(last)
          }
        : null,
      group: {
        ...this.messenger.groups.summary(record),
        title: record !== null && record.state === 'asked' ? record.title : this.title,
        outdated: this.outdated,
        leading: this.leading,
        heir: address(this.heir),
        successor: this.leading ? address(this._online()[0] || null) : null,
        // Все, кого группа знает, и те, кто уже ушёл: их сообщения в ленте остались
        people: [...everyone].map((identity) => this.person(identity))
      }
    }
  }

  // Событие группы для окна: вместо личностей — адреса
  event(entry) {
    if (entry.event === undefined) return null
    const { kind, who, title } = entry.event
    return { kind, who: who === undefined ? null : encodeAddress(unhex(who)), title: title === undefined ? null : title }
  }

  // ------------------------------------------------------------------ смена ключа

  // Почему это устройство сейчас не может сменить ключ; null — может
  _cannot() {
    if (this.messenger.revoked !== null || this.revoked !== null) return 'Это устройство отозвано: вести группу с него нельзя'
    if (this.moving) return 'Ключ группы уже сменился, а новая переписка ещё не получена. Повторите, когда в сети появится кто-нибудь из группы'
    if (!this.now.base.writable) return 'Это устройство ещё не вошло в группу'
    return null
  }

  // Заводит новую базу, если нынешняя больше не годится (dutyOf), и добавляет в нынешнюю тех, кого в ней недостаёт
  async rekey() {
    await this._locked(async () => {
      await this._refresh()
      if (this.closed || this.duty === null) return
      const refusal = this._cannot()
      if (refusal !== null) throw new Error(refusal)
      if (this.duty.rekey) return this._rekey()
      await this.now.base.append(this.duty.add.map((identity) => ops.addMember(identity, this.messenger.now(), true)))
    })
    await this.refresh()
  }

  async _rekey() {
    const m = this.messenger
    const me = m.identity
    const parts = this.attached
    const { now } = this
    const { outs, add } = this.duty

    // Сколько записей этих журналов считать: столько, сколько видим сейчас
    const logsOf = async (match) => {
      const logs = {}
      for (const part of parts) {
        for (const d of part.devices.filter(match)) {
          const seen = await logLength(part.base, d.key)
          logs[d.key] = this.feed.cuts.has(d.key) ? Math.min(seen, this.feed.cuts.get(d.key)) : seen
        }
      }
      return logs
    }
    const left = now.origin.outs.slice()
    for (const { id, identity } of outs) left.push({ id, identity, logs: await logsOf((d) => d.identity === identity) })
    const gone = []
    for (const [identity, list] of this.lost) {
      for (const [device, keep] of list) gone.push({ identity, device, keep, logs: await logsOf((d) => d.device === device && d.identity === identity) })
    }
    const away = new Set(outs.filter((out) => out.here || now.people.some((person) => person.key === out.identity)).map((out) => out.identity))
    const people = [...now.people.map((person) => person.key), ...add].filter((key) => key !== me && !away.has(key))
    const from = []
    for (const part of rules.latest(parts)) from.push({ key: part.key, count: await countMessages(part.base) })

    const part = new Part({ key: null, encryptionKey: hex(crypto.randomBytes(32)), ns: this._ns(), live: true, own: true })
    await this._openPart(part)
    try {
      const start = { group: this.gid, title: this.titled, people, after: parts.map((p) => p.key), from, gone, outs: left, at: Date.now() }
      await part.base.append(ops.next(part.base, m.device, start))
      part.origin = await readStart(part.base)
      Object.assign(part, await readGroup(part.base))
      if (part.admin !== me) throw new Error('новая база группы не создана')
    } catch (err) {
      this.parts.delete(part.key)
      await part.close()
      m.free(part.key, this)
      throw err
    }
    this.attachedAt = ++this.clock
    await this._store()
    m.groups.changed(this)
  }

  // Ключ меняет то устройство, которое завело нынешнюю базу, остальные свои ждут своей очереди: если все сменят
  // его разом, баз будет столько же, сколько устройств. Кто не в сети, того очередь и обходит
  _schedule() {
    const m = this.messenger
    if (this.duty === null || m.keyring.moving || this._cannot() !== null) {
      clearTimeout(this.timer)
      this.timer = null
      return
    }
    if (this.timer !== null) return
    const creator = this.now.origin.device
    const lost = this.lost.get(m.identity)
    const list = [...new Set(this.now.devices.filter((d) => d.identity === m.identity && !d.revoked && !lost.has(d.device)).map((d) => d.device))]
    list.sort((a, b) => Number(b === creator) - Number(a === creator) || (a < b ? -1 : 1))
    this.timer = setTimeout(() => {
      m.rekeyInTurn(this).finally(() => {
        this.timer = null
      })
    }, Math.max(0, list.indexOf(m.deviceKey)) * m.rekeyWait)
  }

  // О базе сказали: участник (by — его личность) или другое своё устройство (own)
  async consider({ key, encryptionKey }, { own = false, by = null } = {}) {
    const added = await this._locked(async () => {
      if (this.closed || this.has(key)) return false
      if (!own && [...this.by.values()].filter((one) => one === by).length >= MAX_WAITING) return false
      if (!this.messenger.claim(key, this)) return false
      const part = new Part({ key, encryptionKey, ns: this._ns(), waiting: true, own, mark: ++this.clock })
      part.heardAt = Date.now()
      if (!own) this.by.set(key, by)
      await this._openPart(part)
      await this._store()
      return true
    })
    if (added) await this.refresh()
  }

  // ------------------------------------------------------------------ участники на связи

  // Верить ли устройству на другом конце: его владелец в группе, само оно в неё вошло и не отозвано
  _trusts(link) {
    if (!this.now.people.some((person) => person.key === link.identity)) return false
    if (rules.distrusted(this.lost, link.identity, link.chain)) return false
    return this.attached.some((part) => part.devices.some((d) => d.device === link.device && d.identity === link.identity))
  }

  // Ключи всех баз группы: для новичка, для участника и для своего устройства
  get keys() {
    return this.attached.map(({ key, encryptionKey }) => ({ key, encryptionKey }))
  }

  // Говорит с участниками, которые сейчас на связи: отдаёт им ключи, берёт те, которых нет здесь, и сообщает,
  // до какой записи каждого их журнала дошла наша лента. Вызывается после каждого прохода
  review() {
    const m = this.messenger
    const state = this.state
    if (m.revoked !== null || (state !== 'ready' && state !== 'joining')) return
    for (const link of m.handover.met()) {
      if (link.key !== this.gid || !this._trusts(link)) continue
      for (const offer of link.offer || []) if (!this.has(offer.key)) this.consider(offer, { by: link.identity }).catch(() => {})
      link.say({ type: 'keys', bases: this.keys })
      const logs = {}
      for (const part of this.attached) {
        for (const d of part.devices) {
          if (d.identity === link.identity && this.feed.heard.has(d.key)) logs[d.key] = this.feed.heard.get(d.key)
        }
      }
      link.say({ type: 'got', logs }, 'got')
      if (link.got === null) continue
      this.feed
        .got(link.got)
        .then((count) => {
          if (count > 0) m.emit('feed', { id: this.id, added: 0, removed: 0, fixed: count })
        })
        .catch(() => {})
    }
    // Мы ведём группу и ждём, кому её передать, чтобы выйти: первый участник на связи её и примет
    const online = this._online()
    if (online.length > 0) m.groups.depart(this, online[0])
  }

  // Участники на связи с этим устройством, кроме нас самих и ушедших, — по порядку списка участников
  _online() {
    const m = this.messenger
    const here = new Set(m.handover.met().filter((link) => link.key === this.gid && link.identity !== m.identity && this._trusts(link)).map((link) => link.identity))
    const gone = new Set(this.now.outs.map((out) => out.identity))
    return this.now.people.map((person) => person.key).filter((key) => here.has(key) && !gone.has(key))
  }

  // ------------------------------------------------------------------ действия человека

  // База, в которую можно писать прямо сейчас. Если ключ пора менять и менять его нам, сначала меняем: первое же
  // сообщение после исключения уходит под новым
  async target() {
    const until = Date.now() + WRITE_WAIT
    let renewed = false
    for (;;) {
      await this.refresh()
      if (this.messenger.closed) throw new Error('Kot закрывается')
      this.messenger.refuse(this)
      if (this.duty !== null && this.duty.rekey && !renewed && this._cannot() === null) {
        renewed = true
        await this.rekey()
        continue
      }
      if (!this.moving && this.now.base.writable) return this.now
      if (Date.now() >= until) {
        throw new Error('Ключ группы сменился, а новая переписка ещё не получена. Отправить можно будет, когда в сети появится кто-нибудь из группы')
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  // Запись того, кто ведёт группу. check — что проверить перед ней
  async _lead(make, check = () => {}) {
    await this.target()
    if (!this.leading) throw new Error(this.heir !== null ? 'Вы передали эту группу: её ведёт уже другой' : 'Это может только тот, кто ведёт группу')
    check()
    await this.now.base.append(make(this.messenger.now()))
    await this.refresh()
    await this.feed.update()
  }

  isMember(identity) {
    return this.now.people.some((person) => person.key === identity)
  }

  _needMember(identity) {
    if (identity === this.messenger.identity) throw new Error('Это вы сами')
    if (!this.isMember(identity)) throw new Error('Такого участника в группе нет')
  }

  async add(identity) {
    if (this.isMember(identity)) return
    await this._lead((ts) => ops.addMember(identity, ts))
    if (!this.isMember(identity)) throw new Error('В группе уже ' + MAX_PEOPLE + ' человек: больше нельзя')
  }

  async remove(identity) {
    await this._lead((ts) => ops.remove(identity, ts), () => this._needMember(identity))
    await this.rekey()
  }

  async hand(identity) {
    await this._lead((ts) => ops.heir(identity, ts), () => this._needMember(identity))
  }

  async rename(title) {
    if (title === this.title) return
    // Позже прежнего названия, даже если часы этого устройства отстают
    await this._lead((ts) => ops.title(title, Math.max(ts, this.titled.ts + 1)))
  }

  async leave() {
    await this.target()
    if (this.leading) throw new Error('Вы ведёте эту группу. Сначала передайте её другому участнику')
    await this.now.base.append(ops.leave(this.messenger.now()))
    await this.feed.update()
  }
}

module.exports = { GroupChat, MAX_PEOPLE }
