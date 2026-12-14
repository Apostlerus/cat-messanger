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
const EventEmitter = require('events')
const Corestore = require('corestore')
const Hyperswarm = require('hyperswarm')
const Wakeup = require('protomux-wakeup')
const crypto = require('hypercore-crypto')
const b4a = require('b4a')

const { openChat, join, ops, members, devices, deviceState, imageRef, hex, unhex } = require('./chat')
const { MAX_TEXT, IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } = require('./chat')
const { readOne, isName, cleanName, nameNewer, MAX_NAME } = require('./base')
const account = require('./account')
const { Keyring } = require('./keyring')
const { Feed } = require('./feed')
const { Pictures, sniff } = require('./pictures')
const { openVault } = require('./vault')
const { Calls } = require('./calls')
const { Updates } = require('./updates')
const { openSecret, attestPairing } = require('./identity')
const { encodeAddress, decodeAddress, encodeInvite, decodeInvite } = require('./codec')

// Запись входа повторяется не чаще, чем раз в столько миллисекунд
const JOIN_RETRY = 3000

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
// Через столько молчания своё устройство считается заброшенным, и приложение напоминает о нём
const SILENT_AFTER = 14 * DAY

// Когда запись ленты показывать: историю — по времени написания, остальное — по времени прихода
const moment = (entry) => (entry.history ? entry.ts : entry.at)

// Состояние своего устройства в личной базе
const stateOf = (snap, device) => (snap.own.has(device) ? snap.own.get(device).state : 'absent')

class Chat {
  constructor(messenger, record) {
    this.messenger = messenger
    this.record = record // { id, key, encryptionKey, createdAt }
    this.id = record.id
    this.base = null
    this.feed = null
    this.pictures = null // журналы картинок этого чата (core/pictures.js)
    this.discovery = null

    this.peer = null // личность собеседника (hex)
    this.peerJoined = false // вошло ли в чат хотя бы одно его устройство
    this.peerName = '' // как собеседник называет себя; пусто — никак
    this.published = '' // какое своё имя это устройство уже дописало в чат
    this.member = false // числится ли наша личность в участниках
    this.revoked = null // отозвано ли это устройство в этом чате: null, 'pending' или 'done'
    this.joinAt = 0
    this.running = null
    this.again = false
    this.closed = false
    this.shown = ''
    this.own = '' // свои устройства в чате: по этой строке видно, что их состав изменился
    this.fetching = new Set() // места ленты, картинки которых сейчас скачиваются
    this.picturesRun = null
    this.picturesAgain = false
  }

  // Открывает чат с диска или создаёт новый (record.key === null)
  async open() {
    const m = this.messenger
    this.base = await openChat(m.store.namespace('chat-' + this.id), {
      key: this.record.key === null ? null : unhex(this.record.key),
      encryptionKey: unhex(this.record.encryptionKey),
      ackInterval: m.ackInterval,
      wakeup: m.wakeup
    })
    this.base.on('error', (err) => m.emit('warning', 'чат ' + this.id + ': ' + err.message))
    this.base.on('warning', (err) => m.emit('warning', 'чат ' + this.id + ': ' + err.message))

    // Картинки лежат в своём пространстве имён хранилища, рядом с базой чата, но не в ней
    this.pictures = new Pictures(m.store.namespace('pictures-' + this.id), unhex(this.record.encryptionKey))

    this.feed = new Feed(this.base, m.db, this.id, {
      lateTolerance: m.lateTolerance,
      onchange: (changes) => {
        m.emit('feed', { id: this.id, ...changes })
        m.emit('chats') // в списке чатов меняется последнее сообщение
        this.syncPictures().catch(() => {}) // в новых сообщениях могут быть картинки
      }
    })
    await this.feed.ready()
    // Картинки, не скачанные до прошлого выключения, ставятся на загрузку снова
    await this.syncPictures()

    this.base.on('update', () => this.refresh().catch(() => {}))
    this.base.on('writable', () => this.refresh().catch(() => {}))
    await this.refresh()

    // Ищем собеседника и свои устройства в сети по ключу чата
    this.discovery = m.swarm.join(this.base.discoveryKey, { server: true, client: true })
  }

  // Перечитывает из базы, кто в чате, и при необходимости входит в него.
  // Вызовы идут по очереди, как в ленте
  refresh() {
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
      await this._refresh()
    } while (this.again)
  }

  async _refresh() {
    const m = this.messenger
    const me = m.identity
    let mine = false
    for (const member of await members(this.base)) {
      if (member.key === me) {
        mine = true
      } else {
        this.peer = member.key
        this.peerJoined = member.devices > 0
      }
    }
    this.member = mine

    const list = await devices(this.base)
    const record = list.find((d) => d.key === hex(this.base.local.key)) || null
    this.revoked = record !== null && record.revoked ? (record.fixed ? 'done' : 'pending') : null
    m.calls.recheck(this, list)

    // Устройство входит само, как только видит свою личность в списке участников.
    // Раньше нельзя: запись входа встала бы в порядке до записи об участнике и была бы отвергнута.
    // Отозванное устройство в чаты больше не входит
    const retry = Date.now() - this.joinAt >= JOIN_RETRY
    if (mine && record === null && !this.base.writable && m.revoked === null && retry) {
      this.joinAt = Date.now()
      await join(this.base, m.device)
    }

    // Как собеседник называет себя
    const theirs = this.peer === null ? null : await readOne(this.base, 'profile/' + this.peer)
    this.peerName = theirs === null ? '' : theirs.value.name

    // Своё имя человек задаёт в личной базе, а в чат его дописывает любое его устройство, принятое в чат.
    // Дописывает, только если имя в личной базе новее, чем в чате: устройство, давно не бывшее на связи
    // со своими, свежее имя старым не затрёт
    const named = m.snapshot === null ? null : m.snapshot.profile
    if (named !== null && record !== null && !record.revoked && this.base.writable && m.revoked === null) {
      const here = await readOne(this.base, 'profile/' + me)
      const behind = here === null ? named.name !== '' : nameNewer(named, here.value)
      const mark = named.ts + ':' + named.name
      // Одну и ту же запись второй раз не пишем, даже если база её не приняла
      if (behind && this.published !== mark) {
        this.published = mark
        await this.base.append(ops.profile(named.name, named.ts))
      }
    }

    const shown = [this.peer, this.peerJoined, this.state, this.peerName].join('|')
    if (shown !== this.shown) {
      this.shown = shown
      m.emit('chats')
    }

    // Состав своих устройств в чате изменился: это видно на экране «Мои устройства»,
    // и по этому же поводу личная база может дописать в чат отзыв
    const own = list
      .filter((d) => d.identity === me)
      .map((d) => d.key + (d.revoked ? 'r' : 'a') + (d.fixed ? 'f' : 'u'))
      .join(',')
    if (own !== this.own) {
      this.own = own
      m.emit('devices')
      m.reconcile().catch(() => {})
    }
  }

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
      for (const { pos, image } of await this.feed.wanted()) {
        if (this.closed) return
        if (this.fetching.has(pos)) continue
        const local = await this.pictures.load(image)
        if (local.state !== 'missing') {
          await this.feed.settle(pos, local.state)
          settled++
          continue
        }
        // Загрузка идёт в фоне и может ждать долго: пока в сети нет никого, у кого картинка есть
        this.fetching.add(pos)
        this.pictures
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

  // ready     можно писать
  // joining   наша личность в списке есть, устройство входит
  // waiting   данных чата ещё нет: создатель чата не появлялся в сети
  // revoked   это устройство в чате отозвано
  get state() {
    if (this.revoked !== null) return 'revoked'
    if (this.base.writable) return 'ready'
    return this.member ? 'joining' : 'waiting'
  }

  get invite() {
    return encodeInvite({ key: this.base.key, encryptionKey: unhex(this.record.encryptionKey) })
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

  async close() {
    this.closed = true
    if (this.running !== null) await this.running.catch(() => {})
    if (this.picturesRun !== null) await this.picturesRun.catch(() => {})
    if (this.feed !== null) await this.feed.close().catch(() => {})
    if (this.pictures !== null) await this.pictures.close().catch(() => {})
    if (this.base !== null) await this.base.close().catch(() => {})
  }
}

class Messenger extends EventEmitter {
  // storage        папка данных этого устройства
  // secret         секрет личности и устройства (core/identity.js)
  // bootstrap      узлы DHT, через которые искать собеседников; null — общая сеть Holepunch
  // lateTolerance  порог опоздания сообщения, мс (см. core/feed.js); по умолчанию минута
  // deviceName     как устройство назовёт себя при первом входе в личную базу
  // silentAfter    через сколько миллисекунд молчания своё устройство считается заброшенным
  // now            часы для отметок «я в сети»; проверки подставляют свои
  // call           пределы ожидания в звонке (core/calls.js): { ringTime, ringGrace }, мс
  // update         что работает сейчас и откуда брать новое (core/updates.js): { key, root, version, electron, bad };
  //                null — приложение запущено не из сборки, и обновлять нечего
  constructor({
    storage,
    secret,
    bootstrap = null,
    ackInterval = 1000,
    lateTolerance,
    deviceName = 'Устройство',
    silentAfter = SILENT_AFTER,
    now = Date.now,
    call = {},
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
    this.deviceName = String(deviceName).trim().slice(0, account.MAX_NAME) || 'Устройство'
    this.now = now

    this.silentAfter = silentAfter
    // Отметка «я в сети» ставится при запуске и дальше не чаще раза в сутки.
    // При сокращённом пороге (проверки) — не реже четверти порога
    this.seenInterval = Math.min(DAY, Math.max(1, Math.floor(silentAfter / 4)))
    this.tick = Math.max(250, Math.min(HOUR, Math.floor(this.seenInterval / 2)))

    this.store = null
    this.db = null
    this.swarm = null
    this.wakeup = null
    this.keyring = new Keyring(this) // личная база: какая из них нынешняя и смена её ключа
    this.chats = new Map()
    this.calls = new Calls(this, call) // звонки: состояние и обмен с собеседником
    this.updateOptions = update
    this.updates = null
    this.links = new Map() // открытые соединения и что о каждом знает сеть

    this.revoked = null // отозвано ли это устройство: null, 'pending' или 'done'
    this.snapshot = null // последнее прочитанное содержимое личной базы
    this.quietUntil = null // до этого времени о молчащих устройствах не напоминаем
    this.joinAt = 0
    this.revokeTried = new Map()
    this.signature = ''
    this.nameMark = null // своё имя, каким оно было в личной базе на прошлом проходе
    this.contactsMark = '[]' // подписи собеседников на прошлом проходе

    this.loaded = false // открыты ли личная база и все чаты с диска
    this.running = null
    this.again = false
    this.queue = Promise.resolve()
    this.timer = null
    this.closed = false
    this.closing = null
  }

  async ready() {
    const { cores, local } = await openVault(this.storage, this.storageKey, {
      onwarning: (text) => this.emit('warning', text)
    })
    this.store = new Corestore(cores)
    this.db = local
    await this.store.ready()
    await this.db.ready()

    this.wakeup = new Wakeup()
    this.swarm = new Hyperswarm(this.bootstrap ? { bootstrap: this.bootstrap } : {})
    this.swarm.on('connection', (connection, info) => {
      connection.on('error', () => {})
      this.links.set(connection, info)
      // Одно соединение обслуживает личную базу и все общие с этим устройством чаты.
      // Репликации хранилища мало: о новых журналах базы (например, журнале входящего
      // устройства) другая сторона узнаёт по протоколу пробуждения. Без этой строки вход
      // устройства до создателя чата не доходит — проверено опытом
      const stream = this.store.replicate(connection)
      this.wakeup.addStream(stream)
      this.calls.addConnection(connection)
      this.keyring.handover.addConnection(connection)
      this.emit('peers', this.peers())
      connection.on('close', () => {
        this.links.delete(connection)
        this.emit('peers', this.peers())
      })
    })

    await this.keyring.open(this.paired)

    for (const { value } of await this.db.range({ gte: 'chat/', lt: 'chat0' })) {
      const chat = new Chat(this, value)
      await chat.open()
      this.chats.set(chat.id, chat)
      this.calls.addChat(chat)
    }

    // Сводить устройство с личной базой можно, только когда открыты все чаты с диска:
    // иначе чат, который ещё не успел открыться, был бы принят за новый и открыт второй раз
    this.loaded = true
    await this.reconcile()
    this.timer = setInterval(() => this.reconcile().catch(() => {}), this.tick)

    if (this.updateOptions !== null) {
      this.updates = new Updates({
        ...this.updateOptions,
        store: this.store,
        swarm: this.swarm,
        onchange: (state) => this.emit('update', state)
      })
      await this.updates.open()
    }
  }

  // Нынешняя личная база
  get account() {
    return this.keyring.base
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
    const states = [...this.chats.values()].map((chat) => chat.revoked)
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

      // 5. Чаты этого устройства, которых в личной базе ещё нет
      const known = new Set(snap.chats.map((c) => c.key))
      for (const chat of this.chats.values()) {
        const { key, encryptionKey, createdAt } = chat.record
        if (key === null || known.has(key)) continue
        known.add(key)
        await acc.append(account.ops.chat({ key: unhex(key), encryptionKey: unhex(encryptionKey), createdAt }))
      }
    }

    if (active) {
      // 6. Чаты из личной базы, которых нет на этом устройстве: открываем и входим по справке
      for (const record of snap.chats) {
        if (this._byKey(record.key) === null) await this._exclusive(() => this._adopt(record))
      }

      // 7. Отзыв устройства дописывается в каждый чат, где оно числится
      const gone = account.goneOf(snap)
      if (gone.size > 0) await this._revokeInChats(gone)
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

  async _revokeInChats(gone) {
    for (const chat of this.chats.values()) {
      if (!chat.base.writable) continue
      const list = await devices(chat.base)
      const state = list.map((d) => d.key + (d.revoked ? 'r' : 'a') + (d.fixed ? 'f' : 'u')).join(',')
      for (const d of list) {
        if (d.revoked || d.identity !== this.identity || !gone.has(d.device)) continue
        // База может отзыв не принять: последнее голосующее устройство убрать нельзя.
        // Тогда повторяем, только когда состав устройств чата изменится
        const tried = chat.id + ':' + d.key
        if (this.revokeTried.get(tried) === state) continue
        this.revokeTried.set(tried, state)
        await chat.base.append(ops.revoke(unhex(d.key)))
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

  _byKey(key) {
    for (const chat of this.chats.values()) {
      if (chat.record.key === key) return chat
    }
    return null
  }

  // Чат, о котором устройство узнало из личной базы
  async _adopt(record) {
    if (this.closed || this._byKey(record.key) !== null) return
    const chat = new Chat(this, {
      id: hex(crypto.randomBytes(8)),
      key: record.key,
      encryptionKey: record.encryptionKey,
      createdAt: record.createdAt,
      // Чат уже был у человека на другом устройстве: прежнюю переписку он читал там
      adopted: true
    })
    await chat.open()
    await this._save(chat)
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
      revoked: this.revoked
    }
  }

  peers() {
    const service = (info) => this.updates !== null && this.updates.isService(info)
    return { count: [...this.links.values()].filter((info) => !service(info)).length }
  }

  // Устройства этой личности для экрана «Мои устройства».
  // У каждого: имя, когда отмечалось в сети, молчит ли давно, и состояние в личной базе
  // и в каждом чате (см. deviceState в core/base.js). Отзыв подтверждается в каждой базе
  // отдельно, большинством её устройств, поэтому и состояние у каждой своё.
  //   account  состояние в личной базе. Отзыв в ней подтверждать некому и незачем: у отозванного
  //            устройства нет её нового ключа. waiting — ключ сменился, а устройство нового ещё не получило
  //   revoke   null — устройство не отзывали; 'pending' — отзыв где-то ещё не подтверждён
  //            и устройство там может писать; 'done' — подтверждён везде
  //   via      через кого подключено: ключи устройств от первого до того, что выдало справку;
  //            null — неизвестно. При отзыве окно спрашивает о тех, кого подключило отзываемое
  async listDevices() {
    const now = this.now()
    const snap = await this._readAccount()
    const silent = new Set(this._silent(snap, now))
    const lists = []
    for (const chat of this.chats.values()) lists.push({ chat, list: await devices(chat.base) })

    const out = []
    for (const [device, { chain }] of snap.own) {
      const here = device === this.deviceKey && this.keyring.told ? 'revoked' : stateOf(snap, device)
      const chats = lists.map(({ chat, list }) => ({
        id: chat.id,
        peer: chat.address,
        // Имя собеседника: подпись, а без неё — как он называет себя; пусто — имени нет
        name: this._contactName(chat.peer) || chat.peerName,
        state: deviceState(list, device)
      }))
      let revoke = null
      if (here === 'revoking' || here === 'revoked') {
        const done = here === 'revoked' && chats.every((c) => c.state === 'revoked' || c.state === 'absent')
        revoke = done ? 'done' : 'pending'
      }
      const seen = snap.seen.has(device) ? Math.min(snap.seen.get(device), now) : null
      out.push({
        device,
        name: snap.names.has(device) ? snap.names.get(device) : 'Без имени',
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
      accountReady: snap.ready,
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
    if (this.revoked !== null) throw new Error('Это устройство отозвано: подключать с него другие нельзя')
    if (this.keyring.moving) throw new Error('Ключ списка ваших устройств сменился, а новый список ещё не получен: подключить другое устройство пока нельзя')
    // Меняли ли ключ базы, видно только из неё самой, а сказать об этом новому устройству нужно (core/codec.js)
    if (this.snapshot === null || !this.snapshot.ready) throw new Error('Списка ваших устройств здесь ещё нет: подключить другое устройство пока нельзя')
    const { key, encryptionKey } = this.keyring.record
    const renewed = this.snapshot.version === account.RENEWED
    return attestPairing(this.device, request, { key: unhex(key), encryptionKey: unhex(encryptionKey), renewed })
  }

  // Отзывает другое своё устройство. Личная база меняется на новую, ключа которой у него нет
  // (core/keyring.js), а в каждый чат дописывается отзыв.
  // Подтверждения в чатах этот вызов не ждёт: за ним следят по listDevices.
  //
  // Устройства, которые подключило отзываемое, тоже под вопросом: вор мог подключить им своё. Кто из них свой,
  // знает только человек:
  //   own      подтвердил как свои: остаются
  //   others   не подтвердил: отзываются вместе с первым
  async revokeDevice(device, { own = [], others = [] } = {}) {
    if (this.revoked !== null) throw new Error('Это устройство отозвано: отзывать с него другие нельзя')
    if (device === this.deviceKey) throw new Error('Устройство, с которого вы работаете, отозвать пока нельзя')
    await this.keyring.write(async (acc) => {
      const snap = await account.read(acc)
      const target = snap.own.get(device)
      if (target === undefined) throw new Error('Такого устройства нет')
      if (target.keep !== null) return // уже отозвано
      const asked = this.keyring.dependents(snap, device)
      if (asked.some((key) => !own.includes(key) && !others.includes(key))) {
        throw new Error('Через это устройство подключены и другие: отметьте среди них свои')
      }
      await this.keyring.revoke(snap, [device, ...asked.filter((key) => !own.includes(key))])
    })
    await this.reconcile()
  }

  async renameDevice(name) {
    const clean = String(name || '').trim()
    if (clean.length === 0) throw new Error('Пустое имя')
    if (clean.length > account.MAX_NAME) throw new Error('Имя длиннее ' + account.MAX_NAME + ' знаков')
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
    if (clean.length > MAX_NAME) throw new Error('Имя длиннее ' + MAX_NAME + ' знаков')
    if (clean !== '' && !isName(clean)) throw new Error('В имени есть знаки, которые в именах не допускаются')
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
      for (const chat of this.chats.values()) {
        const here = await readOne(chat.base, 'profile/' + this.identity)
        if (here !== null && here.value.ts > latest) latest = here.value.ts
      }
      await acc.append(account.ops.profile(clean, this._nameTime(latest)))
      return true
    })
    if (!written) return
    await this.reconcile()
    // К возврату имя уже дописано в чаты, куда это устройство может писать
    await Promise.all([...this.chats.values()].map((chat) => chat.refresh().catch(() => {})))
  }

  // Подпись собеседника по его адресу. Лежит в личной базе: её видят только свои устройства,
  // собеседник о ней не узнаёт. Пустая подпись снимает прежнюю
  async renameContact(address, name) {
    const peer = decodeAddress(address)
    if (b4a.equals(peer, this.identityPublicKey)) throw new Error('Это ваш собственный адрес: своё имя задаётся отдельно')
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

  // Чаты, сверху тот, где что-то происходило последним
  async listChats() {
    const list = []
    for (const chat of this.chats.values()) list.push(await chat.info())
    const activity = (c) => (c.last ? moment(c.last) : c.createdAt)
    return list.sort((a, b) => activity(b) - activity(a))
  }

  // Создаёт чат на двоих с владельцем адреса и возвращает приглашение для него.
  // Если чат с этим человеком уже есть, возвращает его
  createChat(address) {
    return this._exclusive(async () => {
      const peer = decodeAddress(address)
      if (b4a.equals(peer, this.identityPublicKey)) throw new Error('Это ваш собственный адрес')
      if (this.revoked !== null) throw new Error('Это устройство отозвано: создавать чаты с него нельзя')

      for (const chat of this.chats.values()) {
        if (chat.peer === hex(peer)) return { id: chat.id, invite: chat.invite, existing: true }
      }

      const chat = new Chat(this, {
        id: hex(crypto.randomBytes(8)),
        key: null,
        encryptionKey: hex(crypto.randomBytes(32)),
        createdAt: Date.now()
      })
      await chat.open()
      await chat.base.append(ops.init(chat.base, this.device))
      await chat.base.append(ops.addMember(peer))
      chat.record.key = hex(chat.base.key)

      await this._save(chat)
      return { id: chat.id, invite: chat.invite, existing: false }
    })
  }

  // Открывает чужой чат по приглашению. Устройство войдёт в него само,
  // когда получит данные чата от создателя
  acceptInvite(invite) {
    return this._exclusive(async () => {
      const { key, encryptionKey } = decodeInvite(invite)
      if (this.revoked !== null) throw new Error('Это устройство отозвано: входить в чаты с него нельзя')
      const existing = this._byKey(hex(key))
      if (existing !== null) return { id: existing.id, existing: true }

      const chat = new Chat(this, {
        id: hex(crypto.randomBytes(8)),
        key: hex(key),
        encryptionKey: hex(encryptionKey),
        createdAt: Date.now()
      })
      await chat.open()
      await this._save(chat)
      return { id: chat.id, existing: false }
    })
  }

  async _save(chat) {
    await this._put('chat/' + chat.id, chat.record)
    this.chats.set(chat.id, chat)
    this.calls.addChat(chat)
    await chat.refresh()
    this.emit('chats')
    // Остальные устройства человека узнают о чате из личной базы
    this.reconcile().catch(() => {})
  }

  _chat(id) {
    const chat = this.chats.get(id)
    if (!chat) throw new Error('Такого чата нет')
    return chat
  }

  getInvite(id) {
    return this._chat(id).invite
  }

  // Может ли это устройство сейчас писать в чат; если нет — ошибка с объяснением
  _writable(chat) {
    if (this.revoked !== null || chat.revoked !== null) {
      throw new Error('Это устройство отозвано: писать с него нельзя')
    }
    if (!chat.base.writable) {
      throw new Error('Вы ещё не вошли в этот чат. Вход завершится, когда создатель чата появится в сети')
    }
  }

  async send(id, text) {
    const chat = this._chat(id)
    const clean = String(text || '').trim()
    if (clean.length === 0) throw new Error('Пустое сообщение')
    if (clean.length > MAX_TEXT) throw new Error('Сообщение длиннее ' + MAX_TEXT + ' знаков')
    this._writable(chat)
    await chat.base.append(ops.msg(clean))
    // К возврату сообщение уже стоит в ленте: окну не нужно гадать, когда её перечитывать
    await chat.feed.update()
  }

  // Отправляет картинку. Её байты уходят в журнал картинок этого устройства (core/pictures.js),
  // а в чат — сообщение со ссылкой на них.
  //   bytes          содержимое файла: JPEG, PNG или GIF, не больше MAX_IMAGE_BYTES
  //   mime           вид картинки; сверяется с первыми байтами
  //   width, height  размеры в точках. Ядро картинки не разбирает: размеры сообщает тот, кто её открывал
  //   text           подпись, может быть пустой
  async sendPicture(id, { bytes, mime, width, height, text = '' } = {}) {
    const chat = this._chat(id)
    const clean = String(text || '').trim()
    if (clean.length > MAX_TEXT) throw new Error('Подпись длиннее ' + MAX_TEXT + ' знаков')
    if (!b4a.isBuffer(bytes) || bytes.byteLength === 0) throw new Error('Пустая картинка')
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('Картинка больше ' + MAX_IMAGE_BYTES / (1024 * 1024) + ' МБ')
    }
    if (!IMAGE_TYPES.includes(mime)) throw new Error('Такие картинки не принимаются. Подходят JPEG, PNG и GIF')
    if (sniff(bytes) !== mime) throw new Error('Содержимое файла не похоже на картинку этого вида')
    for (const side of [width, height]) {
      if (!Number.isSafeInteger(side) || side < 1 || side > MAX_IMAGE_SIDE) throw new Error('Неверные размеры картинки')
    }
    this._writable(chat)

    const place = await chat.pictures.put(bytes)
    const image = imageRef({ ...place, mime, width, height })
    if (image === null) throw new Error('Картинку не удалось записать')
    await chat.base.append(ops.msg(clean, Date.now(), image))
    // К возврату сообщение стоит в ленте, а картинка в нём отмечена как лежащая на диске
    await chat.feed.update()
    await chat.syncPictures()
  }

  // Картинка сообщения, которое стоит в ленте на месте pos: { mime, bytes }.
  // null — на этом устройстве её пока нет: ещё не скачана или оказалась негодной
  async readPicture(id, pos) {
    const chat = this._chat(id)
    const entry = await chat.feed.entry(pos)
    if (entry === null || entry.image === undefined) throw new Error('В этом сообщении нет картинки')
    const local = await chat.pictures.load(entry.image)
    return local.state === 'ready' ? { mime: entry.image.mime, bytes: local.bytes } : null
  }

  // Лента чата для показа: последние limit записей или limit записей перед местом before
  async readFeed(id, { limit = 100, before = null } = {}) {
    const chat = this._chat(id)
    const entries = await chat.feed.read({ limit, before })
    return {
      size: chat.feed.size,
      entries: entries.map((m) => ({
        pos: m.pos,
        id: m.id,
        mine: m.identity === this.identity,
        text: m.text,
        // Картинка: вид, размеры в точках и в байтах, и что с ней на этом устройстве:
        // ready — лежит на диске, wanted — ещё не скачана, bad — скачана, но негодна
        image:
          m.image === undefined
            ? null
            : { mime: m.image.mime, width: m.image.width, height: m.image.height, size: m.image.byteLength, state: m.picture },
        ts: m.ts,
        at: m.at,
        history: m.history === true,
        late: m.late,
        fixed: m.fixed
      }))
    }
  }

  // Человек видел ленту чата до места pos включительно: счётчик непрочитанных это учитывает.
  // Отметка лежит на этом устройстве и на другие не передаётся
  async markRead(id, pos) {
    const chat = this._chat(id)
    if (await chat.feed.markRead(pos)) this.emit('chats')
  }

  close() {
    if (this.closing === null) this.closing = this._close()
    return this.closing
  }

  async _close() {
    this.closed = true
    if (this.timer !== null) clearInterval(this.timer)
    if (this.updates !== null) await this.updates.close()
    await this.calls.close()
    await this.queue
    if (this.running !== null) await this.running.catch(() => {})
    for (const chat of this.chats.values()) await chat.close()
    await this.keyring.close()
    if (this.swarm !== null) await this.swarm.destroy().catch(() => {})
    if (this.wakeup !== null) this.wakeup.destroy()
    if (this.db !== null) await this.db.close().catch(() => {})
    if (this.store !== null) await this.store.close().catch(() => {})
  }
}

module.exports = Messenger
module.exports.SILENT_AFTER = SILENT_AFTER
