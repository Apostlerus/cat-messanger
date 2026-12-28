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
// Помощники (с 0.22.0). Всё это, кроме передачи, может и помощник: кого он может исключить и чего не может,
// записано в core/groupbase.js. Если ведущего на связи нет, следующую базу заводит помощник. Первое назначение
// переводит группу на базу вида 2: сборки до 0.22.0 писать в неё не смогут, пока не обновятся.
// Если ведущего не видно leadAfter (30 дней), помощник может стать ведущим сам (takeover).
//
// Участники находят друг друга по первой базе группы: она есть у всех. По каналу kot/chats (core/handover.js)
// они передают друг другу ключи баз и говорят, какие сообщения дошли: этим в группе и отличается ✓✓.
const crypto = require('hypercore-crypto')

const { openGroup, readStart, readGroup, blankGroup, adderOf, namerOf, countMessages, join, ops, VERSION, PLAIN, MAX_PEOPLE } = require('./groupbase')
const { logLength, deviceState, nameNewer, hex, unhex } = require('./base')
const { encodeAddress } = require('./codec')
const { tagsOf, find } = require('./mentions')
const { Thread, Part } = require('./thread')
const rules = require('./groupline')
const { isAside } = require('./cards')
const { t } = require('./lang')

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
    this.helpers = new Map() // помощники: личность -> номер назначения
    this.duty = null // что это устройство должно сделать как ведущее группу или как помощник
    this.noticed = '' // какую табличку для прежних сборок это устройство уже держит (или ждёт)
    this.notice = null // её журнал
    this.vacant = false // ведущего давно не видно, и мы, помощник, можем вести группу сами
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
    // Начало базы, каким его запомнили сборки до 0.22.0. База новее их — табличка: что в ней, читаем заново
    if (part.origin !== null && part.origin.version === undefined) {
      part.origin = part.origin.newer ? null : { ...part.origin, version: PLAIN, lead: part.origin.identity, term: 0, helpers: [], notice: null }
    }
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
          const was = part.people
          Object.assign(part, await readGroup(part.base))
          // Кто кого добавил, ищется по всей истории базы (adderOf): спрашиваем снова, только если состав изменился.
          // Иначе каждое сообщение в прежней базе стоило бы такого поиска на каждого, о ком спрашивали
          if (part.adders === undefined || JSON.stringify(was) !== JSON.stringify(part.people)) part.adders = new Map()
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
    this.now = rules.current(parts, this.lost, me)
    this.judged = parts
    const now = this.now

    // Сначала решаем, чьи сообщения не считать: база, только что попавшая в ленту, читается сразу
    await this.feed.cut(rules.cutsOf(parts, this.lost, me))
    for (const part of parts) if (part.origin !== null || part.broken || part.key === this.gid) await this._feed(part)

    const before = this.member
    this.member = now.people.some((person) => person.key === me)
    this.heir = rules.heirOf(now, parts)
    this.helpers = new Map(rules.helpersOf(now, parts, me).map(({ identity, id }) => [identity, id]))
    this.revoked = null
    const mine = this._mine(now)
    if (this.lost.get(me).has(m.deviceKey)) this.revoked = 'done'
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

    await this._names(parts)
    if (inside && mine !== null && now.base.writable) {
      await this._sayName()
      await this._sayGone(parts, own)
    }
    for (const { base: part, identity } of active ? rules.strays(now, parts, me) : []) {
      if (!part.adders.has(identity)) part.adders.set(identity, await adderOf(part.base, identity))
    }
    this.duty = active ? rules.dutyOf(now, parts, this.lost, me) : null
    this._schedule()

    if (changed) await this._store()
    this._readNotice(parts)
    if (this.member) m.groups.entered(this)
    if (inside && mine !== null && now.admin !== null && !this.moving) m.groups.settled(this)
    if (before && !this.member) m.groups.review() // нас исключили и, может быть, уже снова позвали
    await this.look()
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
        // Табличку о новом виде базы нам дали, пока этот вид был нам не знаком. Теперь знаком, и дадут саму базу
        if (part.origin !== null && part.origin.notice === true && !part.origin.newer) {
          await this._remove(part)
          changed = true
          continue
        }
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

  // Имя человек задаёт себе сам, поэтому верно самое позднее, в какой бы базе оно ни лежало. Название группы — то, что
  // в нынешней базе, или более позднее из другой, если дал его тот, чьи решения в силе
  async _names(parts) {
    const me = this.messenger.identity
    const names = new Map()
    for (const part of parts) {
      for (const { key, name, ts } of part.profiles) {
        const old = names.get(key)
        if (old === undefined || nameNewer({ name, ts }, old)) names.set(key, { name, ts })
      }
    }
    this.names = names
    let { title } = this.now
    const bosses = rules.bossesOf(this.now, parts, me)
    for (const part of rules.valid(parts, me)) {
      if (part === this.now || part.title === null || (title !== null && !nameNewer(part.title, title))) continue
      const { name, ts } = part.title
      if (part.named === undefined || part.named.name !== name || part.named.ts !== ts) part.named = { name, ts, by: await namerOf(part.base, name) }
      if (title === null || rules.decides(part, part.named.by, bosses)) title = part.title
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
    const shown = JSON.stringify([this.state, this.moving, this.outdated, this.now.key, this.now.admin, this.heir, [...this.helpers.keys()], this.vacant, this.title, people, [...this.names]])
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
    const me = this.messenger.identity
    const past = (part) => this.attached.some((other) => other.origin !== null && other.origin.after.includes(part.key))
    return [...this.parts.values()].some((part) => {
      if (!part.waiting || past(part)) return false
      // Базу, которую завели по праву, уже перешедшему к другому, ждать незачем: нынешней ей не стать
      if (part.origin !== null && rules.authorized(part, this.attached, this.gid)) return rules.valid([...this.attached, part], me).includes(part)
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
    const out = this._lastOut()
    if (this.now === null || this.now.admin === null || (out === undefined && this.since === null)) return 'waiting'
    return out !== undefined && out.reason === 'left' ? 'left' : 'removed'
  }

  // Наш последний уход. Их бывает несколько: вышел, позвали снова, исключили. Прежние уходы уже учла одна из
  // следующих баз
  _lastOut() {
    const mine = (parts) => parts.flatMap((part) => part.outs).filter((one) => one.identity === this.messenger.identity)
    const past = new Set(this.attached.flatMap((part) => (part.origin === null ? [] : part.origin.outs.map((one) => one.id))))
    const all = mine(this.attached)
    return mine(this.now === null ? [] : [this.now])[0] || all.find((one) => !past.has(one.id)) || all[all.length - 1]
  }

  // Наша запись о выходе, которой у других может ещё не быть: база, где она лежит, журнал и номер записи в нём и кто
  // ещё был в группе. null — сообщать нечего: нас исключили, кроме нас в группе никого или следующая база наш уход
  // уже учла. Нужна, чтобы удалить группу (core/erased.js)
  parting() {
    const me = this.messenger.identity
    const past = new Set(this.attached.flatMap((part) => (part.origin === null ? [] : part.origin.outs.map((one) => one.id))))
    for (const { key, encryptionKey, ns, outs, people } of this.attached) {
      const out = outs.find((one) => one.identity === me && one.reason === 'left' && !past.has(one.id))
      const others = people.map((person) => person.key).filter((identity) => identity !== me)
      if (out === undefined || others.length === 0) continue
      const [writer, number] = out.id.split(':')
      return { key, encryptionKey, ns, writer, index: Number(number) - 1, people: others }
    }
    return null
  }

  // Почему отсюда сейчас нельзя писать; null — можно
  get refusal() {
    const state = this.state
    if (state === 'left') return t('Вы вышли из этой группы')
    if (state === 'removed') return t('Вас исключили из этой группы')
    if (this.outdated) return t('Группу ведут в более новой версии Kot. Обновите приложение')
    return state === 'ready' ? null : t('Вы ещё не вошли в эту группу. Вход завершится, когда кто-нибудь из неё появится в сети')
  }

  // Ведём ли группу мы
  get leading() {
    return this.member && this.now.admin === this.messenger.identity && this.heir === null
  }

  // Помогаем ли мы её вести
  get helping() {
    return this.member && this.helpers.has(this.messenger.identity)
  }

  // Можем ли звать и исключать: ведущий или помощник
  get managing() {
    return this.leading || this.helping
  }

  // ------------------------------------------------------------------ ведущего давно не видно

  // Можем ли мы, помощник, вести группу вместо ведущего: не видно его leadAfter (30 дней). Судит об этом только наше
  // устройство, и проверить его остальные не могут. Видно — значит, было на связи любое его устройство или пришло
  // что-то, написанное им в группе. Если не в сети были мы сами, ведущий ни при чём, поэтому Kot должен был
  // за это время поработать хотя бы в три разных дня (awake в core/groups.js)
  async _vacant() {
    const m = this.messenger
    if (!this.helping || this.heir !== null || this.state !== 'ready' || this.moving || this.outdated) return false
    const lead = this.now.admin
    const since = m.now() - m.leadAfter
    if (lead === null || m.profiles.online.has(lead)) return false
    const term = rules.termOf(this.now)
    // С каких пор группу ведёт именно он: раньше ждать его никто не мог
    const bases = this.attached.filter((part) => part.admin === lead && part.origin !== null && rules.termOf(part) === term)
    const seen = Math.max(m.profiles.lastSeen(lead), this.since || 0, Math.min(...bases.map((part) => part.origin.at || 0)))
    if (seen > since || m.groups.awake(seen) < 3) return false
    return !(await this.feed.wrote(lead, since))
  }

  // Пересчитывает это. Возвращает, изменилось ли
  async look() {
    const vacant = await this._vacant()
    if (vacant === this.vacant) return false
    this.vacant = vacant
    return true
  }

  // Кому перейдёт группа, если выйти сейчас: помощнику на связи, потом помощнику, которого видели недавно, потом
  // участнику на связи. null — некому
  get successor() {
    const { identity, profiles, leadAfter } = this.messenger
    const online = this._online()
    const helpers = this.now.people.map((person) => person.key).filter((key) => key !== identity && this.helpers.has(key))
    const recent = (key) => profiles.lastSeen(key) > this.messenger.now() - leadAfter
    return online.find((key) => this.helpers.has(key)) || helpers.find(recent) || online[0] || null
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
    return entry.got === true || (entry.fixed && part !== undefined && part.admin !== null && (part.origin === null ? part.admin : part.origin.identity) !== this.messenger.identity)
  }

  // Как упомянуть каждого, кто сейчас в группе (core/mentions.js): Map личность -> «@Имя». Имя — то, каким человек
  // зовёт себя сам: своя подпись видна только своим устройствам
  tags() {
    const name = (identity) => (this.names.has(identity) ? this.names.get(identity).name : '')
    return tagsOf(this.now.people.map(({ key }) => ({ identity: key, name: name(key), address: encodeAddress(unhex(key)) })))
  }

  // Кого зовёт набранный здесь текст: поле mentions для записи. В «Сохранённых» звать некого
  mentionsIn(text) {
    const record = this.messenger.groups.get(this.gid)
    if (record !== null && this.messenger.saved.is(record)) return []
    const tags = this.tags()
    tags.delete(this.messenger.identity)
    return find(text, tags)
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
      helper: here !== undefined && this.helpers.has(identity),
      // Прочтёт ли его Kot группу с помощниками: false — нет или с ним ещё не встречались (сборки до 0.22.0)
      ready: identity === this.messenger.identity || this.messenger.profiles.basesOf(identity) >= VERSION,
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
    // Чего не видно в ленте «Сохранённых», того нет и в списке чатов
    const saved = record !== null && this.messenger.saved.is(record)
    const [last] = await this.feed.read({ limit: 1, me: this.messenger.identity, skip: saved ? isAside : null })
    const everyone = new Set(this.attached.flatMap((part) => [...part.people, ...part.profiles].map(({ key }) => key)))
    for (const part of this.attached) for (const out of part.outs) everyone.add(out.identity)
    const address = (identity) => (identity === null ? null : encodeAddress(unhex(identity)))
    // Написанное до вступления непрочитанным не считается
    const unread = await this.feed.unread(this.messenger.identity, { history: false })
    const tags = this.tags()
    return {
      ...this.messenger.groups.blank(record),
      state: record !== null && record.state === 'asked' ? 'invited' : record !== null && record.state === 'yes' && !this.member ? 'waiting' : this.state,
      changedAt: this.now.key === this.gid || this.now.origin === null ? null : this.now.origin.at,
      moving: this.moving,
      size: this.feed.size,
      unread: unread.count,
      // Какие из непрочитанных зовут этого человека (@Имя, @all, @here; core/mentions.js): сколько их, места
      // в ленте, от раннего к позднему, и последнее из них
      called: unread.calls.length,
      calls: unread.calls,
      lastUnread: unread.last === null ? null : this._glance(unread.last),
      lastCall: unread.call === null ? null : this._glance(unread.call),
      last: last ? this._glance(last) : null,
      group: {
        ...this.messenger.groups.summary(record),
        title: record !== null && record.state === 'asked' ? record.title : this.title,
        outdated: this.outdated,
        leading: this.leading,
        helping: this.helping,
        vacant: this.vacant,
        heir: address(this.heir),
        successor: this.leading ? address(this.successor) : null,
        // Все, кого группа знает, и те, кто уже ушёл: их сообщения в ленте остались
        // tag — как его упомянуть; null — в группе его уже нет
        people: [...everyone].map((identity) => ({ ...this.person(identity), tag: tags.get(identity) || null }))
      }
    }
  }

  // Сообщение коротко, для списка чатов и уведомлений
  _glance(entry) {
    return {
      text: entry.text,
      image: entry.image !== undefined,
      // Файл (его имя) или голосовое (с 0.17.0); текст тогда — подпись, он может быть пустым
      file: entry.file === undefined ? null : entry.file.name,
      voice: entry.voice !== undefined,
      ts: entry.ts,
      at: entry.at,
      history: entry.history === true,
      mine: entry.identity === this.messenger.identity,
      author: encodeAddress(unhex(entry.identity)),
      event: this.event(entry)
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
    if (this.messenger.revoked !== null || this.revoked !== null) return t('Это устройство отозвано: вести группу с него нельзя')
    if (this.moving) return t('Ключ группы уже сменился, а новая переписка ещё не получена. Повторите, когда в сети появится кто-нибудь из группы')
    if (!this.now.base.writable) return t('Это устройство ещё не вошло в группу')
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
      const { add, dismiss, appoint } = this.duty
      const ts = this.messenger.now()
      await this.now.base.append([
        ...add.map((identity) => ops.addMember(identity, ts, true)),
        ...dismiss.map((identity) => ops.unhelper(identity, ts, true)),
        ...appoint.map(({ identity, id }) => ops.helper(identity, id, ts, true))
      ])
    })
    await this.refresh()
  }

  // Заводит следующую базу. take — вести её будем мы, а не прежний ведущий; upgrade — перейти на базу с помощниками
  async _rekey({ take = false, upgrade = false } = {}) {
    const m = this.messenger
    const me = m.identity
    const parts = this.attached
    const { now } = this
    const { outs, add, lead } = { outs: [], add: [], lead: now.admin, ...this.duty, ...(take ? { lead: me } : {}) }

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
    for (const part of rules.sources(now, parts, lead, me)) from.push({ key: part.key, count: await countMessages(part.base) })
    const former = take ? { identity: now.admin, id: hex(crypto.randomBytes(16)) } : null
    const helped = rules.helpedStart(now, parts, lead, { inside: new Set([me, ...people]), former, upgrade, me })
    if (helped !== null) helped.notice = this._notice() || (await this._makeNotice())
    if (take) Object.assign(helped, { took: true, former: now.admin })

    const part = new Part({ key: null, encryptionKey: hex(crypto.randomBytes(32)), ns: this._ns(), live: true, own: true })
    await this._openPart(part)
    try {
      const start = { group: this.gid, title: this.titled, people, after: parts.map((p) => p.key), from, gone, outs: left, at: Date.now(), helped }
      await part.base.append(ops.next(part.base, m.device, start))
      part.origin = await readStart(part.base)
      Object.assign(part, await readGroup(part.base))
      if (part.admin !== lead) throw new Error(t('новая база группы не создана'))
    } catch (err) {
      this.parts.delete(part.key)
      await part.close()
      m.free(part.key, this)
      throw err
    }
    this.attachedAt = ++this.clock
    await this._store()
    m.groups.changed()
  }

  // Кто должен сменить ключ, по порядку: кто исключил человека, из-за которого его меняют, потом ведущий (или тот,
  // кому группу передали), потом помощники
  _turns() {
    const { lead, outs } = this.duty
    const helpers = [...this.helpers.keys()].sort()
    const devices = this.attached.flatMap((part) => part.devices)
    const authors = outs.map(({ id }) => (devices.find((d) => d.key === id.split(':')[0]) || { identity: null }).identity)
    return [...new Set([...authors.filter((key) => key === lead || helpers.includes(key)), lead, ...helpers])]
  }

  // Сколько из них на связи и раньше нас
  _ahead() {
    const online = this._online()
    const list = this._turns()
    return list.slice(0, Math.max(0, list.indexOf(this.messenger.identity))).filter((key) => online.includes(key)).length
  }

  // Ключ меняет то устройство, которое завело нынешнюю базу, остальные свои ждут своей очереди: если все сменят
  // его разом, баз будет столько же, сколько устройств. Кто не в сети, того очередь и обходит. Помощник ждёт
  // ещё и тех, кто должен сделать это раньше него, и хотя бы одну очередь: ведущий мог как раз появиться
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
    const first = this.duty.lead === m.identity || this._turns()[0] === m.identity
    const people = Math.max(first ? 0 : 1, this._ahead() * 2)
    this.timer = setTimeout(() => {
      m.rekeyInTurn(this).finally(() => {
        this.timer = null
      })
    }, (Math.max(0, list.indexOf(m.deviceKey)) + people) * m.rekeyWait)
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

  // Ключи баз группы: для новичка и для участника, а с parts — для своего устройства. bases — базы какого вида читает
  // сборка на том конце: вместо остальных ей дают табличку (core/groupbase.js)
  keys(bases, parts = this.judged) {
    const out = parts.filter((part) => part.origin === null || part.origin.version <= bases).map(({ key, encryptionKey }) => ({ key, encryptionKey }))
    const notice = this._notice()
    if (notice !== null && bases < VERSION) out.push(notice)
    return out
  }

  // Где табличка для сборок, которые нынешнюю базу не прочтут: { key, encryptionKey }; null — она не нужна
  _notice() {
    const part = this.attached.find((one) => one.origin !== null && one.origin.notice)
    return part === undefined ? null : part.origin.notice
  }

  // Заводит табличку. Её база нам больше не нужна: единственную запись отдаёт хранилище
  async _makeNotice() {
    const m = this.messenger
    const encryptionKey = crypto.randomBytes(32)
    const base = await openGroup(m.store.namespace(this._ns()), { encryptionKey, ackInterval: 0 })
    try {
      await base.append(ops.notice(base, m.device, { group: this.gid, after: this.attached.map((part) => part.key), at: Date.now() }))
      return { key: hex(base.key), encryptionKey: hex(encryptionKey) }
    } finally {
      await base.close()
    }
  }

  // Держит табличку на этом устройстве: того, кто её завёл, может не быть в сети, когда её спросит прежняя сборка
  _readNotice(parts) {
    const notice = parts.length === 0 ? null : this._notice()
    if (notice === null || this.noticed === notice.key) return
    this.noticed = notice.key
    const core = this.messenger.store.get({ key: unhex(notice.key) })
    this.notice = core
    core
      .get(0)
      .catch(() => {})
      .finally(() => core.close().catch(() => {}))
  }

  async close() {
    // Записи таблички можно ждать из сети сколько угодно
    if (this.notice !== null) await this.notice.close().catch(() => {})
    return super.close()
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
      link.say({ type: 'keys', bases: this.keys(link.bases) })
      const logs = {}
      for (const part of this.attached) {
        for (const d of part.devices) {
          if (d.identity === link.identity && this.feed.heard.has(d.key)) logs[d.key] = this.feed.heard.get(d.key)
        }
      }
      link.say({ type: 'got', logs }, 'got')
      this._shareReads(link)
      if (link.got === null) continue
      this.feed
        .got(link.got)
        .then((count) => {
          if (count > 0) m.emit('feed', { id: this.id, added: 0, removed: 0, fixed: count })
        })
        .catch(() => {})
    }
    // Мы ведём группу и ждём, кому её передать, чтобы выйти: примет её помощник или первый участник на связи
    if (this.leading && this.successor !== null) m.groups.depart(this, this.successor)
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
      if (this.messenger.closed) throw new Error(t('Kot закрывается'))
      this.messenger.refuse(this)
      if (this.duty !== null && this.duty.rekey && !renewed && this._ahead() === 0 && this._cannot() === null) {
        renewed = true
        await this.rekey()
        continue
      }
      if (!this.moving && this.now.base.writable) return this.now
      if (Date.now() >= until) {
        throw new Error(t('Ключ группы сменился, а новая переписка ещё не получена. Отправить можно будет, когда в сети появится кто-нибудь из группы'))
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  // Запись того, кто ведёт группу. check — что проверить перед ней, after — что сразу после, helper — это может
  // и помощник
  async _lead(make, check = () => {}, { helper = false, after = () => {} } = {}) {
    await this.target()
    this._needLead(helper)
    check()
    await this.now.base.append(make(this.messenger.now()))
    await this.refresh()
    after()
    await this.feed.update()
  }

  _needLead(helper = false) {
    if (this.leading || (helper && this.helping)) return
    if (this.heir !== null && this.now.admin === this.messenger.identity) throw new Error(t('Вы передали эту группу: её ведёт уже другой'))
    throw new Error(helper ? t('Это может только тот, кто ведёт группу, или его помощник') : t('Это может только тот, кто ведёт группу'))
  }

  isMember(identity) {
    return this.now.people.some((person) => person.key === identity)
  }

  _needMember(identity) {
    if (identity === this.messenger.identity) throw new Error(t('Это вы сами'))
    if (!this.isMember(identity)) throw new Error(t('Такого участника в группе нет'))
  }

  async add(identity) {
    if (this.isMember(identity)) return
    // Принят ли, смотрим сразу. Пока обновляется лента, человека могут уже исключить: это не отказ, а позвавший принял
    // бы его за отказ и через секунду добавил бы человека снова (_answered в core/groups.js)
    const after = () => {
      if (!this.isMember(identity)) throw new Error(t('В группе уже {maxPeople} человек: больше нельзя', { maxPeople: MAX_PEOPLE }))
    }
    await this._lead((ts) => ops.addMember(identity, ts), () => {}, { helper: true, after })
  }

  async remove(identity) {
    const check = () => {
      this._needMember(identity)
      if (this.leading) return
      if (identity === this.now.admin) throw new Error(t('Того, кто ведёт группу, исключить нельзя'))
      if (this.helpers.has(identity)) throw new Error(t('Помощника может исключить только тот, кто ведёт группу'))
    }
    await this._lead((ts) => ops.remove(identity, ts), check, { helper: true })
    await this.rekey()
  }

  // Назначает помощника (on) или снимает его. Если группа ещё без помощников, сначала переводит её на базу,
  // где они бывают
  async help(identity, on) {
    await this.target()
    this._needLead()
    this._needMember(identity)
    if (on === this.helpers.has(identity)) return
    if (!rules.isHelped(this.now)) {
      await this._locked(async () => {
        await this._refresh()
        if (this.closed || rules.isHelped(this.now)) return
        this._needLead()
        const refusal = this._cannot()
        if (refusal !== null) throw new Error(refusal)
        await this._rekey({ upgrade: true })
      })
      await this.refresh()
    }
    const id = hex(crypto.randomBytes(16))
    await this._lead((ts) => (on ? ops.helper(identity, id, ts) : ops.unhelper(identity, ts)), () => this._needMember(identity))
  }

  // Помощник ведёт группу дальше вместо ведущего, которого давно не видно. Тот становится помощником
  async takeover() {
    await this.target()
    await this._locked(async () => {
      await this._refresh()
      if (this.leading) return
      if (!this.helping) throw new Error(t('Вести группу вместо ведущего может только помощник'))
      if (!(await this._vacant())) throw new Error(t('Тот, кто ведёт группу, недавно был на связи'))
      const refusal = this._cannot()
      if (refusal !== null) throw new Error(refusal)
      await this._rekey({ take: true })
    })
    await this.refresh()
    await this.feed.update()
  }

  async hand(identity) {
    await this._lead((ts) => ops.heir(identity, ts), () => this._needMember(identity))
  }

  async rename(title) {
    if (title === this.title) return
    // Позже прежнего названия, даже если часы этого устройства отстают
    await this._lead((ts) => ops.title(title, Math.max(ts, this.titled.ts + 1)), () => {}, { helper: true })
  }

  async leave() {
    await this.target()
    if (this.leading) throw new Error(t('Вы ведёте эту группу. Сначала передайте её другому участнику'))
    await this.now.base.append(ops.leave(this.messenger.now()))
    await this.feed.update()
  }
}

module.exports = { GroupChat, MAX_PEOPLE }
