// Раз за разом спрашивает одну службу и несёт новости в группу.
//
// С первого раза бот ничего не рассказывает: всё, что было до него, — не новости. Дальше он помнит, когда спрашивал и о
// чём рассказал. Запоминает после отправки: если бот упадёт между ними, сообщение придёт дважды, зато не пропадёт.
// Случившееся, пока бот был выключен, он расскажет, когда вернётся.
//
// Новости за один раз идут одним сообщением: после долгого перерыва их бывает много.
const { Refusal } = require('./hooks')
const { t } = require('../core/lang')

const MINUTE = 60 * 1000
// Новость бывает видна у службы не сразу, поэтому смотрим и немного назад. Рассказанное дважды отсеет seen
const SPARE = 10 * MINUTE
const KEEP = 24 * 60 * MINUTE
const AT_ONCE = 10
// Служба не отвечает: ждём вдвое дольше после каждой неудачи, но не дольше получаса, если она сама не просит больше
const MAX_WAIT = 30 * MINUTE
const MAX_ASKED = 6 * 60 * MINUTE
// Молчит дольше — бот говорит об этом хозяину: иначе тишина в группе выглядела бы так, будто новостей нет
const ALARM = 60 * MINUTE

class Poller {
  // source   источник из настроек
  // id       о чём он спрашивает. Сменилось — счёт новостей начинается заново
  // read     ({ since, now }) → { title, events, at, commit } (bot/github.js, bot/jira.js)
  // every    как часто спрашивать, мс
  // memory   { get, set } — что бот помнит об этом источнике: { id, start, since, seen }
  // present  () — в группе ли бот. Пока нет, службу не спрашиваем
  // deliver  (источник, текст)
  // alarm    (текст) — сказать хозяину
  constructor({ source, id, read, every, memory, present, deliver, log, alarm, now = Date.now }) {
    Object.assign(this, { source, id, read, every, memory, present, deliver, log, alarm, now })
    this.timer = null
    this.running = null
    this.closed = false
    this.failures = 0
    this.failedAt = null
    this.alarmed = false
    this.told = '' // о какой неудаче уже сказано в журнале
  }

  start() {
    this._plan(0)
  }

  async close() {
    this.closed = true
    clearTimeout(this.timer)
    await this.running
  }

  _plan(wait) {
    if (this.closed) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.tick().then((next) => this._plan(next)), wait)
  }

  // Спросить сейчас. Отвечает, через сколько спрашивать снова; ошибки остаются здесь
  tick() {
    if (this.running === null) {
      this.running = this._tick()
        .catch((err) => this._failed(err))
        .finally(() => {
          this.running = null
        })
    }
    return this.running
  }

  async _tick() {
    if (!(await this.present())) return this.every
    const now = this.now()
    const old = this.memory.get()
    const known = old !== undefined && old.id === this.id ? old : null
    const { title, events, at, commit } = await this.read({ since: known === null ? now : known.since, now })
    if (this.closed) return this.every
    const record = known === null ? { id: this.id, start: at, since: at, seen: {} } : known

    const news = new Map()
    for (const event of events.sort((a, b) => a.at - b.at)) {
      if (event.at > record.start && event.at > record.since - SPARE && !Object.hasOwn(record.seen, event.key)) news.set(event.key, event)
    }
    if (news.size > 0) await this.deliver(this.source, digest(title, [...news.values()]))

    const seen = {}
    for (const [key, when] of Object.entries(record.seen)) if (when > at - KEEP) seen[key] = when
    for (const { key, at: when } of news.values()) seen[key] = when
    this.memory.set({ ...record, since: Math.max(record.since, at), seen })
    commit()
    this._answered()
    return this.every
  }

  _answered() {
    if (this.failures > 0) this.log(t('{name}: снова отвечает', { name: this._name() }))
    if (this.alarmed) this.alarm(t('{name} снова отвечает.', { name: this._name() }))
    this.failures = 0
    this.failedAt = null
    this.alarmed = false
    this.told = ''
  }

  _failed(err) {
    if (this.closed) return this.every
    // Бота вывели из группы, пока он спрашивал: служба ни при чём
    if (err instanceof Refusal) {
      this.log(this._name() + ': ' + err.message)
      return this.every
    }
    this.failures++
    if (this.failedAt === null) this.failedAt = this.now()
    if (this.told !== err.message) this.log(this._name() + ': ' + err.message)
    this.told = err.message
    if (!this.alarmed && this.now() - this.failedAt >= ALARM) {
      this.alarmed = true
      this.alarm(t('{name} уже час не даёт новостей: {message}. Пробую дальше.', { name: this._name(), message: err.message }))
    }
    const wait = Math.min(MAX_WAIT, this.every * 2 ** Math.min(this.failures, 10))
    return Math.max(this.every, wait, Math.min(MAX_ASKED, err.wait || 0))
  }

  _name() {
    return t('Источник «{name}»', { name: this.source.name })
  }
}

function digest(title, news) {
  const last = news.slice(-AT_ONCE)
  const head = [title, news.length > last.length ? t('Новостей {count}, вот последние {shown}', { count: news.length, shown: last.length }) : null].filter(Boolean)
  return [...(head.length > 0 ? [head.join('\n')] : []), ...last.map((event) => event.text)].join('\n\n')
}

module.exports = { Poller }
