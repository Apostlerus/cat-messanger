// Удалённые группы: как они исчезают с устройства (с 0.24.1).
//
// Удалить можно группу, в которой человека уже нет: он вышел или его исключили. Запись о группе при этом остаётся,
// с отметкой gone (core/groups.js): по ней группа удаляется и на других своих устройствах, а устройство, которое
// об удалении ещё не знает, её не вернёт. Всё остальное стирается с диска:
//   - лента и список баз группы;
//   - ключи. Без них не прочесть и того, что ещё не стёрто;
//   - журналы: базы, вид, свои и скачанные картинки и файлы.
// У остальных участников не меняется ничего. Файл, который человек послал, а другие скачать ещё не успели, с этого
// устройства они уже не получат.
//
// Запись о выходе. Человек мог выйти, когда в сети никого не было: тогда о выходе знает только он. Сотри мы её —
// остальные считали бы его участником и дальше, и ключ группы не сменился бы. Поэтому база, в которой она
// записана, остаётся открытой (но нигде не показывается), пока запись не окажется на устройстве другого участника.
// Картинки и файлы стираются сразу, не дожидаясь этого. Исключённому сообщать нечего: у него стирается сразу всё.
//
// Чужие картинки. Ключ журнала с картинкой стоит в сообщении, а написать его мог кто угодно, в том числе назвать
// журнал, который нужен другому чату: удалили бы группу — испортился бы тот чат. Поэтому такой журнал стирается,
// только если его не называет и не держит никто ещё (_spared).
//
// Записи в хранилище устройства, пока удаление не доведено до конца (Kot могли закрыть на середине):
//   erased/<имя группы>   { id, logs, files, named, last }
//     id      имя группы в хранилище: под ним лежит её лента
//     logs    отпечатки журналов баз; files — своих картинок и файлов; named — чужих, по ссылкам из сообщений
//     last    база с записью о выходе: { key, encryptionKey, ns, writer, index, people }. writer, index — журнал
//             и номер записи, people — кто был в группе. null — сообщать нечего
//   loose                 true — стёрто, а место на диске ещё не освобождено (_squeeze)
const b4a = require('b4a')

const { hex, unhex, logsOf } = require('./base')
const { openGroup } = require('./groupbase')

// Как часто смотреть, дошла ли запись о выходе
const LOOK = 1000
// Сколько записей ленты стирать за раз
const CHUNK = 500
// Сколько ждать, прежде чем сжимать хранилище: стирают обычно в два приёма, а то и несколько групп подряд
const SQUEEZE = 2000

class Erased {
  constructor(messenger) {
    this.m = messenger
    this.list = new Map() // имя группы -> то же, что на диске, и ещё base и log, если база открыта
    this.queue = Promise.resolve()
    this.timer = null
    this.squeeze = null
    this.squeezing = Promise.resolve()
    this.shut = new Set() // журналы, которые стираются прямо сейчас
    this.asked = new Set() // ответы собеседникам на запрос журнала, которые ещё готовятся
    this.closed = false
  }

  // Собеседник на связи может запросить журнал посреди стирания. Corestore открыл бы его заново, не нашёл на диске
  // и секунд восемь считал бы испорченным: всё это время группа не открылась бы, если позвали снова, а хранилище не
  // закрылось бы. Поэтому на запросы о таком журнале не отвечаем. Открытого способа для этого нет, _attachMaybe —
  // внутренний метод Corestore. Если он исчезнет с обновлением, это заметит проверка (test/erased.js)
  guard(store) {
    const attach = store._attachMaybe
    if (typeof attach !== 'function') return
    store._attachMaybe = async (muxer, discoveryKey) => {
      if (this.shut.has(hex(discoveryKey))) return
      const run = attach.call(store, muxer, discoveryKey)
      this.asked.add(run)
      try {
        await run
      } finally {
        this.asked.delete(run)
      }
    }
  }

  _locked(fn) {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => {})
    return run
  }

  // Стирание не удалось. План остаётся на диске, и следующий запуск попробует снова
  _warn(err) {
    if (!this.closed) this.m.emit('warning', 'удалённая группа: ' + err.message)
  }

  // Продолжает то, что не успели до прошлого выключения. Чаты к этому времени открыты: по ним видно, какие журналы нужны
  async open() {
    const prefix = 'erased/'
    for (const { key, value } of await this.m.db.range({ gte: prefix, lt: 'erased0' })) {
      await this._locked(() => this._begin({ ...value, gid: key.slice(prefix.length) })).catch((err) => this._warn(err))
    }
    if ((await this.m.db.get('loose')) === true) this._squeeze()
  }

  // Группы, из которых мы вышли, а знают об этом ещё не все: по ним ждут каналы к участникам (core/handover.js)
  get waiting() {
    return [...this.list.values()].filter((one) => one.base !== undefined).map((one) => one.gid)
  }

  // Что понадобится, чтобы стереть группу: узнать это можно, только пока она открыта
  async plan(chat) {
    return { gid: chat.gid, id: chat.id, ...(await chat.logs()), last: chat.parting() }
  }

  // Записывает план вместе с записью о группе: либо есть и то и другое, либо ничего
  write(batch, { gid, ...value }) {
    batch.put('erased/' + gid, value)
    batch.del('line/' + value.id)
  }

  // Закрывает группу и стирает её. План к этому времени на диске
  async bury(chat, plan) {
    const m = this.m
    m.chats.delete(chat.id)
    m.calls.dropChat(chat)
    m.handover.drop(chat.gid)
    for (const part of chat.parts.values()) await m.swarm.leave(part.base.discoveryKey).catch(() => {})
    await chat.close()
    for (const key of chat.parts.keys()) m.free(key, chat)
    await this._locked(() => this._begin(plan)).catch((err) => this._warn(err))
  }

  // Группу открывают снова: человека опять позвали. Значит, о его выходе знают, и ждать больше нечего
  async release(gid) {
    await this._locked(async () => {
      const one = this.list.get(gid)
      if (one !== undefined) await this._finish(one)
    })
  }

  async _begin(one) {
    if (this.closed) return
    const m = this.m
    this.list.set(one.gid, one)
    await this._wipeFeed(one.id)
    await this._purgeFiles(one)
    if (one.last === null) return this._finish(one)

    const { key, encryptionKey, ns, writer } = one.last
    m.claim(key, one)
    const base = await openGroup(m.store.namespace(ns), {
      key: unhex(key),
      encryptionKey: unhex(encryptionKey),
      ackInterval: m.ackInterval,
      wakeup: m.wakeup
    })
    base.on('error', (err) => this._warn(err))
    base.on('warning', (err) => this._warn(err))
    one.log = base.store.get({ key: unhex(writer), writable: false })
    await one.log.ready()
    one.base = base
    m.swarm.join(base.discoveryKey, { server: true, client: true })
    m.handover.refresh()
    if (this.timer === null) {
      this.timer = setInterval(() => this._look(), LOOK)
      this.timer.unref?.()
    }
  }

  _look() {
    for (const one of this.list.values()) {
      if (one.base === undefined || !this._heard(one)) continue
      this._locked(() => this._finish(one)).catch((err) => this._warn(err))
    }
  }

  // Есть ли запись о выходе у другого участника. Своё второе устройство не в счёт: группу стирает и оно. Чьё
  // устройство на том конце, видно по каналам kot/chats
  _heard({ log, last }) {
    const links = this.m.handover.met().filter((link) => last.people.includes(link.identity))
    return log.peers.some((peer) => {
      if (peer.remoteContiguousLength <= last.index && peer.remoteBitfield.get(last.index) !== true) return false
      return links.some((link) => b4a.equals(link.connection.remotePublicKey, peer.remotePublicKey))
    })
  }

  async _finish(one) {
    if (this.closed || this.list.get(one.gid) !== one) return
    const m = this.m
    const logs = new Set(one.logs)
    if (one.base !== undefined) {
      // Пока мы ждали, в базе могли появиться новые журналы
      for (const log of await logsOf(one.base)) logs.add(log)
      await m.swarm.leave(one.base.discoveryKey).catch(() => {})
      await this._close(one)
      m.free(one.last.key, one)
      m.handover.drop(one.gid)
    }
    await this._purge(logs, { force: true })
    const batch = m.db.batch()
    batch.del('erased/' + one.gid)
    batch.put('loose', true)
    await batch.flush()
    this.list.delete(one.gid)
    if (this.waiting.length === 0) {
      clearInterval(this.timer)
      this.timer = null
    }
    this._squeeze()
    m.emit('erased', { gid: one.gid })
  }

  async _close(one) {
    const { base, log } = one
    one.base = undefined
    await log.close().catch(() => {})
    await base.close().catch(() => {})
  }

  // ------------------------------------------------------------------ стирание

  async _wipeFeed(id) {
    const { db } = this.m
    for (;;) {
      const list = await db.range({ gte: 'feed/' + id + '/', lt: 'feed/' + id + '0', limit: CHUNK })
      if (list.length === 0) return
      const batch = db.batch()
      for (const { key } of list) batch.del(key)
      await batch.flush()
    }
  }

  async _purgeFiles(one) {
    await this._purge(one.files, { force: true })
    if (one.named.length > 0) {
      const spared = await this._spared(one)
      // Без force: журнал, который сейчас открыт кем-то ещё, останется
      await this._purge(one.named.filter((log) => !spared.has(log)))
    }
    if (one.files.length + one.named.length > 0) this._squeeze()
  }

  // Стёртое занимает место, пока хранилище не сожмёт свои файлы, а само оно может не делать этого очень долго.
  // Просим сделать это сейчас: работа идёт в фоне, читать и писать не мешает. На 4,5 ГБ она заняла 11 секунд
  _squeeze() {
    clearTimeout(this.squeeze)
    if (this.closed) return
    this.squeeze = setTimeout(() => {
      this.squeezing = this.squeezing.then(() => this._compact()).catch((err) => this._warn(err))
    }, SQUEEZE)
    this.squeeze.unref?.()
  }

  // Прервать сжатие нельзя, а закрывать хранилище посреди него тоже: close его дожидается. Не успели до
  // выключения — отметка loose осталась, и следующий запуск сожмёт снова
  async _compact() {
    const { db, store } = this.m
    if (this.closed) return
    await db.compact()
    if (this.closed) return
    await store.storage.compact()
    if (this.closed) return
    const batch = db.batch()
    batch.del('loose')
    await batch.flush()
  }

  async _purge(logs, opts) {
    const list = [...logs]
    for (const log of list) this.shut.add(log)
    try {
      // Запросы, которые пришли раньше, пусть сначала закончатся
      await Promise.allSettled([...this.asked])
      await this.m.store.purge(list.map((log) => ({ discoveryKey: unhex(log) })), opts)
    } finally {
      for (const log of list) this.shut.delete(log)
    }
  }

  // Отпечатки журналов, которые нужны не этой группе
  async _spared(one) {
    const m = this.m
    const out = new Set(await m.keyring.logs())
    for (const chat of m.chats.values()) {
      const { logs, files, named } = await chat.logs()
      for (const log of [...logs, ...files, ...named]) out.add(log)
    }
    for (const other of this.list.values()) if (other !== one) for (const log of other.logs) out.add(log)
    return out
  }

  async close() {
    this.closed = true
    clearInterval(this.timer)
    clearTimeout(this.squeeze)
    await this.queue
    await this.squeezing
    for (const one of this.list.values()) if (one.base !== undefined) await this._close(one)
  }
}

module.exports = { Erased }
