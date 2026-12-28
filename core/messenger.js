// Мессенджер на одном устройстве: хранилище, сеть, личная база и открытые чаты.
//
// Это верхний слой ядра. Он не знает ни про Electron, ни про окно: фоновый процесс
// (worker/main.js) только переводит его методы и события в сообщения JSON.
// Поэтому тот же класс запускается в проверках прямо из Node.
//
// На диске в папке storage/sealed, всё зашифровано ключом из секрета личности (core/vault.js):
//   cores/   журналы Hypercore личной базы, всех чатов и их картинок (Corestore)
//   local/   хранилище этого устройства: ключи личной базы, список чатов и ленты (core/localdb.js)
//
// Устройства одного человека связывает личная база (core/account.js). Из неё устройство узнаёт,
// какие у человека чаты и устройства, и в неё же пишет своё имя и отметки «я в сети».
// При отзыве устройства она меняется на новую, с новым ключом: этим занят core/keyring.js.
// Меняется ключ и у каждого чата: чат и его базы — core/conversation.js, правила — core/lineage.js.
//
// Группы лежат рядом с чатами, в том же списке (chats), и отличаются полем group: core/groupchat.js. В личную базу
// они не попадают, их свои устройства передают друг другу сами: core/groups.js.
const EventEmitter = require('events')
const Corestore = require('corestore')
const Hyperswarm = require('hyperswarm')
const Wakeup = require('protomux-wakeup')
const crypto = require('hypercore-crypto')
const b4a = require('b4a')

const { imageRef, hex, unhex } = require('./chat')
const { MAX_TEXT, IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } = require('./chat')
const { readOne, within, isKey, isName, cleanName, MAX_NAME } = require('./base')
const account = require('./account')
const { Keyring } = require('./keyring')
const { Chat } = require('./conversation')
const { Groups } = require('./groups')
const { Erased } = require('./erased')
const { Handover } = require('./handover')
const { Strangers } = require('./strangers')
const { sniff } = require('./pictures')
const { checkOwn } = require('./imagesize')
const notes = require('./notes')
const { previewRef } = require('./preview')
const attach = require('./attach')
const { openVault } = require('./vault')
const { Calls } = require('./calls')
const { Search } = require('./search')
const { Profiles } = require('./profiles')
const { Pins } = require('./pins')
const { Levels, waits, newsOf } = require('./levels')
const { spans, callOf } = require('./mentions')
const { Tabs } = require('./tabs')
const { Guests } = require('./guests')
const { Saved } = require('./saved')
const { Gifs } = require('./gifs')
const { Stickers } = require('./stickers')
const { isAside } = require('./cards')
const { Reminders } = require('./reminders')
const { Updates } = require('./updates')
const { ApkUpdates } = require('./apkupdates')
const { openSecret, attestPairing } = require('./identity')
const { encodeAddress, decodeAddress, encodeInvite, decodeInvite } = require('./codec')
const { t } = require('./lang')

// Запись входа повторяется не чаще, чем раз в столько миллисекунд
const JOIN_RETRY = 3000

const HOUR = 60 * 60 * 1000
// Hyperswarm, не найдя никого или трижды не соединившись, вернётся к поиску через 10–12 минут. Для слабой связи это
// долго, поэтому ищем и сами:
//   данных чата или списка своих устройств ещё нет — каждые 15 секунд, первые пять минут;
//   остальные чаты — пять раз после запуска, смены сети и сна: через 15 и 30 секунд, 1, 2 и 4 минуты
const SEEK = 15 * 1000
const SEEK_FOR = 5 * 60 * 1000
const SEEK_TURNS = [1, 2, 4, 8, 16]
// Проснувшись, соединения проверяем так (_awoke): столько ждём, пока дойдёт накопленное за сон, столько — отклика,
// и столько — пока молчащие закроются
const WAKE_SETTLE = 500
const WAKE_ANSWER = 2500
const WAKE_CLOSE = 200
const DAY = 24 * HOUR
// Через столько молчания своё устройство считается заброшенным, и приложение напоминает о нём
const SILENT_AFTER = 14 * DAY
// Сколько запуск ждёт первой сверки с личной базой, а список устройств — её чтения, мс
const START_WAIT = 5000
const READ_WAIT = 2000
// Сколько ждать, что ключ чата сменит то устройство, которое отзывало, прежде чем взяться самим
const REKEY_WAIT = 15 * 1000
// Столько помощник ждёт ведущего группы, прежде чем ему предложат вести её самому
const LEAD_AFTER = 30 * DAY
// Больше баз за раз собеседник предложить не может: столько раз подряд ключ не меняют
const MAX_OFFER = 64

// О чём говорят с собеседником, когда зовут его в группу (core/groups.js): сообщение -> предмет разговора
// Профиль и аватарка (core/profiles.js)
const PROFILE_TALK = new Set(['profile', 'avatar-get', 'avatar'])
const GROUP_TALK = new Map([['invite', 'invite'], ['uninvite', 'invite'], ['answer', 'answer'], ['group', 'group']])

// Когда запись ленты показывать: историю — по времени написания, остальное — по времени прихода
const moment = (entry) => (entry.history ? entry.ts : entry.at)

// Состояние своего устройства в личной базе
const stateOf = (snap, device) => (snap.own.has(device) ? snap.own.get(device).state : 'absent')

class Messenger extends EventEmitter {
  // storage        папка данных этого устройства
  // secret         секрет личности и устройства (core/identity.js)
  // bootstrap      узлы DHT, через которые искать собеседников; null — общая сеть Holepunch
  // lateTolerance  порог опоздания сообщения, мс (см. core/feed.js); по умолчанию минута
  // deviceName     как устройство назовёт себя при первом входе в личную базу
  // silentAfter    через сколько миллисекунд молчания своё устройство считается заброшенным
  // now            часы для отметок «я в сети»; проверки подставляют свои
  // call           пределы ожидания в звонке (core/calls.js): { ringTime, ringGrace }, мс
  // rekeyWait      сколько ждать смены ключа чата другим своим устройством, мс; проверки сокращают
  // leadAfter      сколько помощник ждёт ведущего группы, прежде чем вести её самому, мс (core/groupchat.js)
  // remindLate     на сколько к запуску опаздывает напоминание, которое ещё не считается пропущенным, мс: телефон
  //                запускает Kot как раз ради него (core/reminders.js)
  // update         что работает сейчас и откуда брать новое (core/updates.js): { key, reserve, root, version, electron, bad,
  //                unpack, probe };
  //                null — приложение запущено не из сборки, и обновлять нечего
  constructor({
    storage,
    secret,
    bootstrap = null,
    ackInterval = 1000,
    lateTolerance,
    deviceName = t('Устройство'),
    silentAfter = SILENT_AFTER,
    now = Date.now,
    call = {},
    rekeyWait = REKEY_WAIT,
    leadAfter = LEAD_AFTER,
    remindLate = 0,
    guests = {},
    seek = SEEK,
    update = null
  }) {
    super()
    const me = openSecret(secret)
    this.storage = storage
    this.identityPublicKey = me.identityPublicKey
    this.identity = hex(me.identityPublicKey)
    this.device = me.device
    this.storageKey = me.storageKey // чем зашифрована папка данных
    this.deviceKey = hex(me.device.keyPair.publicKey)
    this.paired = me.account // ключи личной базы из ответа на запрос; у первого устройства null
    this.bootstrap = bootstrap
    this.ackInterval = ackInterval
    this.lateTolerance = lateTolerance
    this.remindLate = remindLate
    this.deviceName = String(deviceName).trim().slice(0, account.MAX_NAME) || t('Устройство')
    this.now = now

    this.silentAfter = silentAfter
    // Отметка «я в сети» ставится при запуске и дальше не чаще раза в сутки.
    // При сокращённом пороге (проверки) — не реже четверти порога
    this.seenInterval = Math.min(DAY, Math.max(1, Math.floor(silentAfter / 4)))
    this.tick = Math.max(250, Math.min(HOUR, Math.floor(this.seenInterval / 2)))
    this.seek = seek

    this.store = null
    this.db = null
    this.swarm = null
    this.wakeup = null
    this.keyring = new Keyring(this) // личная база: какая из них нынешняя и смена её ключа
    this.chats = new Map()
    // Чья база: ключ базы -> чат. Занимают её до открытия. Журнал устройства в базе Autobase держит под
    // единоличным замком, и второе открытие той же базы не отказывает, а ждёт первого без конца
    this.owners = new Map()
    this.united = new Map() // чаты, слитые с другими за этот запуск: прежний id -> нынешний
    this.rekeyWait = rekeyWait
    this.leadAfter = leadAfter
    this.rekeys = Promise.resolve() // ключи чатов меняются по одному
    // Канал к устройствам собеседников: по нему отдают ключи чатов. Кто из них чей собеседник, видно
    // не сразу (чат мог ещё не открыться), поэтому представиться может любой, а отбирает review в чате
    this.handover = new Handover({
      protocol: 'kot/chats',
      device: this.device,
      accept: (identity) => identity !== this.identity,
      keys: () => [...[...this.chats.values()].flatMap((chat) => chat.meeting), ...this.erased.waiting],
      onmeet: (link) => this._met(link),
      onmessage: (link, message) => this._offered(link, message),
      onleave: () => this.profiles.soon(),
      onproof: (connection) => this.meet(connection),
      onfault: (err) => this.emit('warning', 'канал к собеседнику: ' + err.message)
    })
    this.profiles = new Profiles(this) // профиль сверх имени: аватарка, о себе, состояние, «был в сети»
    this.pins = new Pins(this) // какие чаты закреплены сверху списка, одинаково на всех своих устройствах
    this.levels = new Levels(this) // о чём уведомлять в каждом чате, на всех своих устройствах
    this.tabs = new Tabs(this) // свои вкладки над списком чатов, тоже на всех своих устройствах
    this.guests = new Guests(this, guests) // приглашение в Kot, одно на всех, и кто по нему просится
    this.groups = new Groups(this) // группы человека: приглашения и свои устройства
    this.erased = new Erased(this) // удалённые группы: что ещё не стёрто с диска
    this.saved = new Saved(this) // чат «Сохранённые»: заметки, списки дел, напоминания и пароли
    this.gifs = new Gifs(this) // свои гифки: скрытые записи «Сохранённых»
    this.stickers = new Stickers(this) // свои стикеры: то же самое
    this.reminders = new Reminders(this) // какие напоминания сработали и когда следующее
    this.calls = new Calls(this, call) // звонки: состояние и обмен с собеседником
    this.search = new Search(this) // поиск по переписке: указатель только в памяти
    this.updateOptions = update
    this.updates = null
    this.links = new Map() // открытые соединения и что о каждом знает сеть
    this.strangers = new Strangers() // те из них, где нас ещё не знают

    this.revoked = null // отозвано ли это устройство: null, 'pending' или 'done'
    this.snapshot = null // последнее прочитанное содержимое личной базы
    this.quietUntil = null // до этого времени о молчащих устройствах не напоминаем
    this.joinAt = 0
    this.signature = ''
    this.nameMark = null // своё имя, каким оно было в личной базе на прошлом проходе
    this.contactsMark = '[]' // подписи собеседников на прошлом проходе
    this.trustMark = null // кто отозван и чьи ключи он знает, на прошлом проходе

    this.here = null // с какого времени это устройство служит человеку, по его часам
    this.loaded = false // открыты ли личная база и все чаты с диска
    this.running = null
    this.again = false
    this.queue = Promise.resolve()
    this.timer = null
    this.seeker = null
    this.turn = 0
    this.waking = null
    this.closed = false
    this.closing = null
  }

  async ready() {
    const { cores, local } = await openVault(this.storage, this.storageKey, {
      onwarning: (text) => this.emit('warning', text)
    })
    this.store = new Corestore(cores)
    this.erased.guard(this.store)
    this.db = local
    await this.store.ready()
    await this.db.ready()
    // По этому времени лента отличает старую переписку от написанного, пока устройство входило в чат. Сборки до 0.26.1
    // его не записывали: у них оно считается с первого запуска новой
    this.here = await this.db.get('here')
    if (this.here === null) await this._put('here', (this.here = Date.now()))
    await this.profiles.open()
    await this.pins.open()
    await this.levels.open()
    await this.tabs.open()
    await this.guests.open()

    this.wakeup = new Wakeup()
    this.swarm = new Hyperswarm(this.bootstrap ? { bootstrap: this.bootstrap } : {})
    this.swarm.on('connection', (connection, info) => this._connected(connection, info))
    const { dht } = this.swarm
    let online = dht.online
    dht.on('network-change', () => (this.turn = 0))
    dht.on('network-update', () => {
      if (dht.online && !online) this.turn = 0
      online = dht.online
    })
    dht.on('wakeup', () => this._awoke())

    await this.keyring.open(this.paired)

    const saved = (await this.db.range({ gte: 'chat/', lt: 'chat0' })).map(({ value }) => new Chat(this, value))
    // Одна база может числиться за двумя чатами: так выходит после возврата на прежнюю сборку. Достаётся она тому,
    // у кого первая, а чаты сводит unite
    for (const chat of saved) this.claim(chat.record.key, chat)
    for (const chat of saved) {
      if (!(await this.opens(chat))) continue
      this.chats.set(chat.id, chat)
      this.announce(chat)
    }
    await this.groups.open()
    await this.erased.open()

    // Сводить устройство с личной базой можно, только когда открыты все чаты с диска:
    // иначе чат, который ещё не успел открыться, был бы принят за новый и открыт второй раз
    this.loaded = true
    // Личная база бывает здесь не вся: устройство догнало её разом, и связь тут же пропала. Чтение тогда ждёт другого
    // своего устройства, а ждать можно долго. Чаты лежат на диске, и запуск из-за неё не стоит: сверка закончится, когда
    // данные придут
    await within(this.reconcile(), START_WAIT)
    await this.unite()
    this.groups.review()
    this.guests.start()
    await this.saved.start()
    await this.reminders.start()
    this.timer = setInterval(() => this.reconcile().catch(() => {}), this.tick)
    this.seeker = setInterval(() => this._seek(), this.seek)

    if (this.updateOptions !== null) {
      // apk — это телефон: обновление там — файл для Android, а не папка
      const Kind = this.updateOptions.apk === undefined ? Updates : ApkUpdates
      this.updates = new Kind({
        ...this.updateOptions,
        store: this.store,
        swarm: this.swarm,
        onchange: (state) => this.emit('update', state)
      })
      await this.updates.open()
    }
  }

  // Новое соединение. Нашлось только ради обновлений — на нём одни журналы выпусков (core/updates.js): на том конце
  // может быть кто угодно. Если то же устройство найдётся и по нашему чату, дальше всё как с остальными
  _connected(connection, info) {
    connection.on('error', () => {})
    this.links.set(connection, info)
    const service = () => this.updates !== null && this.updates.isService(info)
    const welcome = () => {
      if (service()) return
      info.off('topic', welcome)
      // Звонки и ключи чатов называют себя только тем, кто знает ключ базы. Остальное — после знакомства (meet)
      this.strangers.add(connection)
      this.calls.addConnection(connection)
      this.keyring.handover.addConnection(connection)
      this.handover.addConnection(connection)
      this.guests.handover.addConnection(connection)
    }
    connection.on('close', () => {
      info.off('topic', welcome)
      this.links.delete(connection)
      this.emit('peers', this.peers())
    })
    info.on('topic', welcome)
    if (service()) this.updates.serve(connection)
    welcome()
    this.emit('peers', this.peers())
  }

  // Ищет ещё раз тех, кто не нашёлся (когда — у SEEK)
  _seek() {
    const everyone = SEEK_TURNS.includes(++this.turn)
    const met = new Set([...this.links.values()].flatMap((info) => info.topics.map(hex)))
    const seek = ({ base, openedAt }, waiting) => {
      if (met.has(hex(base.discoveryKey)) || !(everyone || (waiting && Date.now() - openedAt < SEEK_FOR))) return
      const discovery = this.swarm.status(base.discoveryKey)
      if (discovery !== null) discovery.refresh().catch(() => {})
    }
    seek(this.keyring, !this.keyring.base.writable)
    for (const chat of this.chats.values()) {
      const waiting = chat.state === 'waiting' || chat.state === 'joining'
      for (const part of chat.parts.values()) seek(part, waiting)
    }
  }

  // Kot спал вместе с телефоном или ноутбуком: сеть узнаёт об этом по часам, если сон был дольше 15 секунд. Собеседники
  // за это время связь разорвали, трижды не дозвонились и больше не ищут. А здесь прежние соединения числятся живыми,
  // и пока числятся, никого не ищем и мы: написанное за время сна могло прийти через десять минут. Поэтому просим
  // каждое соединение откликнуться, молчащие закрываем и ищем всех, кого нет, как после запуска. Если Kot не спал,
  // а просто перевели часы, откликнутся все, и ничего не изменится
  _awoke() {
    clearTimeout(this.waking)
    if (this.closed) return
    const links = [...this.links.keys()]
    const heard = () => links.map(({ rawStream }) => rawStream.packetsReceived)
    const later = (ms, step) => (this.waking = setTimeout(step, ms))
    // Пришедшее до разрыва система придержала и отдаёт сейчас: это не отклик
    later(WAKE_SETTLE, () => {
      const before = heard()
      for (const link of links) link.sendKeepAlive()
      later(WAKE_ANSWER, () => {
        const after = heard()
        links.forEach((link, i) => {
          if (after[i] === before[i]) link.destroy()
        })
        // Пока соединение закрывается, найденный собеседник ещё считается подключённым
        later(WAKE_CLOSE, () => {
          this.turn = 0
          this._seek()
        })
      })
    })
  }

  // На том конце знают ключ одной из наших баз: теперь можно обмениваться журналами. Одно соединение обслуживает
  // личную базу и все общие с этим устройством чаты. Репликации хранилища мало: о новых журналах базы (например,
  // журнале входящего устройства) другая сторона узнаёт по протоколу пробуждения. Без него вход устройства до
  // создателя чата не доходит — проверено опытом
  meet(connection) {
    if (this.closed || !this.strangers.meet(connection, this)) return
    this.emit('peers', this.peers())
  }

  // Открывает чат или группу с диска. Если открыть не вышло, Kot запускается без них: один испорченный чат не должен
  // отнимать остальные. Ключи остаются за ним, второй раз его базу никто не откроет, а следующий запуск попробует снова
  async opens(chat) {
    try {
      await chat.open()
      return true
    } catch (err) {
      if (this.closed) throw err
      this.emit('warning', chat.word + ' ' + chat.id + ' не открывается: ' + err.message)
      await chat.close().catch(() => {})
      return false
    }
  }

  // Обновление приложения: пропустить версию (null — передумать) и посмотреть, нет ли новой, прямо сейчас.
  // Без обновлений (приложение запущено из проекта) ничего не делают
  async skipUpdate(version) {
    if (this.updates !== null) await this.updates.skip(version === null ? null : String(version))
  }

  async checkUpdate() {
    if (this.updates !== null) await this.updates.look()
  }

  // Только на телефоне (core/apkupdates.js): качать и по мобильной сети; готовый файл; собрать его заново
  async fetchUpdate() {
    if (this.updates !== null) await this.updates.fetch()
  }

  updateFile() {
    return this.updates === null ? null : this.updates.file()
  }

  async redoUpdate() {
    if (this.updates !== null) await this.updates.redo()
  }

  // Нынешняя личная база
  get account() {
    return this.keyring.base
  }

  // Чаты на двоих, без групп
  get twosomes() {
    return [...this.chats.values()].filter((chat) => !chat.group)
  }

  async _put(key, value) {
    const batch = this.db.batch()
    batch.put(key, value)
    await batch.flush()
  }

  // ------------------------------------------------------------------ личная база

  // Сводит устройство с личной базой: вход, имя, отметка «я в сети», чаты, отзывы.
  // Вызовы идут по очереди; пришедшее во время прохода изменение даёт ещё один проход
  reconcile() {
    if (!this.loaded) return Promise.resolve()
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
      try {
        await this.keyring.locked(() => this._reconcile())
        this.keyring.review()
      } catch (err) {
        if (!this.closed) this.emit('warning', 'личная база: ' + err.message)
      }
    } while (this.again)
  }

  async _reconcile() {
    if (this.closed) return
    await this.keyring.advance()
    let acc = this.account
    const mine = this.deviceKey
    const now = this.now()
    let snap = await account.read(acc)

    // 1. Вход в личную базу по справке, как в чат. Нужен только подключённому устройству
    const joined = snap.devices.some((d) => d.key === hex(acc.local.key))
    const entering = !joined && !acc.writable && snap.ready && !this.keyring.moving && !this.keyring.told
    if (entering && Date.now() - this.joinAt >= JOIN_RETRY) {
      this.joinAt = Date.now()
      await account.join(acc, this.device)
      snap = await account.read(acc)
    }

    // 2. Отозвано ли это устройство: в личной базе или в любом из чатов
    const here = this.keyring.told ? 'revoked' : stateOf(snap, mine)
    // Группам здесь не верим: запись в них могло сделать и украденное устройство, а касается она только группы
    const states = this.twosomes.map((chat) => chat.revoked)
    let revoked = null
    if (here === 'revoked' || states.includes('done')) revoked = 'done'
    else if (here === 'revoking' || states.includes('pending')) revoked = 'pending'
    const changed = revoked !== this.revoked
    this.revoked = revoked
    const active = revoked === null

    // Отзыв записан в самой базе: так его делали сборки до 0.4.0. Ключ отозванное устройство знает,
    // поэтому базу меняем сейчас. Спросить, кого оно подключило, некого: остальные остаются своими
    if (active && acc.writable && !this.keyring.moving && this.keyring.exposed(snap)) {
      await this.keyring.revoke(snap, [])
      acc = this.account
      snap = this.snapshot
    }
    this.snapshot = snap

    // Своё имя в личной базе изменилось или прочитано впервые: каждый чат сверяет его со своим
    const nameMark = snap.profile === null ? '' : snap.profile.ts + ':' + snap.profile.name
    if (nameMark !== this.nameMark) {
      this.nameMark = nameMark
      for (const chat of this.chats.values()) chat.refresh().catch(() => {})
    }

    // 3. Устройство само долго молчало: его сведения о других устарели. Пока оно не побыло
    //    в сети, о чужом молчании не напоминаем, иначе человек отзовёт живое устройство
    const seen = snap.seen.has(mine) ? snap.seen.get(mine) : null
    if (this.quietUntil === null && joined) {
      this.quietUntil = seen !== null && now - seen > this.silentAfter ? now + this.seenInterval : 0
    }

    // Пока ключ меняется, в прежнюю базу не пишем: её читает и отозванное устройство
    if (acc.writable && active && !this.keyring.moving) {
      // 4. Имя и отметка «я в сети»
      if (!snap.names.has(mine)) await acc.append(account.ops.name(this.deviceName))
      if (seen === null || now - seen >= this.seenInterval) await acc.append(account.ops.seen(now))

      // 5. Базы чатов этого устройства, которых в личной базе ещё нет: после смены ключа у чата их несколько
      const known = new Set(snap.chats.map((c) => c.key))
      for (const chat of this.twosomes) {
        const createdAt = this._createdAt(chat, snap)
        for (const { key, encryptionKey } of chat.attached) {
          if (known.has(key)) continue
          known.add(key)
          await acc.append(account.ops.chat({ key: unhex(key), encryptionKey: unhex(encryptionKey), createdAt }))
        }
      }
    }

    if (active) {
      // 6. Чаты из личной базы, которых нет на этом устройстве: открываем и входим по справке
      for (const record of snap.chats) {
        if (!this.owners.has(record.key)) await this._exclusive(() => this._adopt(record, snap))
      }
    }

    // 7. Изменилось, кто отозван и какие ключи он знает: каждый чат дописывает в себя отзыв и меняет свой ключ
    const trustMark = JSON.stringify([[...account.goneOf(snap).keys()], [...account.knownOf(snap)], snap.chats.map((c) => [c.key, c.by, c.leaked])])
    if (trustMark !== this.trustMark) {
      this.trustMark = trustMark
      for (const chat of this.chats.values()) chat.refresh().catch(() => {})
    }

    // 8. Изменилось ли то, что показывает экран «Мои устройства»
    const silent = this._silent(snap, now)
    const signature = JSON.stringify([
      revoked,
      snap.ready,
      this.keyring.moving,
      now < this.quietUntil,
      [...snap.own].map(([device, d]) => [device, d.state]),
      [...snap.names],
      [...snap.seen],
      silent,
      snap.profile === null ? '' : snap.profile.name
    ])
    if (signature !== this.signature) {
      this.signature = signature
      this.emit('devices')
    }
    // 9. Подписи собеседников стоят в списке чатов
    const contactsMark = JSON.stringify([...snap.contacts].map(([identity, record]) => [identity, record.name]))
    const relabeled = contactsMark !== this.contactsMark
    this.contactsMark = contactsMark
    if (changed || relabeled) this.emit('chats')
  }

  // Какие свои устройства давно молчат (ключи устройств)
  _silent(snap, now) {
    if (this.quietUntil === null || now < this.quietUntil) return []
    const out = []
    for (const device of account.knownOf(snap)) {
      if (device === this.deviceKey) continue
      const seen = snap.seen.has(device) ? snap.seen.get(device) : null
      if (seen !== null && now - seen > this.silentAfter) out.push(device)
    }
    return out
  }

  // Личная база сменилась на другую: всё прочитанное из прежней читаем заново
  moved(snap) {
    this.snapshot = snap
    this.signature = ''
    this.nameMark = null
    this.reconcile().catch(() => {})
  }

  // Содержимое личной базы сейчас. Пока его читают, база может смениться, и прежняя закроется
  async _readAccount() {
    for (;;) {
      const acc = this.account
      try {
        return await account.read(acc)
      } catch (err) {
        if (this.closed || acc === this.account) throw err
      }
    }
  }

  // Действия, меняющие список чатов, идут по одному: иначе один и тот же чат,
  // пришедший сразу и по приглашению, и из личной базы, открылся бы дважды
  _exclusive(fn) {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => {})
    return run
  }

  // Занимает базу за чатом. false — она уже у другого
  claim(key, chat) {
    const owner = this.owners.get(key)
    if (owner === undefined) this.owners.set(key, chat)
    return owner === undefined || owner === chat
  }

  free(key, chat) {
    if (this.owners.get(key) === chat) this.owners.delete(key)
  }

  // Открытый чат, у которого есть база с таким ключом
  _byKey(key) {
    const chat = this.owners.get(key)
    return chat !== undefined && this.chats.has(chat.id) && chat.parts.has(key) ? chat : null
  }

  // База чата, о которой устройство узнало из личной базы. Это или новый чат, или прежний со сменившимся
  // ключом: у всех баз одного чата в личной базе стоит одно и то же createdAt. Это только подсказка,
  // а проверяет её сам чат (_settle в core/conversation.js)
  async _adopt(record, snap) {
    if (this.closed || this.owners.has(record.key)) return
    for (const chat of this.twosomes) {
      if (chat.unfit.has(record.key) || this._createdAt(chat, snap) !== record.createdAt) continue
      return chat.consider(record, { own: true })
    }
    await this._adoptNew(record)
  }

  async _adoptNew({ key, encryptionKey, createdAt }) {
    // adopted: чат уже был у человека на другом устройстве, и прежнюю переписку он читал там
    const record = { id: hex(crypto.randomBytes(8)), key, encryptionKey, createdAt, adopted: true }
    const chat = new Chat(this, record, { fresh: true })
    await chat.open()
    await this._save(chat)
  }

  // Когда создан чат, по личной базе; если её записи о нём ещё нет — по этому устройству
  _createdAt(chat, snap) {
    const record = snap.chats.find((c) => chat.parts.has(c.key))
    return record === undefined ? chat.record.createdAt : record.createdAt
  }

  // ------------------------------------------------------------------ смена ключа чатов

  // У чата появилась база: по ней нужны каналы, а остальные свои устройства узнают о ней из личной базы
  announce(chat) {
    if (!this.chats.has(chat.id)) return // чат ещё открывается, см. _save
    this.calls.addChat(chat)
    this.handover.refresh()
    this.reconcile().catch(() => {})
  }

  // Кто из отозванных знает ключ базы по записям личной базы
  leakedKey(key) {
    const record = this._record(key)
    return record === undefined ? [] : record.leaked || []
  }

  // Какое устройство записало базу чата в нынешнюю личную базу
  recordedBy(key) {
    const record = this._record(key)
    return record === undefined ? null : record.by
  }

  _record(key) {
    return this.snapshot === null ? undefined : this.snapshot.chats.find((c) => c.key === key)
  }

  // Меняет ключ чата сам, без человека
  rekeyInTurn(chat) {
    this.rekeys = this.rekeys.then(() => chat.rekey()).catch((err) => {
      if (!this.closed) this.emit('warning', 'смена ключа чата ' + chat.id + ': ' + err.message)
    })
    return this.rekeys
  }

  // Меняет ключ чата по просьбе человека: например, приглашение попало к постороннему
  async rekeyChat(id) {
    const chat = this._twosome(id)
    this.refuse(chat)
    await chat.rekey({ manual: true })
  }

  _met(link) {
    this.review(link)
    this.profiles.soon()
  }

  // Что сказать этому устройству, могло измениться
  review(link) {
    const chat = this._byKey(link.key)
    if (chat !== null) chat.review()
    this.groups.review()
  }

  // Сообщать о прочтении включили или выключили (core/reads.js): ✓✓ и списки «Прочитали» в окне уже другие,
  // и собеседникам, которые на связи, есть что сказать
  readsSwitched() {
    for (const chat of this.chats.values()) {
      chat.review()
      this.emit('feed', { id: chat.id, added: 0, removed: 0, fixed: 0, noted: 0 })
    }
  }

  // Верит ли чат этому устройству собеседника: оно его, принято и не отозвано
  _trustedPeer(link) {
    if (link.device === null) return false
    const chat = this._byKey(link.key)
    if (chat === null) return false
    return chat.group ? chat._trusts(link) : chat._knows(link)
  }

  _offered(link, message) {
    if (PROFILE_TALK.has(message.type)) {
      if (this._trustedPeer(link)) this.profiles.heard(link, message, false)
      // Профиль пришёл раньше, чем мы признали устройство (в группе это бывает сразу после входа). Второй раз
      // то же самое не скажут: держим последний и разберём, когда признаем (core/profiles.js, review)
      else if (message.type === 'profile' && link.keeps) link.profileLater = message
      return
    }
    if (message.type === 'keys' && Array.isArray(message.bases)) {
      link.offer = message.bases
        .slice(0, MAX_OFFER)
        .filter((b) => b && isKey(b.key) && isKey(b.encryptionKey))
        .map(({ key, encryptionKey }) => ({ key, encryptionKey }))
    } else if (message.type === 'got' && message.logs !== null && typeof message.logs === 'object') {
      link.got = message.logs
    } else if (message.type === 'read' && message.marks !== null && typeof message.marks === 'object') {
      link.read = message.marks
    } else if (GROUP_TALK.has(message.type)) {
      // Приглашение и его отзыв — об одном: последнее сказанное заменяет прежнее
      if (!isKey(message.group)) return
      link.keep(GROUP_TALK.get(message.type) + message.group, message)
    } else {
      return
    }
    this._met(link)
  }

  // Предложенная база оказалась отдельным чатом
  separate(chat, part) {
    return this._exclusive(async () => {
      if (this.closed || !(await chat.release(part))) return
      const { key, encryptionKey } = part
      const record = this._record(key)
      await this._adoptNew({ key, encryptionKey, createdAt: record === undefined ? Date.now() : record.createdAt })
    })
  }

  // Сводит вместе чаты, которые на самом деле один: прежняя сборка, получив приглашение в новую базу чата,
  // открывала её как отдельный чат. То же бывает, если человек принял такое приглашение сам
  unite() {
    return this._exclusive(async () => {
      for (let pair = this._twins(); pair !== null && !this.closed; pair = this._twins()) {
        const [older, newer] = pair
        this.calls.moveChat(newer, older)
        this.chats.delete(newer.id)
        for (const [id, now] of this.united) if (now === newer.id) this.united.set(id, older.id)
        this.united.set(newer.id, older.id)
        await older.absorb(newer)
        this.announce(older)
        this.emit('chats')
      }
    })
  }

  // Два чата, которые на самом деле один: у них один и тот же человек и база одного продолжает базу другого.
  // Если таких чатов больше двух, сперва сводим самые ранние: прочитанное в них ложится в ленту по порядку слияния
  _twins() {
    // Сколько баз было до последней базы чата
    const age = (chat) => Math.max(...chat.attached.map((part) => (part.origin === null ? 0 : part.origin.after.length)), 0)
    const list = this.twosomes.sort((x, y) => age(x) - age(y))
    for (const older of list) {
      for (const newer of list) {
        if (older === newer) continue
        // Базу второго этот чат уже считал своей
        if ([...newer.parts.keys()].some((key) => older.strayed.has(key))) return [older, newer]
        if (older.peer === null || older.peer !== newer.peer || !older.member || !newer.member) continue
        if (newer.attached.some((part) => part.origin !== null && part.origin.after.some((key) => older.parts.has(key)))) return [older, newer]
      }
    }
    return null
  }

  // ------------------------------------------------------------------ профиль и устройства

  profile() {
    const names = this.snapshot === null ? null : this.snapshot.names
    return {
      address: encodeAddress(this.identityPublicKey),
      identity: this.identity,
      device: this.deviceKey,
      // Как человек называет себя перед собеседниками; пусто — никак
      name: this.snapshot !== null && this.snapshot.profile !== null ? this.snapshot.profile.name : '',
      deviceName: names !== null && names.has(this.deviceKey) ? names.get(this.deviceKey) : this.deviceName,
      // Получена ли личная база. У подключённого устройства её нет, пока оно не встретилось в сети
      // с другим своим устройством: до этого оно не знает ни чатов, ни списка устройств
      accountReady: this.snapshot !== null && this.snapshot.ready,
      // Это устройство отозвано: 'pending' — отзыв ещё подтверждается, 'done' — подтверждён
      revoked: this.revoked,
      // О себе, состояние, аватарка и показывать ли собеседникам время (core/profiles.js)
      ...this.profiles.me()
    }
  }

  peers() {
    const service = (info) => this.updates !== null && this.updates.isService(info)
    return { count: [...this.links].filter(([connection, info]) => !service(info) && !this.strangers.has(connection)).length }
  }

  // Устройства этой личности для экрана «Мои устройства».
  // У каждого: имя, когда отмечалось в сети, молчит ли давно, и состояние в личной базе
  // и в каждом чате (см. stateOf в core/conversation.js). При отзыве ключ меняется у личной базы сразу,
  // а у каждого чата в своё время, поэтому и состояние у каждого своё.
  //   account  состояние в личной базе. waiting — ключ сменился, а устройство нового ещё не получило
  //   revoke   null — устройство не отзывали; 'pending' — новое в каком-то из чатов оно ещё может прочесть:
  //            ключ там не сменён или собеседник нового ещё не получил; 'done' — не может нигде
  //   via      через кого подключено: ключи устройств от первого до того, что выдало справку;
  //            null — неизвестно. При отзыве окно спрашивает о тех, кого подключило отзываемое
  async listDevices() {
    const now = this.now()
    // Если личная база пришла не вся (ready), чтение ждёт другого своего устройства, а с этим ответом окно ждёт и профиль.
    // Тогда отдаём прочитанное раньше, а не читали ни разу — пустой список
    const snap = (await within(this._readAccount(), READ_WAIT)) || this.snapshot
    const silent = new Set(snap === null ? [] : this._silent(snap, now))

    const out = []
    for (const [device, { chain }] of snap === null ? [] : snap.own) {
      const here = device === this.deviceKey && this.keyring.told ? 'revoked' : stateOf(snap, device)
      // Группа, в которой человек уже не состоит, ключ сменила без него: говорить о ней нечего
      const chats = [...this.chats.values()].filter((chat) => !chat.group || chat.member).map((chat) => ({
        id: chat.id,
        group: chat.group === true,
        peer: chat.group ? null : chat.address,
        // Имя собеседника: подпись, а без неё — как он называет себя; пусто — имени нет. У группы — её название
        name: chat.group ? chat.title : this._contactName(chat.peer) || chat.peerName,
        state: chat.stateOf(device)
      }))
      let revoke = null
      if (here === 'revoking' || here === 'revoked') {
        const done = here === 'revoked' && chats.every((c) => c.state === 'revoked' || c.state === 'absent')
        revoke = done ? 'done' : 'pending'
      }
      const seen = snap.seen.has(device) ? Math.min(snap.seen.get(device), now) : null
      out.push({
        device,
        name: snap.names.has(device) ? snap.names.get(device) : t('Без имени'),
        current: device === this.deviceKey,
        seen,
        silent: silent.has(device),
        account: here,
        via: chain === null ? null : chain.filter((key) => key !== device),
        chats,
        revoke
      })
    }
    out.sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name) || a.device.localeCompare(b.device))
    return {
      // Личная база ещё не получена от другого своего устройства: список пуст не потому, что устройств нет
      accountReady: snap !== null && snap.ready,
      silentAfter: this.silentAfter,
      // Это устройство само долго молчало и ещё не успело узнать новости: напоминания придержаны
      quiet: this.quietUntil !== null && now < this.quietUntil,
      // Ключ списка сменился, а новый список ещё не получен: этот прежний, и менять его нельзя
      moving: this.keyring.moving,
      devices: out
    }
  }

  // Ответ на запрос нового устройства: справка для него и ключи личной базы (core/identity.js)
  attestDevice(request) {
    if (this.revoked !== null) throw new Error(t('Это устройство отозвано: подключать с него другие нельзя'))
    if (this.keyring.moving) throw new Error(t('Ключ списка ваших устройств сменился, а новый список ещё не получен: подключить другое устройство пока нельзя'))
    // Меняли ли ключ базы, видно только из неё самой, а сказать об этом новому устройству нужно (core/codec.js)
    if (this.snapshot === null || !this.snapshot.ready) throw new Error(t('Списка ваших устройств здесь ещё нет: подключить другое устройство пока нельзя'))
    const { key, encryptionKey } = this.keyring.record
    const renewed = this.snapshot.version !== 1
    return attestPairing(this.device, request, { key: unhex(key), encryptionKey: unhex(encryptionKey), renewed })
  }

  // Отзывает другое своё устройство. Личная база меняется на новую, ключа которой у него нет
  // (core/keyring.js), в каждый чат дописывается отзыв, а ключи чатов меняются следом, по одному.
  // Этого вызов не ждёт: за чатами следят по listDevices.
  //
  // Устройства, которые подключило отзываемое, тоже под вопросом: вор мог подключить им своё. Кто из них свой,
  // знает только человек:
  //   own      подтвердил как свои: остаются
  //   others   не подтвердил: отзываются вместе с первым
  async revokeDevice(device, { own = [], others = [] } = {}) {
    if (this.revoked !== null) throw new Error(t('Это устройство отозвано: отзывать с него другие нельзя'))
    if (device === this.deviceKey) throw new Error(t('Устройство, с которого вы работаете, отозвать пока нельзя'))
    await this.keyring.write(async (acc) => {
      const snap = await account.read(acc)
      const target = snap.own.get(device)
      if (target === undefined) throw new Error(t('Такого устройства нет'))
      if (target.keep !== null) return // уже отозвано
      const asked = this.keyring.dependents(snap, device)
      if (asked.some((key) => !own.includes(key) && !others.includes(key))) {
        throw new Error(t('Через это устройство подключены и другие: отметьте среди них свои'))
      }
      await this.keyring.revoke(snap, [device, ...asked.filter((key) => !own.includes(key))])
    })
    await this.reconcile()
    await this._refreshChats()
  }

  _refreshChats() {
    return Promise.all([...this.chats.values()].map((chat) => chat.refresh().catch(() => {})))
  }

  async renameDevice(name) {
    const clean = String(name || '').trim()
    if (clean.length === 0) throw new Error(t('Пустое имя'))
    if (clean.length > account.MAX_NAME) throw new Error(t('Имя длиннее {maxName} знаков', { maxName: account.MAX_NAME }))
    await this.keyring.write((acc) => acc.append(account.ops.name(clean)))
    await this.reconcile()
  }

  // ------------------------------------------------------------------ имена людей

  // Подпись, которую человек дал собеседнику (личность, hex); пусто — подписи нет
  _contactName(identity) {
    if (identity === null || this.snapshot === null) return ''
    const record = this.snapshot.contacts.get(identity)
    return record === undefined ? '' : record.name
  }

  // Набранное человеком имя в том виде, в каком оно ляжет в базу. Пустое значит «снять имя»
  _name(name) {
    const clean = cleanName(name)
    if (clean.length > MAX_NAME) throw new Error(t('Имя длиннее {maxName} знаков', { maxName: MAX_NAME }))
    if (clean !== '' && !isName(clean)) throw new Error(t('В имени есть знаки, которые в именах не допускаются'))
    return clean
  }

  // Время новой записи имени: позже прежней (latest — её время), даже если часы этого устройства отстают
  _nameTime(latest) {
    return Math.max(this.now(), latest + 1)
  }

  // Как человек называет себя. Имя ложится в личную базу, а оттуда его устройства дописывают его
  // в каждый чат: там его видит собеседник. Пустое имя снимает прежнее
  async setName(name) {
    const clean = this._name(name)
    const written = await this.keyring.write(async (acc) => {
      const old = await readOne(acc, 'profile')
      if (old === null ? clean === '' : old.value.name === clean) return false
      // Прежнее имя могло прийти и через чат, от своего устройства, с которым это давно не было на связи:
      // новая запись должна быть позже всего, что это устройство видело
      let latest = old === null ? 0 : old.value.ts
      for (const { base } of [...this.chats.values()].flatMap((chat) => chat.attached)) {
        const here = await readOne(base, 'profile/' + this.identity)
        if (here !== null && here.value.ts > latest) latest = here.value.ts
      }
      await acc.append(account.ops.profile(clean, this._nameTime(latest)))
      return true
    })
    if (!written) return
    await this.reconcile()
    // К возврату имя уже дописано в чаты, куда это устройство может писать
    await this._refreshChats()
  }

  // Подпись собеседника по его адресу. Лежит в личной базе: её видят только свои устройства,
  // собеседник о ней не узнаёт. Пустая подпись снимает прежнюю
  async renameContact(address, name) {
    const peer = decodeAddress(address)
    if (b4a.equals(peer, this.identityPublicKey)) throw new Error(t('Это ваш собственный адрес: своё имя задаётся отдельно'))
    const clean = this._name(name)
    const written = await this.keyring.write(async (acc) => {
      const old = await readOne(acc, 'contact/' + hex(peer))
      if (old === null ? clean === '' : old.value.name === clean) return false
      await acc.append(account.ops.contact(peer, clean, this._nameTime(old === null ? 0 : old.value.ts)))
      return true
    })
    if (written) await this.reconcile()
  }

  // ------------------------------------------------------------------ чаты

  // Чаты и группы. Сверху закреплённые, последний закреплённый первым (core/pins.js), под ними — те, где что-то
  // происходило последним. У чата на двоих group — null. pinned — когда чат закрепили; null — не закреплён.
  // Выше всех — «Сохранённые» (core/saved.js); второй, пустой такой же чат в список не попадает.
  // notify — о чём уведомлять: 'all', 'mentions' или 'none' (core/levels.js). При таком выборе waits — сколько
  // непрочитанных зовут человека, news — последнее сообщение, о котором стоит сказать, или null.
  // key — ключ чата, один на всех своих устройствах (им чаты названы в своих вкладках); null — собеседник неизвестен
  async listChats() {
    const list = this.groups.waiting()
    for (const chat of [...this.chats.values()]) {
      if (chat.group && (await this.saved.spare(chat))) continue
      list.push(await chat.info())
    }
    for (const info of list) {
      info.key = this._pinKey(info)
      info.pinned = this.pins.at(info.key)
      info.notify = this.levels.of(info.key)
      info.waits = waits(info)
      info.news = newsOf(info)
    }
    const activity = (c) => Math.max(c.last ? moment(c.last) : c.createdAt, c.group === null ? 0 : c.group.askedAt || 0)
    const saved = (c) => (c.group !== null && c.group.saved ? 1 : 0)
    // Если их всё же два, верный — созданный раньше (core/saved.js)
    const elder = (a, b) => (saved(a) + saved(b) === 2 ? a.createdAt - b.createdAt || (a.key < b.key ? -1 : 1) : 0)
    return list.sort((a, b) => saved(b) - saved(a) || elder(a, b) || (b.pinned || 0) - (a.pinned || 0) || activity(b) - activity(a))
  }

  // Ключ чата для закрепления, один на всех своих устройствах (core/pins.js). null — собеседник ещё неизвестен
  _pinKey(info) {
    if (info.group !== null) return 'g' + info.group.key
    return info.peer === null ? null : 'p' + hex(decodeAddress(info.peer))
  }

  // Закрепить чат сверху списка (on) или открепить. Отметка дойдёт до всех своих устройств
  async pinChat(id, on) {
    await this.pins.set(await this._keyOf(id), on === true)
  }

  // О чём уведомлять в этом чате (core/levels.js): 'all', 'mentions' или 'none'. Выбор дойдёт до всех своих устройств
  async notifyChat(id, level) {
    await this.levels.set(await this._keyOf(id), level)
  }

  async _keyOf(id) {
    const info = (await this.listChats()).find((chat) => chat.id === id || (chat.formerly || []).includes(id))
    if (info === undefined) throw new Error(t('Такого чата нет'))
    return this._pinKey(info)
  }

  // Свои вкладки над списком чатов (core/tabs.js)
  listTabs() {
    return this.tabs.list()
  }

  saveTab(tab) {
    return this.tabs.save(tab)
  }

  removeTab(id) {
    return this.tabs.remove(id)
  }

  arrangeTabs(layout) {
    return this.tabs.arrange(layout)
  }

  // Создаёт чат на двоих с владельцем адреса и возвращает приглашение для него.
  // Если чат с этим человеком уже есть, возвращает его
  createChat(address) {
    return this._exclusive(async () => {
      const peer = decodeAddress(address)
      if (b4a.equals(peer, this.identityPublicKey)) throw new Error(t('Это ваш собственный адрес'))
      if (this.revoked !== null) throw new Error(t('Это устройство отозвано: создавать чаты с него нельзя'))

      for (const chat of this.chats.values()) {
        if (chat.peer === hex(peer)) return { id: chat.id, invite: chat.invite, existing: true }
      }

      const record = { id: hex(crypto.randomBytes(8)), key: null, encryptionKey: hex(crypto.randomBytes(32)), createdAt: Date.now() }
      const chat = new Chat(this, record, { fresh: true })
      await chat.open(peer)
      await this._save(chat)
      return { id: chat.id, invite: chat.invite, existing: false }
    })
  }

  // Приглашение, которое вставил человек. В чат — входим сразу; в Kot — просим хозяина о чате (core/guests.js),
  // и тогда id — null, пока он не согласится
  async acceptInvite(invite) {
    const asked = decodeInvite(invite)
    if (!asked.open) return this.enter(asked)
    if (this.revoked !== null) throw new Error(t('Это устройство отозвано: входить в чаты с него нельзя'))
    return this.guests.ask(asked)
  }

  // Открывает чужой чат по приглашению. Устройство войдёт в него само,
  // когда получит данные чата от создателя
  enter({ key, encryptionKey }) {
    return this._exclusive(async () => {
      if (this.revoked !== null) throw new Error(t('Это устройство отозвано: входить в чаты с него нельзя'))
      const existing = this.owners.get(hex(key))
      if (existing !== undefined) return { id: existing.id, existing: true }

      const record = { id: hex(crypto.randomBytes(8)), key: hex(key), encryptionKey: hex(encryptionKey), createdAt: Date.now() }
      const chat = new Chat(this, record, { fresh: true })
      await chat.open()
      await this._save(chat)
      return { id: chat.id, existing: false }
    })
  }

  async _save(chat) {
    await this._put('chat/' + chat.id, chat.record)
    this.chats.set(chat.id, chat)
    this.announce(chat)
    await chat.refresh()
    this.emit('chats')
  }

  _chat(id) {
    const chat = this.chats.get(this.united.get(id) || id)
    if (!chat) throw new Error(t('Такого чата нет'))
    return chat
  }

  getInvite(id) {
    return this._twosome(id).invite
  }

  // Чат на двоих: то, чего с группой делать нельзя
  _twosome(id) {
    const chat = this._chat(id)
    if (chat.group) throw new Error(t('Это группа, а не чат на двоих'))
    return chat
  }

  // Принято ли это устройство в чат; если нет — ошибка с объяснением
  refuse(chat) {
    if (this.revoked !== null || chat.revoked !== null) {
      throw new Error(t('Это устройство отозвано: писать с него нельзя'))
    }
    if (chat.refusal !== null) throw new Error(chat.refusal)
  }

  // reply — место в ленте сообщения, на которое это ответ; null — не ответ.
  // preview — превью ссылки из текста: { url, title, text, image } (core/preview.js); null — без него. Негодное превью
  // отправке не мешает: сообщение уходит без него.
  // calls — зовёт ли текст людей. false — у бота (bot/), который пересказывает чужое: «@all» в нём — просто слово
  async send(id, text, { reply = null, preview = null, calls = true } = {}) {
    const chat = this._chat(id)
    const clean = String(text || '').trim()
    if (clean.length === 0) throw new Error(t('Пустое сообщение'))
    if (clean.length > MAX_TEXT) throw new Error(t('Сообщение длиннее {maxText} знаков', { maxText: MAX_TEXT }))
    this.refuse(chat)
    const seen = preview === null ? null : previewRef(preview, clean)
    const note = await this._note(chat, clean, reply, seen === null ? null : notes.linked(clean, seen), calls)
    if (note === null) await chat.send(clean, Date.now())
    else await chat.send(note.text, Date.now(), null, seen === null ? note.fields : { ...note.fields, preview: seen })
  }

  // Чем записать текст или подпись: ответом (reply — место сообщения), записью own своего вида или упоминанием.
  // null — обычным сообщением. Кого текст зовёт, ядро находит само (core/mentions.js)
  async _note(chat, text, reply, own = null, calls = true) {
    const mentions = calls ? this._calls(chat, text) : []
    const note = reply === null ? own : notes.reply(await this._message(chat, reply), text)
    return note !== null ? notes.calling(note, mentions) : mentions.length > 0 ? notes.mentioned(text, mentions) : null
  }

  // Кого зовёт текст; упоминания бывают только в группе
  _calls(chat, text) {
    return chat.group ? chat.mentionsIn(text) : []
  }

  // Картинка превью ссылки у сообщения на месте pos: JPEG строкой base64; null — её нет
  async readPreview(id, pos) {
    const chat = this._chat(id)
    const entry = await this._message(chat, pos)
    return entry.preview === undefined || entry.preview.image === null ? null : chat.feed.previewImage(pos)
  }

  // Сообщение ленты, к которому относится ответ или заметка: каким его видит этот человек.
  // Событие группы, убранное и отсутствующее — отказ
  async _message(chat, pos) {
    const raw = Number.isSafeInteger(pos) ? await chat.feed.entry(pos) : null
    const entry = raw === null ? null : await chat.feed.dress(raw, this.identity)
    if (entry === null || entry.event !== undefined) throw new Error(t('Такого сообщения в ленте нет'))
    if (entry.pending !== undefined) throw new Error(t('Это сообщение ещё не загрузилось'))
    return entry
  }

  // Исправляет своё сообщение на месте pos. У картинки текст — подпись, её можно и убрать
  async edit(id, pos, text) {
    const chat = this._chat(id)
    const clean = String(text || '').trim()
    if (clean.length > MAX_TEXT) throw new Error(t('Сообщение длиннее {maxText} знаков', { maxText: MAX_TEXT }))
    this.refuse(chat)
    const entry = await this._message(chat, pos)
    if (entry.identity !== this.identity) throw new Error(t('Исправить можно только своё сообщение'))
    if (entry.card !== undefined) throw new Error(t('Списки, напоминания и пароли правят в их собственном окошке'))
    if (clean.length === 0 && !notes.hasAttach(entry)) throw new Error(t('Пустое сообщение'))
    if (clean === entry.text) return
    const note = notes.calling(notes.edit(entry, clean), this._calls(chat, clean))
    await chat.send(note.text, Date.now(), null, note.fields)
  }

  // Убирает сообщение на месте pos. scope:
  //   me      только у себя, на этом устройстве. Так можно убрать и чужое сообщение
  //   others  у собеседника или у участников группы; у себя остаётся с пометкой
  //   all     у всех, и у себя тоже
  // У кого сборка до 0.12.0, у того сообщение остаётся: вместо него ниже появляется строчка об удалении
  async remove(id, pos, scope) {
    const chat = this._chat(id)
    if (!['me', 'others', 'all'].includes(scope)) throw new Error(t('Неизвестно, у кого убирать сообщение'))
    if (scope !== 'me') this.refuse(chat)
    const entry = await this._message(chat, pos)
    if (scope === 'me') return chat.feed.hide(entry.id)
    if (entry.identity !== this.identity) throw new Error(t('У других можно убрать только своё сообщение'))
    if (scope === 'others' && entry.removed === 'others') return
    const note = notes.drop(entry, scope)
    await chat.send(note.text, Date.now(), null, note.fields)
  }

  // Реакция на сообщение на месте pos: поставить (on) или снять одного из котов notes.CATS.
  // cat null — снять все свои. У человека может стоять сразу несколько котов (с 0.16.0)
  async react(id, pos, cat, on = true) {
    const chat = this._chat(id)
    if (cat !== null && !notes.CATS.includes(cat)) throw new Error(t('Такой реакции нет'))
    this.refuse(chat)
    const entry = await this._message(chat, pos)
    const mine = (entry.reactions || []).filter(({ who }) => who.includes(this.identity)).map((one) => one.cat)
    const next = cat === null ? [] : on ? [...new Set([...mine, cat])] : mine.filter((one) => one !== cat)
    if (next.length === mine.length && next.every((one) => mine.includes(one))) return
    // Сборка до 0.16.0 знает одну реакцию: ей — только что поставленную, а если сняли — одну из оставшихся
    const shown = cat !== null && on ? cat : next.length > 0 ? next[next.length - 1] : null
    const note = notes.react(entry, shown, next)
    await chat.send(note.text, Date.now(), null, note.fields)
  }

  // Место в ленте сообщения с этим именем, если оно есть и его видно: так окно находит то, на что ответили
  async locate(id, msgId) {
    const chat = this._chat(id)
    return chat.feed.locate(String(msgId), this.identity)
  }

  // Отправляет картинку. Её байты уходят в журнал картинок этого устройства (core/pictures.js),
  // а в чат — сообщение со ссылкой на них.
  //   bytes          содержимое файла: JPEG, PNG или GIF, не больше MAX_IMAGE_BYTES
  //   mime           вид картинки; сверяется с первыми байтами
  //   width, height  размеры в точках: их сообщает тот, кто её открывал. Ядро читает только заголовок картинки —
  //                  годится ли она и не слишком ли велика (checkOwn в core/imagesize.js)
  //   text           подпись, может быть пустой
  //   reply          место в ленте сообщения, на которое это ответ; null — не ответ
  async sendPicture(id, { bytes, mime, width, height, text = '', reply = null } = {}) {
    const chat = this._chat(id)
    // Сначала — можно ли отсюда писать вообще: отозванному устройству нечего разбирать картинку
    this.refuse(chat)
    const clean = String(text || '').trim()
    if (clean.length > MAX_TEXT) throw new Error(t('Подпись длиннее {maxText} знаков', { maxText: MAX_TEXT }))
    if (!b4a.isBuffer(bytes) || bytes.byteLength === 0) throw new Error(t('Пустая картинка'))
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error(t('Картинка больше {maxImageBytes} МБ', { maxImageBytes: MAX_IMAGE_BYTES / (1024 * 1024) }))
    }
    if (!IMAGE_TYPES.includes(mime)) throw new Error(t('Такие картинки не принимаются. Подходят JPEG, PNG и GIF'))
    if (sniff(bytes) !== mime) throw new Error(t('Содержимое файла не похоже на картинку этого вида'))
    // У собеседника такая и не откроется
    checkOwn(bytes, mime)
    for (const side of [width, height]) {
      if (!Number.isSafeInteger(side) || side < 1 || side > MAX_IMAGE_SIDE) throw new Error(t('Неверные размеры картинки'))
    }
    const note = await this._note(chat, clean, reply)

    await chat.send(
      note === null ? clean : note.text,
      Date.now(),
      async (pictures) => {
        const image = imageRef({ ...(await pictures.put(bytes)), mime, width, height })
        if (image === null) throw new Error(t('Картинку не удалось записать'))
        return image
      },
      note === null ? null : note.fields
    )
    // К возврату сообщение стоит в ленте, а картинка в нём отмечена как лежащая на диске
    await chat.syncPictures()
  }

  // Картинка сообщения, которое стоит в ленте на месте pos: { mime, bytes }.
  // null — на этом устройстве её пока нет: ещё не скачана или оказалась негодной
  async readPicture(id, pos) {
    const chat = this._chat(id)
    const entry = await chat.feed.entry(pos)
    if (entry === null || entry.image === undefined) throw new Error(t('В этом сообщении нет картинки'))
    const local = await chat.partOf(entry.base).pictures.load(entry.image)
    return local.state === 'ready' ? { mime: entry.image.mime, bytes: local.bytes } : null
  }

  // Отправляет файл (core/attach.js). Байты уходят в журнал этого устройства, а в чат — сообщение со ссылкой.
  //   chunks       асинхронный перебор кусков файла: файл бывает до 2 ГБ, целиком в память он не читается
  //   name, mime   имя файла (без папок) и его вид, если известен ('' — неизвестен)
  //   size         размер в байтах: записанное с ним сверяется
  //   text         подпись, может быть пустой
  //   reply        место в ленте сообщения, на которое это ответ; null — не ответ
  //   onprogress   (байт записано) — для окна, пока большой файл кладётся в журнал
  async sendFile(id, { chunks, name, mime = '', size, text = '', reply = null, onprogress = null } = {}) {
    const chat = this._chat(id)
    const clean = String(text || '').trim()
    if (clean.length > MAX_TEXT) throw new Error(t('Подпись длиннее {maxText} знаков', { maxText: MAX_TEXT }))
    if (!Number.isSafeInteger(size) || size < 1) throw new Error(t('Файл пустой'))
    if (size > attach.MAX_FILE_BYTES) throw new Error(t('Файл больше 2 ГБ'))
    const fileName = attach.cleanName(name)
    const fileMime = attach.isMime(mime) ? mime.toLowerCase() : ''
    this.refuse(chat)
    const to = reply === null ? null : await this._message(chat, reply)
    await chat.send(clean, Date.now(), null, async (pictures) => {
      const place = await pictures.putStream(chunks, onprogress)
      if (place.byteLength !== size) throw new Error(t('Файл изменился, пока его читали: отправьте его снова'))
      const file = attach.fileRef({ ...place, name: fileName, mime: fileMime })
      if (file === null) throw new Error(t('Файл не удалось записать'))
      return notes.calling(notes.attached({ file }, clean, to), this._calls(chat, clean))
    })
    // К возврату файл в ленте и отмечен как лежащий на диске
    await chat.syncFiles()
  }

  // Отправляет голосовое сообщение.
  //   bytes      запись: Opus в WebM или Ogg, как её сделал MediaRecorder окна, не больше MAX_VOICE_BYTES
  //   mime       'audio/webm' или 'audio/ogg'; сверяется с первыми байтами
  //   duration   длина в миллисекундах, не больше 15 минут
  //   wave       громкость по долям записи: до WAVE чисел от 0 до 31
  async sendVoice(id, { bytes, mime, duration, wave = [], reply = null } = {}) {
    const chat = this._chat(id)
    if (!b4a.isBuffer(bytes) || bytes.byteLength === 0) throw new Error(t('Пустая запись'))
    if (bytes.byteLength > attach.MAX_VOICE_BYTES) throw new Error(t('Запись слишком большая'))
    if (!attach.VOICE_TYPES.includes(mime) || attach.sniffAudio(bytes) !== mime) throw new Error(t('Это не запись голоса'))
    if (!Number.isSafeInteger(duration) || duration < 1 || duration > attach.MAX_VOICE_MS + 5000) throw new Error(t('Голосовое длиннее 15 минут'))
    this.refuse(chat)
    const to = reply === null ? null : await this._message(chat, reply)
    await chat.send('', Date.now(), null, async (pictures) => {
      const voice = attach.voiceRef({ ...(await pictures.put(bytes)), mime, duration, wave })
      if (voice === null) throw new Error(t('Запись не удалось сохранить'))
      return notes.attached({ voice }, '', to)
    })
    await chat.syncFiles()
  }

  // Сообщение ленты с файлом или голосовым и база, в которой лежат его байты
  async _attachOf(id, pos, kind) {
    const chat = this._chat(id)
    const entry = await this._message(chat, pos)
    if (entry[kind] === undefined) throw new Error(kind === 'file' ? t('В этом сообщении нет файла') : t('В этом сообщении нет голосового'))
    const part = chat.partOf(entry.base)
    if (part === undefined) throw new Error(t('Чат ещё открывается'))
    return { chat, entry, part, ref: entry[kind] }
  }

  // Голосовое сообщения на месте pos: { mime, bytes }; null — его здесь ещё нет или оно негодно
  async readVoice(id, pos) {
    const { part, ref } = await this._attachOf(id, pos, 'voice')
    const local = await part.pictures.load(ref, (bytes) => attach.sniffAudio(bytes) === ref.mime)
    return local.state === 'ready' ? { mime: ref.mime, bytes: local.bytes } : null
  }

  // Файл сообщения на месте pos по блокам, чтобы записать его на диск: { name, size, blocks }.
  // Файла здесь ещё нет целиком — ошибка
  async fileBlocks(id, pos) {
    const { chat, part, ref } = await this._attachOf(id, pos, 'file')
    if ((await chat.feed.fileState(pos)) !== 'ready' || !(await part.pictures.has(ref))) throw new Error(t('Файл ещё не скачан'))
    return { name: ref.name, size: ref.byteLength, blocks: part.pictures.blocks(ref) }
  }

  // Скачать файл, который сам не скачивается (больше AUTO_FILE_BYTES), и остановить загрузку
  async fetchFile(id, pos) {
    const { chat } = await this._attachOf(id, pos, 'file')
    await chat.fetchFile(pos)
  }

  async stopFile(id, pos) {
    const { chat } = await this._attachOf(id, pos, 'file')
    await chat.stopFile(pos)
  }

  // Лента чата для показа: последние limit записей или limit записей перед местом before
  async readFeed(id, { limit = 100, before = null } = {}) {
    // Приглашение в группу: ленты ещё нет
    if (this.groups.waiting().some((chat) => chat.id === id)) return { size: 0, earlier: false, entries: [] }
    const chat = this._chat(id)
    const saved = chat.group && this.saved.holds(chat)
    const { entries, earlier } = await chat.feed.page({ limit, before, me: this.identity, skip: saved ? isAside : null })
    const address = (identity) => encodeAddress(unhex(identity))
    return {
      size: chat.feed.size,
      // Есть ли раньше показанных ещё записи. По size этого не понять: убранные сообщения в нём тоже есть
      earlier,
      entries: entries.map((m) => [m, chat.readOf(m)]).map(([m, read]) => ({
        pos: m.pos,
        id: m.id,
        mine: m.identity === this.identity,
        // Только в группе: кто написал (адрес) и событие группы, если это не сообщение
        author: chat.group ? encodeAddress(unhex(m.identity)) : null,
        event: chat.group ? chat.event(m) : null,
        text: m.text,
        // Картинка: вид, размеры в точках и в байтах, и что с ней на этом устройстве:
        // ready — лежит на диске, wanted — ещё не скачана, bad — скачана, но негодна
        image:
          m.image === undefined
            ? null
            : { mime: m.image.mime, width: m.image.width, height: m.image.height, size: m.image.byteLength, state: m.picture },
        // Файл и голосовое (с 0.17.0): что это, и что с ним на этом устройстве (transfer): ready — на диске,
        // idle — не скачан и сам не скачается, auto или asked — скачивается, bad — негоден. done — сколько байт уже здесь
        file:
          m.file === undefined
            ? null
            : { name: m.file.name, mime: m.file.mime, size: m.file.byteLength, state: m.transfer, done: chat.fileBytes.get(m.pos) ?? null },
        voice:
          m.voice === undefined
            ? null
            : { mime: m.voice.mime, size: m.voice.byteLength, duration: m.voice.duration, wave: m.voice.wave, state: m.transfer },
        ts: m.ts,
        at: m.at,
        history: m.history === true,
        late: m.late,
        fixed: read !== null || chat.fixed(m),
        // Своё сообщение, которое прочитали (с 0.22.0, core/reads.js): сколько людей и когда первый из них,
        // { count, at }. at = null — время неизвестно. Кто именно, говорит readers
        read,
        // Ответ: на что. author — адрес автора того сообщения, text — начало его текста, image — была ли картинка
        reply:
          m.reply === undefined
            ? null
            : { id: m.reply.id, mine: m.reply.identity === this.identity, author: address(m.reply.identity), text: m.reply.text, image: m.reply.image },
        // Превью ссылки из текста (с 0.26.0): { url, title, text, image: { width, height } или null }.
        // Саму картинку отдаёт readPreview
        preview: m.preview === undefined ? null : m.preview,
        // Упоминания (с 0.26.0, core/mentions.js): где они в тексте — [start, end), кого зовут (адрес, 'all' или 'here')
        // и этого ли человека. call — зовёт ли его само сообщение: 'me', 'all', 'here' или null
        mentions: spans(m.text, m.mentions || []).map(({ start, end, mention: { who } }) => ({
          start,
          end,
          who: who === 'all' || who === 'here' ? who : address(who),
          me: who === this.identity
        })),
        call: callOf(m, this.identity),
        // Карточка чата «Сохранённые» (с 0.21.0): список дел, напоминание или пароль — без самого пароля.
        // from — откуда сохранено сообщение. В остальных чатах карточка — обычный текст
        card: saved ? this.saved.view(m) : null,
        from: saved && m.from !== undefined ? m.from : null,
        // Когда исправлено, по часам автора; null — не исправлялось
        edited: m.edited === undefined ? null : m.edited,
        // 'others' — своё сообщение, убранное у остальных
        removed: m.removed === undefined ? null : m.removed,
        // Реакции: кот, сколько их, есть ли среди них своя и чьи они (адреса)
        reactions: (m.reactions || []).map(({ cat, who }) => ({
          cat,
          count: who.length,
          mine: who.includes(this.identity),
          people: who.map(address)
        }))
      }))
    }
  }

  // Поиск по переписке всех чатов: сообщения со всеми словами запроса, новые первыми (core/search.js).
  // total — сколько найдено всего, results — не больше limit. text — отрывок в одну строку,
  // marks — места найденного в нём: [[начало, конец], …]
  async searchMessages(query, { limit } = {}) {
    const { total, results } = await this.search.find(query, { limit })
    return {
      total,
      results: results.map(({ chat, item, snippet }) => ({
        chatId: chat.id,
        pos: item.pos,
        id: item.id,
        mine: item.identity === this.identity,
        // Только в группе: кто написал (адрес)
        author: chat.group ? encodeAddress(unhex(item.identity)) : null,
        ts: item.ts,
        at: item.moment,
        image: item.image,
        text: snippet.text,
        marks: snippet.marks
      }))
    }
  }

  // Поиск в одном чате: места сообщений со всеми словами запроса, от нового к старому по ленте (core/search.js).
  // { total, positions }
  async searchChat(id, query) {
    return this.search.findIn(this._chat(id), query)
  }

  // Человек видел ленту чата до места pos включительно: счётчик непрочитанных это учитывает. На другие свои
  // устройства отметка не передаётся, а авторам сообщений говорим, что их прочитали (core/reads.js)
  async markRead(id, pos) {
    const chat = this._chat(id)
    if (!(await chat.feed.markRead(pos, { reader: this.profiles.tellsReads ? this.identity : null }))) return
    this.emit('chats')
    chat.review()
  }

  // Кто прочитал своё сообщение на месте pos: [{ address, at }], новые первыми; at = null — время неизвестно
  async readers(id, pos) {
    const chat = this._chat(id)
    const entry = await chat.feed.entry(pos)
    if (entry === null) return []
    const list = chat.readersOf(entry).sort((a, b) => (b.at || 0) - (a.at || 0) || (a.identity < b.identity ? -1 : 1))
    return list.map(({ identity, at }) => ({ address: encodeAddress(unhex(identity)), at }))
  }

  close() {
    if (this.closing === null) this.closing = this._close()
    return this.closing
  }

  async _close() {
    this.closed = true
    if (this.timer !== null) clearInterval(this.timer)
    if (this.seeker !== null) clearInterval(this.seeker)
    clearTimeout(this.waking)
    this.groups.close()
    this.search.close()
    await this.profiles.close()
    await this.pins.close()
    await this.levels.close()
    await this.tabs.close()
    await this.guests.close()
    this.reminders.close()
    await this.keyring.finish()
    await this.saved.close()
    await this.gifs.close()
    await this.stickers.close()
    if (this.updates !== null) await this.updates.close()
    await this.calls.close()
    this.handover.close()
    await this.groups.queue
    await this.queue
    if (this.running !== null) await this.running.catch(() => {})
    for (const chat of this.chats.values()) await chat.close()
    await this.erased.close()
    await this.keyring.close()
    if (this.swarm !== null) await this.swarm.destroy().catch(() => {})
    if (this.wakeup !== null) this.wakeup.destroy()
    if (this.db !== null) await this.db.close().catch(() => {})
    if (this.store !== null) await this.store.close().catch(() => {})
  }
}

module.exports = Messenger
module.exports.SILENT_AFTER = SILENT_AFTER
