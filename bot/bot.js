// Бот: Kot без окна на всегда включённой машине, обычный участник группы.
//
// Сервера у Kot нет, поэтому и уведомления служб в группу приносит не сервер, а такой же участник, как все: у него своя
// личность, свой адрес и своя копия переписки. Отсюда две стороны:
//   - бот всегда на связи и отдаёт переписку тем, кто не бывает в сети одновременно;
//   - бот может прочесть всё, что пишут в его группах. Поэтому для уведомлений лучше отдельная группа.
//
// Кого слушается. Хозяева названы адресами в настройках (bot/config.js). Чат бот заводит только с ними, и в группы
// вступает, только если зовут они. Остальным не отвечает, даже если ссылка на бота попала к ним. Команд из переписки
// он не выполняет: настраивают его на той машине, где он стоит.
//
// Группу бот не ведёт. Когда ведущий выходит, Kot передаёт группу тому, кто на связи, а бот на связи всегда. Получив
// её, он тут же передаёт её человеку: иначе звать новых было бы некому.
const Messenger = require('../core/messenger')
const { Home } = require('./config')
const { clip } = require('./format')
const { Hooks, Refusal } = require('./hooks')
const { Poller } = require('./poller')
const github = require('./github')
const jira = require('./jira')
const { setLanguage, t } = require('../core/lang')

const READERS = {
  github: { create: github.createGithub, pace: github.pace, id: ({ api, repo }) => 'github ' + api + ' ' + repo.toLowerCase() },
  jira: { create: jira.createJira, pace: jira.pace, id: ({ url, jql }) => 'jira ' + url + ' ' + jql }
}
const about = () => t('Бот. Приносит сообщения служб, видит всю переписку группы')
const hello = () => t('Я бот. Позовите меня в группу, куда носить сообщения: нажмите на название группы → «Позвать людей».\n\nПомните: в группе я вижу всю переписку, как любой участник.')
// Дела с людьми сверяем и по часам: событие могло прийти раньше, чем дело стало возможным
const REVIEW = 60 * 1000

class Bot {
  // dir        папка бота
  // bootstrap  свои узлы DHT; null — общая сеть
  // log        (строка) — журнал. Ни текстов сообщений, ни ключей в нём нет
  // core       параметры ядра сверх обычных: их задают проверки
  constructor({ dir, bootstrap = null, log = () => {}, core = {}, now = Date.now }) {
    this.home = new Home(dir)
    this.log = log
    this.now = now
    this.options = { bootstrap, ...core }
    this.app = null
    this.config = null
    this.state = { groups: {}, told: {} }
    this.pollers = new Map() // имя источника -> { text, poller }
    this.said = new Set() // о чём в журнале сказано один раз
    this.running = null
    this.again = false
    this.timer = null
    this.port = null
    this.closing = null
    this.hooks = new Hooks({ sources: () => this.config.sources, deliver: (source, text) => this.deliver(source, text), log, now })
  }

  async start() {
    this.config = this.home.readConfig()
    setLanguage(this.config.language)
    this.state = this.home.readState()
    const app = new Messenger({ storage: this.home.core, secret: this.home.readSecret(), deviceName: t('Бот'), ...this.options })
    app.on('warning', (text) => this.log(t('ядро: {text}', { text })))
    try {
      await app.ready()
      this.app = app
      await this._introduce()
      this.port = await this.hooks.listen(this.config.listen)
    } catch (err) {
      await app.close().catch(() => {})
      // Так хранилище говорит, что папку уже держит другая программа
      if (/could not be locked/.test(err.message)) throw new Error(t('Этот бот уже запущен: папку {dir} держит другая программа', { dir: this.home.dir }))
      throw err
    }
    app.on('guests', () => this.review())
    app.on('chats', () => this.review())
    this.timer = setInterval(() => this.review(), REVIEW)
    this._arrange()
    await this.review()
  }

  close() {
    if (this.closing === null) this.closing = this._close()
    return this.closing
  }

  async _close() {
    clearInterval(this.timer)
    await this.hooks.close()
    for (const { poller } of this.pollers.values()) await poller.close()
    await this.running
    if (this.app !== null) await this.app.close()
  }

  get address() {
    return this.app.profile().address
  }

  // Настройки на диске поменяли. С ошибкой в них бот работает по прежним
  async reload() {
    if (this.closing !== null) return
    let next
    try {
      next = this.home.readConfig()
    } catch (err) {
      this.log(t('Новые настройки не приняты, работаю по прежним. {message}', { message: err.message }))
      return
    }
    const { host, port } = this.config.listen
    if (next.listen.host !== host || next.listen.port !== port) this.log(t('Адрес приёма сменится после перезапуска'))
    this.config = next
    setLanguage(next.language)
    await this._introduce()
    this._arrange()
    this.log(t('Настройки перечитаны, источников: {count}', { count: next.sources.length }))
    await this.review()
  }

  async _introduce() {
    const profile = this.app.profile()
    if (profile.name !== this.config.name) await this.app.setName(this.config.name)
    if (profile.about !== about()) await this.app.profiles.setMine({ about: about() })
  }

  // ------------------------------------------------------------------ источники

  // Запускает новые, останавливает убранные и изменённые
  _arrange() {
    const wanted = new Map(this.config.sources.filter(({ type }) => READERS[type] !== undefined).map((source) => [source.name, source]))
    for (const [name, { text, poller }] of this.pollers) {
      if (wanted.has(name) && JSON.stringify(wanted.get(name)) === text) continue
      this.pollers.delete(name)
      poller.close().catch(() => {})
    }
    for (const [name, source] of wanted) {
      if (this.pollers.has(name)) continue
      const { create, pace, id } = READERS[source.type]
      const poller = new Poller({
        source,
        id: id(source),
        read: create({ source, token: () => this.home.token(source.token) }),
        every: (source.every || pace(source)) * 1000,
        memory: {
          get: () => this.state.told[name],
          set: (record) => {
            this.state.told[name] = record
            this._save()
          }
        },
        present: () => this._present(source),
        deliver: (from, text) => this.deliver(from, text),
        log: this.log,
        alarm: (text) => this._tellOwners(text),
        now: this.now
      })
      this.pollers.set(name, { text: JSON.stringify(source), poller })
      poller.start()
    }
    // О том, чего в настройках больше нет, помнить незачем
    const names = new Set(this.config.sources.map((source) => source.name))
    for (const part of [this.state.groups, this.state.told]) for (const name of Object.keys(part)) if (!names.has(name)) delete part[name]
    this._save()
  }

  _save() {
    this.home.writeState(this.state)
  }

  // Группа источника: { chat, trouble }. Находят её по названию, но один раз: дальше бот помнит саму группу. Иначе
  // кто-нибудь переименовал бы свою группу в «Дежурство» и получал бы чужие сообщения
  async _find({ name, group }) {
    const joined = (await this.app.listChats()).filter((chat) => chat.group !== null && !chat.group.saved && chat.state === 'ready')
    const bound = this.state.groups[name]
    if (bound !== undefined && bound.title === group) {
      const chat = joined.find((one) => one.group.key === bound.key)
      return chat === undefined ? { chat: null, trouble: t('Бота нет в группе «{group}»: позовите его снова', { group }) } : { chat, trouble: null }
    }
    const same = joined.filter((chat) => chat.group.title === group)
    if (same.length === 0) return { chat: null, trouble: t('Бот не состоит в группе «{group}»', { group }) }
    if (same.length > 1) return { chat: null, trouble: t('Групп «{group}» у бота {count}: переименуйте лишнюю', { group, count: same.length }) }
    this.state.groups[name] = { title: group, key: same[0].group.key }
    this._save()
    return { chat: same[0], trouble: null }
  }

  // Отнести текст в группу источника. Людей зовёт только свой скрипт, и то если ему не запретили: названия задач
  // в GitHub и Jira пишет кто угодно
  async deliver(source, text) {
    const { chat, trouble } = await this._find(source)
    if (chat === null) throw new Refusal(503, trouble)
    await this.app.send(chat.id, clip(text), { calls: source.type === 'hook' && source.calls })
    this.log(t('«{name}» → «{title}», знаков: {count}', { name: source.name, title: chat.group.title, count: text.length }))
  }

  // В группе ли бот. Пока нет, служб он не спрашивает — и говорит об этом в журнале, но один раз
  async _present(source) {
    const { chat, trouble } = await this._find(source)
    const key = 'absent ' + source.name
    if (chat !== null) this.said.delete(key)
    else this._once(key, t('Источник «{name}» ждёт. {trouble}', { name: source.name, trouble }))
    return chat !== null
  }

  _tellOwners(text) {
    for (const owner of this.config.owners) {
      this._chatWith(owner)
        .then((chat) => (chat === null ? null : this.app.send(chat.id, text)))
        .catch((err) => this.log(t('хозяину не написать: {message}', { message: err.message })))
    }
  }

  // ------------------------------------------------------------------ люди

  async _chatWith(address) {
    return (await this.app.listChats()).find((chat) => chat.group === null && chat.peer === address) || null
  }

  // Сверить всё, что касается людей: кто просится, кто зовёт, не досталась ли боту группа. Вызовы сливаются
  review() {
    if (this.closing !== null) return Promise.resolve()
    this.again = true
    if (this.running === null) {
      this.running = this._loop().finally(() => {
        this.running = null
      })
    }
    return this.running
  }

  async _loop() {
    while (this.again && this.closing === null) {
      this.again = false
      for (const step of [() => this._guests(), () => this._invites(), () => this._leads(), () => this._door()]) {
        try {
          await step()
        } catch (err) {
          if (this.closing === null) this.log(err.message)
        }
      }
    }
  }

  _once(key, text) {
    if (this.said.has(key)) return
    this.said.add(key)
    this.log(text)
  }

  async _guests() {
    for (const { address } of this.app.guests.state().guests) {
      if (!this.config.owners.includes(address)) {
        this._once('guest ' + address, t('Просится не хозяин, не отвечаю: {address}', { address }))
        continue
      }
      const { id } = await this.app.guests.accept(address)
      this.log(t('Хозяин на связи, чат с ним заведён'))
      await this.app.send(id, hello())
    }
  }

  async _invites() {
    for (const { id, state, group } of await this.app.listChats()) {
      if (state !== 'invited') continue
      if (group.by === null || !this.config.owners.includes(group.by.address)) {
        this._once('group ' + group.key, t('В группу «{title}» зовёт не хозяин, не отвечаю', { title: group.title }))
        continue
      }
      await this.app.groups.answer(id, true)
      this.log(t('Вступаю в группу «{title}»', { title: group.title }))
    }
  }

  async _leads() {
    const me = this.address
    for (const { id, state, group } of await this.app.listChats()) {
      if (group === null || group.saved || state !== 'ready' || !group.leading) continue
      const others = group.people.filter((person) => person.member && person.address !== me).map((person) => person.address)
      const heir = others.find((address) => this.config.owners.includes(address)) || others.find((address) => address === group.successor) || others[0]
      if (heir === undefined) continue
      await this.app.groups.hand(id, heir)
      this.log(t('Группа «{title}» досталась боту, передаю её человеку', { title: group.title }))
    }
  }

  // Приглашение нужно, пока не пришёл последний из хозяев. Потом оно отключается: просить чат больше некому
  async _door() {
    const chats = await this.app.listChats()
    const missing = this.config.owners.filter((owner) => !chats.some((chat) => chat.group === null && chat.peer === owner && chat.peerJoined))
    if (missing.length > 0) {
      const invite = await this.app.guests.invite()
      this._once('invite ' + invite + missing.join(), t('Жду хозяина. В Kot откройте меню → «Войти по приглашению» и вставьте строку:\n\n{invite}\n', { invite }))
    } else if (this.app.guests.state().invite !== null) await this.app.guests.stop()
  }
}

module.exports = { Bot }
