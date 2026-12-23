// «Пригласить в Kot»: одно приглашение на всех, чат — только с согласия хозяина.
//
// Обычное приглашение (core/codec.js) — ключ одного чата, и чтобы его выдать, нужен адрес собеседника. Здесь наоборот:
// хозяин один раз получает строку и рассылает её кому хочет. В ней его адрес и секрет, ключей переписки в ней нет.
//   гость    вставил строку. Его устройство находит в сети устройства хозяина и просит начать чат
//   хозяин   видит «Хочет написать вам» и принимает или отклоняет
//   дальше   хозяин заводит обычный чат на двоих с этим человеком, и приглашение в него гость получает сам
//
// Встреча. По отпечатку секрета устройства хозяина объявляют себя в сети, а гость их ищет, но себя не объявляет:
// иначе каждый, у кого есть строка, видел бы остальных гостей. Говорят по каналу kot/guests (core/handover.js),
// где вместо ключа базы — секрет приглашения:
//   хозяин представляется первым, и гость сверяет его с адресом из строки. Не сошлось — гость молчит. Поэтому тот,
//   к кому строка попала случайно, хозяином не притворится и имён гостей не узнает
//   { type: 'ask', name }        гость: прошу начать чат, зовут меня так
//   { type: 'welcome', invite }  хозяин: вот приглашение в чат (core/codec.js)
// Журналы хранилища на таком соединении не называются: их увидит только тот, кто потом окажется в чате (core/strangers.js).
// Имя гость выбрал сам, а его адрес подтверждён подписью.
//
// Отказ гостю не сообщается: он видит то же, что и до ответа, и может свою просьбу убрать. Пока приглашение прежнее,
// второй раз его просьба хозяину не покажется.
//
// Приглашение в уже заведённый чат отдаётся, только пока собеседник в него не вошёл. Потом — никогда: у него могли
// украсть устройство, ключ чата из-за этого сменить (core/conversation.js), а по этому каналу вор узнал бы новый.
//
// Приглашения и ответы одинаковы на всех своих устройствах: просьбу принимает любое. Ходят они, как закрепление
// (core/pins.js), по каналу kot/devices, и слушаем только своё устройство, которому верим:
//   { type: 'guests', invites: { <секрет>: { at, off } }, marks: { <личность>: { secret, name, at, state, ts } } }
//     off    отключено; включить снова нельзя, можно завести новое
//     state  new — ждёт ответа, yes — принят, no — отклонён
//     ts     когда ответили. Верна более поздняя отметка, при равном времени — та, что больше как текст
// Собственные просьбы — дело одного устройства: чат, когда он появится, придёт на все.
//
// На диске, в хранилище устройства (core/localdb.js): guest-invite/<секрет>, guest-mark/<личность>,
// guest-ask/<личность хозяина> { secret, at, told }
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const crypto = require('hypercore-crypto')
const { Handover } = require('./handover')
const { encodeAddress, decodeAddress, encodeOpenInvite, decodeInvite } = require('./codec')
const { hex, unhex, isKey, isName, cleanName } = require('./base')
const { t } = require('./lang')

const PROTOCOL = 'kot/guests'
const [, , TOPIC] = crypto.namespace(PROTOCOL, 3) // первые два заняты каналом (core/handover.js)
const DAY = 24 * 60 * 60 * 1000
// Строка могла попасть куда угодно, а личностей у одного человека бывает сколько угодно: больше этого ждущих ответа
// и отметок вообще не держим
const MAX_WAITING = 100
const MAX_MARKS = 2000
// Отключённые приглашения помним: иначе устройство, которого долго не было на связи, включило бы их снова
const MAX_INVITES = 64
const MAX_ASKS = 50
// Сколько принятому дают на то, чтобы забрать приглашение, если само приглашение в Kot уже отключили
const KEEP = 30 * DAY
// Гость пришёл раньше хозяина: ищет его чаще обычного, но не дольше SEEK_FOR. Первые минуты — ещё вчетверо чаще: оба
// могут сидеть рядом, а приглашение создано только что и в сети ещё не разошлось. Дальше — как всё остальное в Hyperswarm,
// раз в 10 минут
const SEEK = 15 * 1000
const SEEK_FAST = 5 * 60 * 1000
const SEEK_FOR = 60 * 60 * 1000

const isStamp = (ts) => Number.isSafeInteger(ts) && ts > 0
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const topicOf = (secret) => crypto.hash([TOPIC, unhex(secret)])

// Записи из сети или с диска, проверенные и в одном виде; null — негодная
const cleanInvite = (value) => (isObject(value) && isStamp(value.at) && typeof value.off === 'boolean' ? { at: value.at, off: value.off } : null)
function cleanMark(value) {
  if (!isObject(value) || !isKey(value.secret) || !isStamp(value.at) || !isStamp(value.ts)) return null
  if (!['new', 'yes', 'no'].includes(value.state) || (value.name !== '' && !isName(value.name))) return null
  return { secret: value.secret, name: value.name, at: value.at, state: value.state, ts: value.ts }
}
const cleanAsk = (value) => (isObject(value) && isKey(value.secret) && isStamp(value.at) ? { secret: value.secret, at: value.at, told: value.told === true } : null)

const newer = (next, old) => old === undefined || next.ts > old.ts || (next.ts === old.ts && JSON.stringify(next) > JSON.stringify(old))

class Guests {
  // seek — как часто гость ищет хозяина, которого ещё не встретил, в первые минуты
  constructor(messenger, { seek = SEEK } = {}) {
    this.m = messenger
    this.seek = seek
    this.invites = new Map() // секрет -> { at, off }
    this.marks = new Map() // личность гостя -> { secret, name, at, state, ts }
    this.asks = new Map() // личность хозяина -> { secret, at, told }
    this.topics = new Map() // секрет -> поиск в сети
    this.writes = Promise.resolve() // записи на диск идут по одной
    this.timer = null
    this.started = false
    this.closed = false
    this.handover = new Handover({
      protocol: PROTOCOL,
      device: messenger.device,
      accept: (identity, link) => {
        const host = this._hostOf(link.key)
        return identity !== messenger.identity && (host === null || identity === host)
      },
      first: (key) => this._hostOf(key) === null,
      keys: () => [...this.topics.keys()],
      onmeet: (link) => this._met(link),
      onmessage: (link, message) => this._receive(link, message),
      onfault: (err) => messenger.emit('warning', 'приглашение в Kot: ' + err.message)
    })
  }

  // Прочитать своё с диска. Вызывается до встреч со своими устройствами: сказанное ими второй раз не повторяют
  async open() {
    const load = async (prefix, clean, into) => {
      for (const { key, value } of await this.m.db.range({ gte: prefix + '/', lt: prefix + '0' })) {
        const id = key.slice(prefix.length + 1)
        const record = clean(value)
        if (isKey(id) && record !== null) into.set(id, record)
      }
    }
    await load('guest-invite', cleanInvite, this.invites)
    await load('guest-mark', cleanMark, this.marks)
    await load('guest-ask', cleanAsk, this.asks)
  }

  // Выйти в сеть. Вызывается, когда чаты уже открыты: по ним видно, кто в них вошёл
  start() {
    this.started = true
    // Чат с гостем мог прийти с другого своего устройства, а гость — войти в него
    this.m.on('chats', () => this.review())
    this.review()
  }

  async close() {
    this.closed = true
    clearInterval(this.timer)
    this.handover.close()
    await this.writes
  }

  // ------------------------------------------------------------------ для окна

  // invite — включённое приглашение или null; guests — кто просит начать чат; asks — кого просим мы.
  // told — просьба дошла до хозяина
  state() {
    const guests = [...this.marks]
      .filter(([, mark]) => mark.state === 'new' && this._isOn(mark.secret))
      .sort(([, a], [, b]) => a.at - b.at)
      .map(([identity, { name, at }]) => ({ address: encodeAddress(unhex(identity)), name, at }))
    const asks = [...this.asks].sort(([, a], [, b]) => a.at - b.at).map(([identity, { at, told }]) => ({ address: encodeAddress(unhex(identity)), at, told }))
    return { invite: this._current(), guests, asks }
  }

  // Приглашение в Kot; если включённого нет, заводит новое
  async invite() {
    if (this.m.revoked !== null) throw new Error(t('Это устройство отозвано: приглашать с него нельзя'))
    if (this._current() === null) {
      const secret = hex(crypto.randomBytes(32))
      this.invites.set(secret, { at: this.m.now(), off: false })
      await this._changed([['guest-invite/' + secret, this.invites.get(secret)]])
    }
    return this._current()
  }

  // Отключить приглашение: по нему больше никто не войдёт, и просьбы без ответа пропадают. Если их почему-то несколько
  // (завели на двух устройствах, пока те не видели друг друга), отключаются все
  async stop() {
    const list = []
    for (const [secret, one] of this.invites) {
      if (one.off) continue
      const next = { at: one.at, off: true }
      this.invites.set(secret, next)
      list.push(['guest-invite/' + secret, next])
    }
    if (list.length > 0) await this._changed(list)
  }

  // Принять гостя: заводится обычный чат, приглашение в него уйдёт гостю сразу или когда он окажется в сети
  async accept(address) {
    const identity = this._waiting(address)
    const mark = this.marks.get(identity)
    const { id } = await this.m.createChat(address)
    await this._answer(identity, 'yes', mark)
    return { id }
  }

  async decline(address) {
    await this._answer(this._waiting(address), 'no')
  }

  // Попросить хозяина приглашения о чате. Если чат с ним уже есть, отвечает его id
  async ask({ identity, secret }) {
    const host = hex(identity)
    if (host === this.m.identity) throw new Error(t('Это ваше собственное приглашение: его отправляют другим'))
    const chat = this._chat(host)
    if (chat !== null) return { id: chat.id, existing: true }
    const old = this.asks.get(host)
    if (old === undefined || old.secret !== hex(secret)) {
      if (old === undefined && this.asks.size >= MAX_ASKS) throw new Error(t('Слишком много просьб ждут ответа: уберите лишние'))
      const next = { secret: hex(secret), at: this.m.now(), told: false }
      this.asks.set(host, next)
      await this._changed([['guest-ask/' + host, next]])
    }
    return { id: null, existing: false }
  }

  // Передумали: просьбу больше не повторяем. Если хозяин её уже видел, у него она останется
  async cancel(address) {
    const host = hex(decodeAddress(address))
    if (this.asks.delete(host)) await this._changed([['guest-ask/' + host, null]])
  }

  // ------------------------------------------------------------------ что известно

  _isOn(secret) {
    const one = this.invites.get(secret)
    return one !== undefined && !one.off
  }

  _current() {
    const on = [...this.invites].filter(([, one]) => !one.off).sort(([x, a], [y, b]) => b.at - a.at || (x < y ? -1 : 1))
    return on.length === 0 ? null : encodeOpenInvite({ identity: this.m.identityPublicKey, secret: unhex(on[0][0]) })
  }

  // Чьё это приглашение: личность хозяина, если мы по нему гости; null — наше
  _hostOf(secret) {
    for (const [host, ask] of this.asks) if (ask.secret === secret) return host
    return null
  }

  _chat(identity) {
    return this.m.twosomes.find((chat) => chat.peer === identity) || null
  }

  // Принят, но в чат ещё не вошёл: приглашение надо отдать
  _owed(identity) {
    const mark = this.marks.get(identity)
    if (mark === undefined || mark.state !== 'yes' || this.m.now() - mark.ts > KEEP) return false
    const chat = this._chat(identity)
    return chat === null || !chat.peerJoined
  }

  _waiting(address) {
    const identity = hex(decodeAddress(address))
    const mark = this.marks.get(identity)
    if (mark === undefined || mark.state !== 'new' || !this._isOn(mark.secret)) throw new Error(t('Этой просьбы больше нет'))
    return identity
  }

  // asked — просьба, на которую отвечают: пока заводился чат, её могли убрать, отключив приглашение
  _answer(identity, state, asked = null) {
    const old = this.marks.get(identity) || asked
    const mark = { ...old, state, ts: Math.max(this.m.now(), old.ts + 1) }
    this.marks.set(identity, mark)
    return this._changed([['guest-mark/' + identity, mark]])
  }

  // ------------------------------------------------------------------ сеть

  // Сводит всё с тем, что есть сейчас: убирает отслужившее, ищет или перестаёт искать, отдаёт приглашения принятым
  review() {
    if (!this.started || this.closed) return
    this._tidy()
    this._tune()
    for (const link of this.handover.met()) this._welcome(link)
  }

  _tidy() {
    const gone = []
    // Чат, о котором просили, появился: сам или с другого своего устройства
    for (const host of [...this.asks.keys()]) {
      if (this._chat(host) === null) continue
      this.asks.delete(host)
      gone.push(['guest-ask/' + host, null])
    }
    // Чат с тем, кто просил, появился и без ответа: он в то же время позвал нас, и мы вошли к нему, или чат завели по его
    // адресу. Это согласие. Время ответа — сразу за просьбой: так отметка одинакова на всех своих устройствах
    for (const [identity, mark] of this.marks) {
      if (mark.state !== 'new' || this._chat(identity) === null) continue
      const answered = { ...mark, state: 'yes', ts: mark.ts + 1 }
      this.marks.set(identity, answered)
      gone.push(['guest-mark/' + identity, answered])
    }
    // Ответы нужны, пока приглашение работает: по ним узнаём тех, кого уже отклонили
    for (const [identity, mark] of [...this.marks]) {
      if (this._isOn(mark.secret) || this._owed(identity)) continue
      this.marks.delete(identity)
      gone.push(['guest-mark/' + identity, null])
    }
    const off = [...this.invites].filter(([, one]) => one.off).sort(([, a], [, b]) => b.at - a.at)
    for (const [secret] of off.slice(MAX_INVITES)) {
      this.invites.delete(secret)
      gone.push(['guest-invite/' + secret, null])
    }
    if (gone.length === 0) return
    this._save(gone).catch(() => {})
    this.m.emit('guests')
  }

  // По каким приглашениям мы сейчас на связи. Хозяин объявляет себя, гость только ищет
  _tune() {
    const wanted = new Map()
    if (this.m.revoked === null) {
      for (const [secret, one] of this.invites) if (!one.off) wanted.set(secret, true)
      for (const [identity, mark] of this.marks) if (this._owed(identity)) wanted.set(mark.secret, true)
      for (const { secret } of this.asks.values()) wanted.set(secret, false)
    }
    for (const [secret, { discovery }] of [...this.topics]) {
      if (wanted.has(secret)) continue
      this.topics.delete(secret)
      this.handover.drop(secret)
      discovery.destroy().catch(() => {})
    }
    for (const [secret, host] of wanted) {
      if (this.topics.has(secret)) continue
      const discovery = this.m.swarm.join(topicOf(secret), { server: host, client: !host })
      this.topics.set(secret, { discovery, host, since: Date.now(), turn: 0 })
    }
    this.handover.refresh()

    const seeking = [...this.topics.values()].some((topic) => !topic.host)
    if (seeking && this.timer === null) this.timer = setInterval(() => this._seek(), this.seek)
    if (!seeking && this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  // Хозяин мог появиться в сети только что, а сам он гостя не ищет
  _seek() {
    const met = new Set(this.handover.met().map((link) => link.key))
    for (const [secret, topic] of this.topics) {
      const { discovery, host, since } = topic
      if (host || met.has(secret) || Date.now() - since > SEEK_FOR) continue
      if (Date.now() - since > SEEK_FAST && topic.turn++ % 4 !== 0) continue
      discovery.refresh({ server: false, client: true }).catch(() => {})
    }
  }

  // Канал открыт, и кто на том конце, известно по подписи. Гость просит, хозяин ждёт просьбы
  _met(link) {
    if (this._hostOf(link.key) === null) return
    const { snapshot } = this.m
    const name = snapshot !== null && snapshot.profile !== null ? snapshot.profile.name : ''
    link.say({ type: 'ask', name }, 'ask')
    const ask = this.asks.get(link.identity)
    if (ask.told) return
    ask.told = true
    this._changed([['guest-ask/' + link.identity, ask]]).catch(() => {})
  }

  _receive(link, message) {
    const host = this._hostOf(link.key)
    if (host === null && message.type === 'ask' && link.asked !== true) {
      // Одно соединение — одна просьба: иначе ею можно было бы писать на диск без конца
      link.asked = true
      this._asked(link, message)
    } else if (host !== null && message.type === 'welcome' && typeof message.invite === 'string') {
      this._enter(link, message.invite)
    }
  }

  // Хозяин получил просьбу
  _asked(link, message) {
    const { identity, key: secret } = link
    const chat = this._chat(identity)
    const old = this.marks.get(identity)
    const answered = old !== undefined && old.secret === secret && old.state !== 'new'
    if (chat === null && !answered && this._isOn(secret)) {
      const waiting = [...this.marks.values()].filter((mark) => mark.state === 'new').length
      if (old === undefined && (waiting >= MAX_WAITING || this.marks.size >= MAX_MARKS)) return
      const told = cleanName(message.name)
      const name = isName(told) ? told : ''
      if (old === undefined || old.secret !== secret || old.name !== name) {
        const now = this.m.now()
        const same = old !== undefined && old.secret === secret
        const mark = { secret, name, at: same ? old.at : now, state: 'new', ts: Math.max(now, old === undefined ? 0 : old.ts + 1) }
        this.marks.set(identity, mark)
        this._changed([['guest-mark/' + identity, mark]]).catch(() => {})
      }
    }
    this._welcome(link)
  }

  // Отдать приглашение в чат тому, кто просил и с кем чат уже заведён: согласие на него дано
  _welcome(link) {
    if (link.asked !== true || this._hostOf(link.key) !== null) return
    const chat = this._chat(link.identity)
    if (chat !== null && !chat.peerJoined) link.say({ type: 'welcome', invite: chat.invite }, 'welcome')
  }

  // Гость получил приглашение в чат от того, кого просил. Просьба на этом кончается: второго по ней не примем
  _enter(link, invite) {
    const host = link.identity
    if (link.entering === true || !this.asks.has(host)) return
    const chat = decodeInvite(invite)
    if (chat.open) return
    link.entering = true
    this.m
      .enter(chat)
      .then(() => this.asks.delete(host) && this._changed([['guest-ask/' + host, null]]))
      .catch((err) => {
        link.entering = false
        if (!this.closed) this.m.emit('warning', 'приглашение в Kot: ' + err.message)
      })
  }

  // ------------------------------------------------------------------ свои устройства

  // Своё устройство на связи, и мы ему верим (review в core/keyring.js). Сказанное раньше, чем поверили, разбираем сейчас
  share(link) {
    if (this.closed) return
    const later = link.guestsLater
    if (later !== undefined && later !== null) {
      link.guestsLater = null
      this.heard(later)
    }
    link.say({ type: 'guests', invites: Object.fromEntries(this.invites), marks: Object.fromEntries(this.marks) }, 'guests')
  }

  heard(message) {
    if (this.closed || !isObject(message.invites) || !isObject(message.marks)) return
    const invites = Object.entries(message.invites)
    const marks = Object.entries(message.marks)
    if (invites.length > 2 * MAX_INVITES || marks.length > 2 * MAX_MARKS) return
    const list = []
    for (const [secret, value] of invites) {
      const one = cleanInvite(value)
      const old = this.invites.get(secret)
      if (!isKey(secret) || one === null || (old !== undefined && (old.off || !one.off))) continue
      this.invites.set(secret, one)
      list.push(['guest-invite/' + secret, one])
    }
    for (const [identity, value] of marks) {
      const mark = cleanMark(value)
      if (!isKey(identity) || mark === null || !newer(mark, this.marks.get(identity))) continue
      // Отслужившее другое устройство могло ещё не убрать: заново его не заводим
      if (!this._isOn(mark.secret) && mark.state !== 'yes') continue
      this.marks.set(identity, mark)
      if (!this._isOn(mark.secret) && !this._owed(identity)) this.marks.delete(identity)
      else list.push(['guest-mark/' + identity, mark])
    }
    if (list.length > 0) this._changed(list).catch(() => {})
  }

  // Записи изменились: на диск, в сеть, окну и остальным своим устройствам
  _changed(list) {
    const saved = this._save(list)
    this.review()
    this.m.emit('guests')
    this.m.keyring.review()
    return saved
  }

  _save(list) {
    const run = this.writes.then(async () => {
      const batch = this.m.db.batch()
      for (const [key, value] of list) {
        if (value === null) batch.del(key)
        else batch.put(key, value)
      }
      await batch.flush()
    })
    this.writes = run.catch((err) => {
      if (!this.closed) this.m.emit('warning', 'приглашение в Kot: ' + err.message)
    })
    return run
  }
}

module.exports = { Guests }
