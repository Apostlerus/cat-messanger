// Переписка на этом устройстве: то общее, что есть и у чата на двоих (core/conversation.js), и у группы
// (core/groupchat.js). Базы одной переписки, её лента, картинки, отправка.
//
// Баз бывает несколько (parts): при смене ключа заводится новая. Почему так, написано в core/lineage.js. Читаются
// они все, пишут только в нынешнюю (now). Прежние остаются открытыми: в них может прийти написанное устройством,
// которое о смене ещё не знает.
//
// Что решает наследник:
//   _connect(store, opts)      открыть базу: чем чат отличается от группы, знает её модель
//   _start(base, opts)         с чего база началась
//   _refresh()                 проход по базам: кто здесь, какая база нынешняя, что дописать
//   review()                   кому отдать ключи
//   target()                   в какую базу писать
const crypto = require('hypercore-crypto')

const { ops, hex, unhex } = require('./chat')
const { closeBase, readChains, readNode, fetchNode, fetchLogs, logsOf } = require('./base')
const { Feed } = require('./feed')
const { Pictures } = require('./pictures')
const { sniffAudio } = require('./attach')
const account = require('./account')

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
    this.by = null // кто базу создал, по её виду: первой записи на диске может не быть
    this.dirty = true // в базе есть то, чего ещё не перечитывали
    this.fed = false // идут ли её сообщения в ленту
    this.seeking = false // ждём ли из сети первую запись
    this.broken = false // первая запись не читается
    this.logs = null // докачка журналов (fetchLogs в core/base.js)
    this.joinAt = 0
    this.published = '' // какое своё имя это устройство уже дописало в базу
  }

  get record() {
    const { key, encryptionKey, ns, origin, live, waiting, own, mark } = this
    return { key, encryptionKey, ns, origin, live, waiting, own, mark }
  }

  async close() {
    if (this.logs !== null) await this.logs.stop()
    if (this.pictures !== null) await this.pictures.close().catch(() => {})
    if (this.base !== null) await closeBase(this.base)
  }
}

class Thread {
  // record  { id, key, encryptionKey, createdAt }: key — первая база на этом устройстве, null — её предстоит создать
  // fresh   переписка только что появилась на этом устройстве, а не открыта с диска
  constructor(messenger, record, { fresh = false } = {}) {
    this.messenger = messenger
    this.record = record
    this.id = record.id
    this.word = 'чат' // как назвать её в сообщениях о неполадках
    this.parts = new Map() // ключ базы -> Part, вместе с ожидающими
    this.now = null // нынешняя база
    // Базы, по которым последний проход решил, кто здесь свой. Ключи отдают только от них (review): о базе новее ещё
    // не известно, кого в неё не взяли, и её ключ ушёл бы тому, из-за кого её и завели
    this.judged = []
    this.strayed = new Map() // ключ -> запись базы этого чата, которая занята другим чатом
    this.unfit = new Set() // базы, которые предлагали, а они не подошли
    this.clock = 0 // счёт событий: о какой базе когда узнали
    this.attachedAt = 0 // когда по этому счёту принята последняя
    // С какого времени устройство здесь; null — ещё не вошло, 0 — давно, до сборки со сменой ключа
    this.since = fresh ? null : 0
    this.feed = null

    this.member = false // числится ли наша личность в участниках
    this.revoked = null // отозвано ли это устройство здесь: null, 'pending' или 'done'
    this.chains = new Map() // журнал -> через кого подключено устройство

    this.opened = false
    this.running = null
    this.again = false
    this.queue = Promise.resolve()
    this.timer = null // отложенная смена ключа
    this.feedTimer = null // лента первой базы ждёт её первую запись
    this.openedAt = Date.now()
    this.closed = false
    this.shown = ''
    this.own = '' // свои устройства здесь: по этой строке видно, что их состав изменился
    this.fetching = new Set() // места ленты, картинки которых сейчас скачиваются
    this.picturesRun = null
    this.picturesAgain = false
    this.awaiting = new Map() // место ленты -> ожидание записи из журнала автора (fetchNode)
    this.fileJobs = new Map() // место ленты -> идущая загрузка файла или голосового: { stop }
    this.fileBytes = new Map() // место ленты -> сколько байт файла уже здесь, пока он скачивается
    this.fileTold = new Map() // место ленты -> когда окну последний раз сказали о ходе загрузки
    this.filesRun = null
    this.filesAgain = false
    this.notesRun = null
    this.notesAgain = false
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

  // Открывает переписку с диска или по ключам; если ключей нет (record.key === null), создаёт её.
  // found — (база) => первые записи новой базы
  async open(found = null) {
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
    if (key === null) await first.base.append(found(first.base))
    this.record.key = first.key
    this.now = first
    for (const record of list) {
      if (record.key === first.key) continue
      if (m.claim(record.key, this)) await this._openPart(new Part(record))
      else this.strayed.set(record.key, record)
    }

    // whole: в переписку двоих человека позвали на другом его устройстве, и писать ему могли раньше, чем он там ответил.
    // Здесь этих слов ещё не видели. В группе не так: написанное до вступления обращено не к нему
    this.feed = new Feed(m.db, this.id, {
      ...this.feedOptions,
      me: { identity: m.identity, since: m.here, whole: this.record.adopted === true },
      lateTolerance: m.lateTolerance,
      onchange: (changes) => {
        m.emit('feed', { id: this.id, ...changes })
        m.emit('chats') // в списке чатов меняется последнее сообщение
        this.syncPictures().catch(() => {}) // в новых сообщениях могут быть картинки
        this.syncNotes().catch(() => {}) // и ответы с заметками, записей которых на диске ещё нет
        this.syncFiles().catch(() => {}) // и файлы с голосовыми
        this._fedMore()
      }
    })
    await this.feed.ready()
    if (first.origin === null) first.origin = await this._origin(first)
    // Чат был здесь и раньше: ленту не держим, даже если первой записи базы на диске нет
    if (this.since !== null) await this._feed(first)
    // Картинки, не скачанные до прошлого выключения, ставятся на загрузку снова. Записи ответов и заметок тоже
    await this.syncPictures()
    await this.syncNotes()
    await this.syncFiles()

    this.opened = true
    await this.refresh()
    for (const part of this.parts.values()) {
      if (this.closed || part.logs !== null) continue
      part.logs = fetchLogs(part.base)
      // В докачанных журналах есть первые записи: по ним видно, через кого подключены устройства
      part.logs.done.then((whole) => (whole && !this.closed ? this.refresh() : null)).catch(() => {})
    }
  }

  // Лента изменилась. Чату на двоих добавить нечего, группа отвечает авторам (core/groupchat.js)
  _fedMore() {}

  // ------------------------------------------------------------------ кто прочитал (core/reads.js)

  // Говорит устройству на том конце, что мы прочитали из написанного его хозяином, и слушает то же о себе.
  // Верит ли ему чат, решил тот, кто зовёт
  _shareReads(link) {
    const m = this.messenger
    if (!m.profiles.tellsReads || !m.profiles.wantsReads(link.identity)) return
    link.say({ type: 'read', marks: this.feed.watchedOf(link.identity) }, 'read')
    if (link.read === null) return
    const own = (writer) => this.attached.some((part) => part.devices.some((d) => d.key === writer && d.identity === m.identity))
    this.feed
      .readBy(link.identity, link.read, own)
      .then((news) => {
        if (news && !this.closed) m.emit('feed', { id: this.id, added: 0, removed: 0, fixed: 0, noted: 0 })
      })
      .catch(() => {})
  }

  // Кто прочитал своё сообщение: [{ identity, at }]. Сами отметок не даём — и чужих не видим
  readersOf(entry) {
    const { identity, profiles } = this.messenger
    return entry.identity === identity && entry.event === undefined && profiles.tellsReads ? this.feed.readersOf(entry) : []
  }

  // Сколько их и когда прочитал первый: { count, at }; at = null — время неизвестно. null — никто
  readOf(entry) {
    const list = this.readersOf(entry)
    const times = list.map((one) => one.at).filter((at) => at !== null)
    return list.length === 0 ? null : { count: list.length, at: times.length === 0 ? null : Math.min(...times) }
  }

  // Чем лента этой переписки отличается от обычной (параметры Feed)
  get feedOptions() {
    return {}
  }

  // Ключ базы к этому времени уже занят за чатом (claim в core/messenger.js). У новой базы ключа ещё нет
  async _openPart(part) {
    const m = this.messenger
    part.base = await this._connect(m.store.namespace(part.ns), {
      key: part.key === null ? null : unhex(part.key),
      encryptionKey: unhex(part.encryptionKey),
      ackInterval: m.ackInterval,
      wakeup: m.wakeup
    })
    part.key = hex(part.base.key)
    m.claim(part.key, this)
    part.base.on('error', (err) => m.emit('warning', this.word + ' ' + this.id + ': ' + err.message))
    part.base.on('warning', (err) => m.emit('warning', this.word + ' ' + this.id + ': ' + err.message))
    const again = () => {
      part.dirty = true
      this.refresh().catch(() => {})
    }
    part.base.on('update', again)
    part.base.on('writable', again)
    // Картинки лежат в своём пространстве имён хранилища, рядом с базой, но не в ней
    part.pictures = new Pictures(m.store.namespace(part.ns.replace(/^chat-/, 'pictures-')), unhex(part.encryptionKey))
    this.parts.set(part.key, part)
    part.openedAt = Date.now()
    // Ищем собеседника и свои устройства по ключу каждой базы: отставшие знают только прежнюю
    m.swarm.join(part.base.discoveryKey, { server: true, client: true })
  }

  // Базы чата и остальное, что нужно помнить после смены ключа
  _store() {
    const bases = [...[...this.parts.values()].map((part) => part.record), ...this.strayed.values()]
    return this.messenger._put('line/' + this.id, { since: this.since, attachedAt: this.attachedAt, bases })
  }

  // Отпечатки журналов этой переписки в хранилище, чтобы стереть их с диска (core/erased.js):
  //   logs   журналы баз
  //   files  свои картинки и файлы
  //   named  чужие: их ключи взяты из сообщений, и кому они принадлежат на самом деле, неизвестно
  async logs() {
    const logs = new Set()
    const files = new Set()
    for (const part of this.parts.values()) {
      for (const log of await logsOf(part.base)) logs.add(log)
      for (const log of await part.pictures.logs()) files.add(log)
    }
    const named = [...(await this.feed.cores())].map((key) => hex(crypto.discoveryKey(unhex(key))))
    return { logs: [...logs], files: [...files], named: named.filter((log) => !files.has(log) && !logs.has(log)) }
  }

  _ns() {
    return 'chat-' + this.id + '-' + hex(crypto.randomBytes(8))
  }

  // Первая запись базы. Её может не быть на диске: устройство, которое догоняет историю разом, старые
  // журналы целиком не качает. Тогда просим её у сети, а пока null
  async _origin(part) {
    try {
      const origin = await this._start(part.base)
      if (origin !== null) return origin
    } catch (err) {
      part.broken = true
      return null
    }
    if (!part.seeking) {
      part.seeking = true
      this._start(part.base, { wait: true })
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

  async _drop(part, why) {
    this.messenger.emit('warning', this.word + ' ' + this.id + ': ' + why)
    await this._remove(part)
  }

  async _remove(part) {
    this.parts.delete(part.key)
    this.unfit.add(part.key)
    await this.messenger.swarm.leave(part.base.discoveryKey).catch(() => {})
    await part.close()
    this.messenger.free(part.key, this)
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

  // ------------------------------------------------------------------ состояние

  // Было ли устройство принято хотя бы в одну из баз чата
  get accepted() {
    return this.attached.some((part) => part.base.writable)
  }

  // База, из которой пришло сообщение ленты. У сообщений первой базы ключ в записи не стоит
  partOf(key) {
    return key ? this.parts.get(key) : this.parts.get(this.record.key)
  }

  // attach — (журналы картинок базы) => ссылка на картинку: картинка лежит рядом со своим сообщением.
  // extra — лишние поля ответа или заметки (core/notes.js), или (журналы картинок базы) => { text, fields }:
  // так отправляют файл и голосовое (core/attach.js), их байты тоже лежат рядом с сообщением
  async send(text, ts, attach = null, extra = null) {
    const part = await this.target()
    const image = attach === null ? null : await attach(part.pictures)
    if (typeof extra === 'function') {
      const built = await extra(part.pictures)
      text = built.text
      extra = built.fields
    }
    await part.base.append(ops.msg(text, ts, image, extra))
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

  // ------------------------------------------------------------------ файлы и голосовые

  // Проходит по сообщениям с файлом или голосовым, которых нет на диске (core/attach.js). Что уже лежит здесь
  // (своё, или скачанное до выключения), отмечает сразу. Голосовое и небольшой файл ставит на загрузку сам,
  // большой — только если человек попросил (fetchFile). Вызовы идут по очереди
  syncFiles() {
    if (this.filesRun !== null) {
      this.filesAgain = true
      return this.filesRun
    }
    this.filesRun = this._filesLoop().finally(() => {
      this.filesRun = null
    })
    return this.filesRun
  }

  async _filesLoop() {
    do {
      this.filesAgain = false
      if (this.closed) return
      let settled = 0
      for (const item of await this.feed.attachments()) {
        if (this.closed) return
        const part = this.partOf(item.base)
        if (part === undefined || this.fileJobs.has(item.pos) || item.state === 'bad') continue
        const ref = item.file || item.voice
        if (await part.pictures.has(ref)) {
          await this.feed.settleFile(item.pos, await this._check(part, item))
          settled++
          continue
        }
        if (item.state === 'idle') continue
        this._download(part, item)
      }
      if (settled > 0) this._pictureChanged()
    } while (this.filesAgain)
  }

  // Годно ли скачанное: голосовое должно быть звуком того вида, что в ссылке. Файл годен всякий:
  // его байты подписаны журналом автора, а что в них, ядро не судит
  async _check(part, item) {
    if (item.voice === undefined) return 'ready'
    const local = await part.pictures.load(item.voice, (bytes) => sniffAudio(bytes) === item.voice.mime)
    return local.state === 'ready' ? 'ready' : 'bad'
  }

  // Загрузка идёт в фоне и может ждать долго: пока в сети нет никого, у кого файл есть
  _download(part, item) {
    const ref = item.file || item.voice
    const job = { stop: () => {}, stopped: false }
    this.fileJobs.set(item.pos, job)
    part.pictures
      .download(ref, (bytes) => this._progress(item.pos, bytes, ref.byteLength))
      .then(async (run) => {
        job.stop = run.stop
        if (job.stopped) run.stop()
        const done = await run.done
        this.fileJobs.delete(item.pos)
        this.fileBytes.delete(item.pos)
        this.fileTold.delete(item.pos)
        if (!done || this.closed) return
        await this.feed.settleFile(item.pos, await this._check(part, item))
        this._pictureChanged()
      })
      .catch(() => {
        this.fileJobs.delete(item.pos)
        this.fileBytes.delete(item.pos)
      })
  }

  // Сколько байт уже здесь. Окну об этом говорится не чаще четырёх раз в секунду, а о конце — всегда
  _progress(pos, bytes, total) {
    this.fileBytes.set(pos, bytes)
    const now = Date.now()
    if (bytes < total && now - (this.fileTold.get(pos) || 0) < 250) return
    this.fileTold.set(pos, now)
    this.messenger.emit('transfer', { id: this.id, pos, done: bytes, total })
  }

  // Человек попросил скачать файл, который сам не скачивается
  async fetchFile(pos) {
    const state = await this.feed.fileState(pos)
    if (state === 'ready' || state === 'bad' || this.fileJobs.has(pos)) return
    await this.feed.settleFile(pos, 'asked')
    this._pictureChanged()
    await this.syncFiles()
  }

  // Человек остановил загрузку: файл остаётся недокачанным, скачанное не пропадает
  async stopFile(pos) {
    const state = await this.feed.fileState(pos)
    if (state === 'ready' || state === 'bad') return
    const job = this.fileJobs.get(pos)
    if (job !== undefined) {
      job.stopped = true
      job.stop()
    }
    await this.feed.settleFile(pos, 'idle')
    this._pictureChanged()
  }

  // ------------------------------------------------------------------ ответы и заметки

  // Ответы и заметки (core/notes.js), записей которых из журнала автора на диске ещё нет. Так бывает, когда
  // переписка пришла разом, видом базы, без журналов. Что уже на диске, вносит в ленту сразу; остального ждёт
  // из сети и вносит, когда придёт. Вызовы идут по очереди
  syncNotes() {
    if (this.notesRun !== null) {
      this.notesAgain = true
      return this.notesRun
    }
    this.notesRun = this._notesLoop().finally(() => {
      this.notesRun = null
    })
    return this.notesRun
  }

  async _notesLoop() {
    do {
      this.notesAgain = false
      if (this.closed) return
      let resolved = 0
      for (const { pos, writer, number, base } of await this.feed.pending()) {
        if (this.closed) return
        const part = this.partOf(base)
        if (part === undefined || this.awaiting.has(pos)) continue
        const op = await readNode(part.base, writer, number).catch(() => null)
        if (op !== null) {
          if (await this.feed.resolve(pos, op)) resolved++
          continue
        }
        // Ждать можно долго: пока в сети нет никого, у кого журнал автора есть
        const wait = fetchNode(part.base, writer, number)
        this.awaiting.set(pos, wait)
        wait.done
          .then(async (found) => {
            this.awaiting.delete(pos)
            if (found === null || this.closed) return
            if (await this.feed.resolve(pos, found)) this._noted()
          })
          .catch(() => this.awaiting.delete(pos))
      }
      if (resolved > 0) this._noted()
    } while (this.notesAgain)
  }

  // Ответ или заметка встали на место: окну пора перечитать ленту, а списку чатов — последнее сообщение
  _noted() {
    this.messenger.emit('feed', { id: this.id, added: 0, removed: 0, fixed: 0, noted: 1 })
    this.messenger.emit('chats')
    this.syncFiles().catch(() => {}) // ответ или вложение могли принести файл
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
    if (this.filesRun !== null) await this.filesRun.catch(() => {})
    for (const job of this.fileJobs.values()) {
      job.stopped = true
      job.stop()
    }
    for (const wait of this.awaiting.values()) wait.stop()
    if (this.notesRun !== null) await this.notesRun.catch(() => {})
    for (const wait of [...this.awaiting.values()]) await wait.done.catch(() => {})
    if (this.feed !== null) await this.feed.close().catch(() => {})
    for (const part of this.parts.values()) await part.close()
  }
}

module.exports = { Thread, Part }
