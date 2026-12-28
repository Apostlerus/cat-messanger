// Какая из личных баз человека нынешняя и как устройство переходит из одной в другую.
//
// Личная база (core/account.js) зашифрована одним ключом. Отозванное устройство этот ключ знает, поэтому
// отзыв — это новая база с новым ключом: в неё переносится всё содержимое прежней, а ключ получают все свои
// устройства, кроме отозванного. Прежняя после этого закрывается, и писать в неё больше некому.
//
// Как о новой базе узнают остальные. Каждое своё устройство, встретив другое, говорит ему, в какой базе
// работает само (core/handover.js). Встретиться они могут и по прежней базе: устройство продолжает искать
// своих по ключам всех прежних баз.
//
// Чья база верна, решают списки отозванных. У базы он свой и не меняется никогда, поэтому все устройства,
// в каком бы порядке ни встречались, приходят к одной и той же:
//   - в той базе отозваны все, кто в нашей, и ещё кто-то: переходим в неё;
//   - отозваны одни и те же (одно устройство отозвали сразу с двух): верна та, у которой ключ меньше;
//   - в каждой есть кто-то, кого нет в другой: то из двух устройств, у чьей базы ключ меньше, заводит
//     третью, где отозваны и те, и другие.
// У первой базы человека такого списка нет: отзыв в ней был записью, и ключ после него не менялся. Если
// он в ней есть, ключ знает отозванное устройство, и она меняется на новую при первом же запуске.
//
// Переход: новая база открывается рядом с прежней, устройство входит в неё по справке, дописывает то, чего
// в ней нет (что записало само, пока о ней не знало), и только потом переключается. До этого оно читает
// прежнюю, но не пишет в неё: её читает и отозванное.
//
// В хранилище устройства (core/localdb.js) две записи. account — первая база: { key, encryptionKey }, после
// создания не меняется. Всё дальнейшее ложится в keyring. Отдельно — ради возврата на прежнюю сборку: обновление,
// которое не запустилось, откатывается само (core/updates.js). Сборки до 0.4.0 знают только account и продолжат
// работать в первой базе, как отставшее устройство; ключ новой базы они бы приняли за ключ первой и не открыли её.
// Запись keyring:
//   key, encryptionKey   нынешняя база
//   ns                   её пространство имён в хранилище журналов
//   past                 ключи прежних баз
//   next                 база, в которую устройство переходит: { key, encryptionKey, ns, gone }
//   told                 другое своё устройство сказало, что это отозвано
const crypto = require('hypercore-crypto')
const account = require('./account')
const { Handover } = require('./handover')
const { closeBase, within, hex, unhex, isKey, readOne, proofChain, logsOf } = require('./base')
const { t } = require('./lang')

// Запись входа повторяется не чаще, чем раз в столько миллисекунд
const JOIN_RETRY = 3000
// Сколько запись человека (имя, подпись) ждёт, пока кончится переход. Обычно он занимает секунду-другую
const MOVE_WAIT = 8000
// Сколько один шаг перехода ждёт данных новой базы, прежде чем отпустить очередь
const READ_WAIT = 2000
// Сколько выход ждёт того, что ещё делается с личной базой
const FINISH_WAIT = 2000

const isSubset = (a, b) => a.every((key) => b.includes(key))

class Keyring {
  // messenger  ядро (core/messenger.js): хранилище, сеть, ключи устройства
  constructor(messenger) {
    this.messenger = messenger
    this.record = null
    this.base = null // нынешняя база
    this.next = null // база, в которую переходим
    this.joinAt = 0
    this.unfit = new Set() // базы, которые предлагали, а они не подошли: второй раз не открываем
    this.topics = new Set() // по каким базам ищем свои устройства в сети
    this.queue = Promise.resolve()
    this.closing = null
    this.waiting = new Set()
    this.chain = proofChain(hex(messenger.device.proof))
    this.handover = new Handover({
      protocol: 'kot/devices',
      device: messenger.device,
      accept: (identity) => identity === messenger.identity,
      keys: () => this._keys(),
      onmeet: () => this.review(),
      onmessage: (link, message) => this._receive(link, message),
      onleave: () => messenger.profiles.soon(),
      onproof: (connection) => messenger.meet(connection),
      onfault: (err) => messenger.emit('warning', 'канал к своему устройству: ' + err.message)
    })
  }

  // Действия с личной базой, которые меняют её или саму базу, идут по одному: запись, сделанная
  // во время смены ключа, иначе осталась бы в прежней базе
  locked(fn) {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => {})
    return run
  }

  // Ключ сменился, а новая база ещё не получена
  get moving() {
    return this.next !== null
  }

  get told() {
    return this.record !== null && this.record.told === true
  }

  // ------------------------------------------------------------------ открытие

  // У первого устройства база создаётся, у подключённого открывается по ключам из секрета (paired)
  async open(paired) {
    const m = this.messenger
    let record = (await m.db.get('keyring')) || (await m.db.get('account'))
    if (record === null) {
      record =
        paired !== null
          ? { key: hex(paired.key), encryptionKey: hex(paired.encryptionKey) }
          : { key: null, encryptionKey: hex(crypto.randomBytes(32)) }
      // Ключ шифрования записываем до создания базы: если запуск оборвётся посередине,
      // следующий откроет ту же базу тем же ключом
      await m._put('account', record)
    }
    this.record = record
    this.base = await this._open(record)
    this.openedAt = Date.now()

    if (record.key === null) {
      if ((await readOne(this.base, 'meta/init')) === null) {
        await this.base.append(account.ops.init(this.base, m.device))
      }
      this.record = { ...record, key: hex(this.base.key) }
      await m._put('account', this.record)
    }
    // Прошлый запуск кончился посреди перехода: продолжаем
    if (this.record.next) this.next = await this._openNext(this.record.next)
    this._announce()
  }

  async _open({ key, encryptionKey, ns = 'account' }) {
    const m = this.messenger
    const base = await account.openAccount(m.store.namespace(ns), {
      key: key === null ? null : unhex(key),
      encryptionKey: unhex(encryptionKey),
      ackInterval: m.ackInterval,
      wakeup: m.wakeup
    })
    base.on('error', (err) => m.emit('warning', 'личная база: ' + err.message))
    base.on('warning', (err) => m.emit('warning', 'личная база: ' + err.message))
    base.on('update', () => m.reconcile().catch(() => {}))
    base.on('writable', () => m.reconcile().catch(() => {}))
    return base
  }

  async _openNext(record) {
    return { record, base: await this._open(record), reading: false }
  }

  async _save(record) {
    await this.messenger._put('keyring', record)
    this.record = record
  }

  _keys() {
    const keys = [this.record.key, ...(this.record.past || [])]
    if (this.next !== null) keys.push(this.next.record.key)
    return keys
  }

  // Отпечатки журналов личной базы в хранилище, прежних тоже: их нельзя стереть вместе с чужим (core/erased.js)
  async logs() {
    const out = this._keys().map((key) => hex(crypto.discoveryKey(unhex(key))))
    for (const base of [this.base, ...(this.next === null ? [] : [this.next.base])]) out.push(...(await logsOf(base)))
    return out
  }

  // Свои устройства находят друг друга по ключу личной базы. Отставшие знают только прежний
  _announce() {
    for (const key of this._keys()) {
      if (this.topics.has(key)) continue
      this.topics.add(key)
      this.messenger.swarm.join(crypto.discoveryKey(unhex(key)), { server: true, client: true })
    }
    this.handover.refresh()
  }

  // ------------------------------------------------------------------ записи человека

  // Выполняет запись fn(база), когда личная база готова: переход закончен, устройство в неё вошло
  async write(fn) {
    await this._moved(MOVE_WAIT)
    return this.locked(() => {
      if (this.messenger.revoked !== null) throw new Error(t('Это устройство отозвано'))
      if (this.moving) {
        throw new Error(t('Ключ списка ваших устройств сменился, а новый список ещё не получен. Откройте Kot на другом своём устройстве и повторите'))
      }
      if (!this.base.writable) throw new Error(t('Это устройство ещё не вошло в список ваших устройств'))
      return fn(this.base)
    })
  }

  // Ждёт конца перехода, но не дольше timeout
  _moved(timeout) {
    if (!this.moving) return Promise.resolve()
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        this.waiting.delete(done)
        resolve()
      }
      const timer = setTimeout(done, timeout)
      this.waiting.add(done)
    })
  }

  // ------------------------------------------------------------------ отзыв и смена ключа

  // Какие свои устройства подключило это: сразу или через другие. Устройство, о котором неизвестно,
  // через кого оно подключено, тоже сюда попадает: спросить о нём надёжнее
  dependents(snap, device) {
    const out = []
    for (const [key, d] of snap.own) {
      if (d.keep !== null || key === device || key === this.messenger.deviceKey) continue
      if (d.chain === null || d.chain.includes(device)) out.push(key)
    }
    return out
  }

  // Отзывает устройства devices (hex): заводит новую базу без них. Остальные, кого они подключили, остаются своими.
  // Вызывать под замком (locked)
  async revoke(snap, devices) {
    const gone = this._gone(snap)
    for (const device of devices) gone.set(device, { keep: [], name: snap.names.get(device) })
    await this._renew(snap, gone)
  }

  // Ключ базы знает отозванное устройство: отзыв записан в самой базе, а не до её создания
  exposed(snap) {
    return snap.version !== account.RENEWED && account.goneOf(snap).size > 0
  }

  // Отозванные в том виде, в каком их переносят и отдают другим: Map «устройство -> { keep, name }»
  _gone(snap) {
    return new Map([...account.goneOf(snap)].map(([device, keep]) => [device, { keep, name: snap.names.get(device) }]))
  }

  async _renew(snap, gone) {
    // Справка, которую выписало отозванное, остаётся в силе у тех, кого человек оставил, и у этого устройства
    const mine = this.messenger.deviceKey
    const stay = [...account.knownOf(snap)].filter((key) => !gone.has(key))
    for (const [device, entry] of gone) {
      const keep = new Set(entry.keep.filter((key) => !gone.has(key)))
      for (const key of stay) {
        const { chain } = snap.own.get(key)
        if (chain === null || chain.includes(device)) keep.add(key)
      }
      if (this.chain.includes(device)) keep.add(mine)
      gone.set(device, { ...entry, keep: [...keep] })
    }

    const record = { key: null, encryptionKey: hex(crypto.randomBytes(32)), ns: this._ns() }
    const past = [...new Set([...(this.record.past || []), ...snap.past, this.record.key])]
    const base = await this._open(record)
    try {
      // Всё содержимое ложится одной записью: оборвётся запуск — останется прежняя база, а не половина новой
      await base.append(account.renewal(base, this.messenger.device, snap, { gone, past }))
    } catch (err) {
      await base.close().catch(() => {})
      throw err
    }
    await this._switch(base, { ...record, key: hex(base.key) }, past)
  }

  _ns() {
    return 'account-' + hex(crypto.randomBytes(8))
  }

  // Новая база становится нынешней, прежняя закрывается
  async _switch(base, { key, encryptionKey, ns }, past) {
    const old = this.base
    const snap = await account.read(base)
    const record = { key, encryptionKey, ns, past: past.filter((k) => k !== key) }
    await this.messenger._put('keyring', record)
    // Ключ и список отозванных меняются разом, без ожидания между ними: иначе review успел бы
    // отдать новый ключ по прежнему списку, то есть и отозванному устройству
    this.record = record
    this.base = base
    this.next = null
    this.messenger.moved(snap)
    this._announce()
    this._release()
    await old.close().catch(() => {})
  }

  _release() {
    for (const done of [...this.waiting]) done()
  }

  // ------------------------------------------------------------------ переход в базу, о которой сказали

  async _move({ key, encryptionKey, gone }) {
    await this._dropNext()
    const next = { key, encryptionKey, ns: this._ns(), gone }
    await this._save({ ...this.record, next })
    this.next = await this._openNext(next)
    this.joinAt = 0
    this._announce()
  }

  async _dropNext() {
    if (this.next === null) return
    const { base } = this.next
    this.next = null
    this._release()
    await this._save({ ...this.record, next: undefined })
    await base.close().catch(() => {})
  }

  // Содержимое новой базы или null. Часть её могла ещё не дойти, и тогда чтение ждёт того, у кого она есть,
  // а ждать можно долго: устройство с новой базой ушло из сети. Очередь из-за этого держать нельзя:
  // в ней и записи человека, и запуск приложения. Когда данные придут, ядро пройдёт ещё раз
  async _readNext() {
    const next = this.next
    if (next.reading) return null
    next.reading = true
    let late = false
    const reading = account.read(next.base).finally(() => {
      next.reading = false
      if (late && !this.messenger.closed) this.messenger.reconcile().catch(() => {})
    })
    const snap = await within(reading, READ_WAIT)
    late = snap === null
    return snap
  }

  // Шаг перехода. Вызывается на каждом проходе ядра, под замком
  async advance() {
    if (this.next === null) return
    const { base, record } = this.next
    let there = await this._readNext()
    if (there === null || !there.ready) return // данных ещё нет: ждём того, у кого они есть

    // Что нам предложили, и что оказалось в базе, — не всегда одно и то же: верим базе
    const here = await account.read(this.base)
    const gone = account.goneOf(there)
    const fits = there.identity === this.messenger.identity && there.version === account.RENEWED && isSubset([...account.goneOf(here).keys()], [...gone.keys()])
    if (!fits) {
      this.unfit.add(record.key)
      this.messenger.emit('warning', 'личная база: предложенная база не подошла')
      return this._dropNext()
    }
    if (account.barred(this.chain, gone)) return this._tell()

    if (!there.devices.some((d) => d.key === hex(base.local.key))) {
      if (Date.now() - this.joinAt < JOIN_RETRY) return
      this.joinAt = Date.now()
      await account.join(base, this.messenger.device)
      there = await this._readNext()
    }
    if (there === null || !base.writable || !there.devices.some((d) => d.key === hex(base.local.key))) return

    const rest = here.ready ? account.missing(here, there) : []
    if (rest.length > 0) await base.append(rest)
    await this._switch(base, record, [...new Set([...(this.record.past || []), ...there.past, this.record.key])])
  }

  // Другое своё устройство сказало, что это отозвано. Запоминаем: после перезапуска без сети
  // узнать об этом было бы не от кого
  async _tell() {
    await this._dropNext()
    await this._save({ ...this.record, told: true })
    this.messenger.reconcile().catch(() => {})
  }

  // ------------------------------------------------------------------ встреча со своими

  // Кому мы верим: отозванные и свои известные устройства по тому, что знаем сейчас.
  // Подключённое устройство базы могло ещё не получить, но тех, через кого оно подключено, знает по справке
  trusted() {
    const snap = this.messenger.snapshot
    const gone = snap === null ? new Map() : account.goneOf(snap)
    const known = snap === null ? new Set() : account.knownOf(snap)
    for (const device of this.chain) known.add(device)
    if (this.next !== null) for (const { device, keep } of this.next.record.gone) gone.set(device, keep)
    return { gone, known }
  }

  // Говорит каждому своему устройству на связи то, что ему положено знать, и разбирает то, что сказали они.
  // Вызывается после каждого прохода ядра: что известно об устройствах, могло измениться
  review() {
    const m = this.messenger
    if (this.record === null || m.snapshot === null || m.revoked !== null || this.told) return
    const { gone, known } = this.trusted()
    for (const link of this.handover.met()) {
      if (account.barred(link.chain, gone)) {
        link.say({ type: 'gone' })
        continue
      }
      if (!account.trusts(link.chain, gone, known)) continue
      // Отозванное устройство само может сказать такое про нас, поэтому слушаем только того, кому верим
      if (link.gone) {
        this.locked(() => this._tell()).catch(() => {})
        return
      }
      link.say({ type: 'keys', ...this._offer() })
      m.groups.share(link)
      m.pins.share(link)
      m.levels.share(link)
      m.tabs.share(link)
      m.guests.share(link)
      m.profiles.soon()
      // Сравниваем снова, только если с прошлого раза что-то изменилось: их база, наша или список отозванных
      const pair = link.offer === null ? '' : [link.offer.key, this.record.key, this.next === null ? '' : this.next.record.key, gone.size].join('|')
      if (pair === link.judged) continue
      link.judged = pair
      this.locked(() => this._consider(link)).catch((err) => {
        link.judged = '' // не получилось: на следующем проходе сравним снова
        if (!m.closed) m.emit('warning', 'личная база: ' + err.message)
      })
    }
  }

  // В какой базе работает это устройство. Посреди перехода — уже новая: она верна, хотя мы в неё ещё не вошли
  _offer() {
    if (this.next !== null) {
      const { key, encryptionKey, gone } = this.next.record
      return { key, encryptionKey, gone }
    }
    const gone = [...this._gone(this.messenger.snapshot)].map(([device, { keep, name }]) => ({ device, keep, name }))
    return { key: this.record.key, encryptionKey: this.record.encryptionKey, gone }
  }

  // Верим ли своему устройству на том конце: оно не отозвано и подключено тем, кому мы верим
  trustsLink(link) {
    const m = this.messenger
    if (this.record === null || m.snapshot === null || m.revoked !== null || link.device === null || link.gone) return false
    const { gone, known } = this.trusted()
    return !account.barred(link.chain, gone) && account.trusts(link.chain, gone, known)
  }

  _receive(link, message) {
    // Профиль и аватарка (core/profiles.js): слушаем только устройство, которому верим
    if (message.type === 'me' || message.type === 'avatar-get' || message.type === 'avatar') {
      if (this.trustsLink(link)) this.messenger.profiles.heard(link, message, true)
      // Как и у собеседников: профиль, пришедший до того, как устройство признано, разберём позже
      else if (message.type === 'me' && link.keeps) link.profileLater = message
      return
    }
    // Закреплённые чаты (core/pins.js): тоже только от устройства, которому верим; раньше — разберём потом
    if (message.type === 'pins') {
      if (this.trustsLink(link)) this.messenger.pins.heard(message)
      else if (link.keeps) link.pinsLater = message
      return
    }
    // О чём уведомлять в чатах (core/levels.js) — так же
    if (message.type === 'levels') {
      if (this.trustsLink(link)) this.messenger.levels.heard(message)
      else if (link.keeps) link.levelsLater = message
      return
    }
    // Свои вкладки (core/tabs.js) — так же
    if (message.type === 'tabs') {
      if (this.trustsLink(link)) this.messenger.tabs.heard(message)
      else if (link.keeps) link.tabsLater = message
      return
    }
    // Приглашения в Kot и кто по ним просится (core/guests.js) — так же
    if (message.type === 'guests') {
      if (this.trustsLink(link)) this.messenger.guests.heard(message)
      else if (link.keeps) link.guestsLater = message
      return
    }
    if (message.type === 'gone') {
      link.gone = true
    } else if (message.type === 'group') {
      if (!isKey(message.group)) return
      link.keep('group' + message.group, message)
    } else {
      if (message.type !== 'keys' || !isKey(message.key) || !isKey(message.encryptionKey) || !Array.isArray(message.gone)) return
      const gone = message.gone
        .filter((d) => d && isKey(d.device))
        .map((d) => ({ device: d.device, keep: Array.isArray(d.keep) ? d.keep.filter(isKey) : [], name: typeof d.name === 'string' ? d.name : undefined }))
      link.gone = false
      link.offer = { key: message.key, encryptionKey: message.encryptionKey, gone }
    }
    this.review()
  }

  // Сравнивает базу, в которой работает другое своё устройство, со своей (правило — в начале файла)
  async _consider(link) {
    const offer = link.offer
    if (offer === null || this.messenger.closed || this.told || this.messenger.revoked !== null) return
    // Новая база появляется только при отзыве. Пустой список отозванных — у первой, а она у всех своих одна
    if (offer.gone.length === 0 || this.unfit.has(offer.key)) return
    const target = this.next === null ? this.record : this.next.record
    if (offer.key === target.key || offer.key === this.record.key || (this.record.past || []).includes(offer.key)) return

    const snap = await account.read(this.base)
    const ours = new Set([...account.goneOf(snap).keys(), ...(this.next === null ? [] : this.next.record.gone.map((d) => d.device))])
    const theirs = offer.gone.map((d) => d.device)
    const sealed = this.next !== null || snap.version === account.RENEWED
    const covers = isSubset([...ours], theirs)

    if (covers && (theirs.length > ours.size || !sealed || offer.key < target.key)) {
      await this._move(offer)
      this.messenger.reconcile().catch(() => {})
      return
    }
    if (covers || isSubset(theirs, [...ours])) return // верна наша база, другое устройство перейдёт в неё само
    // Разошлись: с двух устройств отозвали разных. Посреди перехода третью базу не заводим: содержимого
    // новой у нас ещё нет. Когда переход кончится, review вернётся к этому снова
    if (this.next !== null || !snap.ready) return
    if (offer.key < target.key) return // третью заведёт другое устройство
    const gone = this._gone(snap)
    for (const { device, keep, name } of offer.gone) {
      const mine = gone.get(device)
      gone.set(device, { keep: [...new Set([...(mine ? mine.keep : []), ...keep])], name: mine && mine.name ? mine.name : name })
    }
    await this._renew(snap, gone)
    this.messenger.reconcile().catch(() => {})
  }

  // ------------------------------------------------------------------ закрытие

  // Перед выходом: доделывает начатое. То, что ждёт данных, которых здесь нет, само не кончится, а за ним стоят и чаты,
  // и «Сохранённые»: его обрывает закрытая база
  async finish() {
    if ((await within(this.queue.then(() => true), FINISH_WAIT)) === null) await this.close()
  }

  close() {
    if (this.closing === null) this.closing = this._close()
    return this.closing
  }

  async _close() {
    this.handover.close()
    this._release()
    if (this.next !== null) await closeBase(this.next.base)
    if (this.base !== null) await closeBase(this.base)
    await this.queue
  }
}

module.exports = { Keyring }
