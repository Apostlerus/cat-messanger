// Папка бота и его настройки.
//
//   identity.secret   секрет личности бота (core/identity.js). Открытый: бот поднимается сам, без человека, и спросить
//                     код-пароль ему не у кого. Папку читает только тот, под кем бот работает
//   bot.json          настройки: их пишут команды (bot/main.js), можно править и руками. Паролей и токенов в них нет:
//                     у приёма сообщений — отпечаток ключа, у служб — где токен лежит (env:ИМЯ или file:ФАЙЛ)
//   state.json        что бот помнит сам: к каким группам привязаны источники и о чём он уже рассказал
//   core/             ядро: журналы переписки, зашифрованы секретом
//
// Настройки:
//   name      как бота зовут
//   language  на каком языке он говорит: ru или en; нет — ru
//   owners    адреса хозяев. Чат бот заводит только с ними и в группы вступает только по их приглашению
//   listen    где ждать сообщений от своих скриптов: { host, port }
//   sources   откуда брать сообщения и в какую группу их нести:
//     { name, group, type: 'hook', key, calls }                       присылают сами (bot/hooks.js)
//     { name, group, type: 'github', repo, token, what, every, api }  бот спрашивает GitHub (bot/github.js)
//     { name, group, type: 'jira', url, jql, email, token, every }    бот спрашивает Jira (bot/jira.js)
const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')
const { decodeAddress, encodeAddress } = require('../core/codec')
const { isName, cleanName, MAX_NAME } = require('../core/base')
const { t } = require('../core/lang')

const PORT = 8787
const WHAT = ['issues', 'pulls', 'releases', 'runs']
const MAX_SOURCES = 100
// Чаще раза в минуту службы не спрашиваем
const MIN_EVERY = 60
const MAX_EVERY = 24 * 60 * 60

const homeOf = (dir) => path.resolve(dir || process.env.KOT_BOT_HOME || path.join(os.homedir(), '.kot-bot'))
const hashOf = (token) => crypto.createHash('sha256').update(String(token)).digest('hex')

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max

// Этот же компьютер: по нему можно и без https
const isLoopback = (host) => host === 'localhost' || host === '[::1]' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host)

// Адрес службы. По http токен виден каждому на пути, поэтому такой адрес нужно разрешить нарочно
function serviceUrl(text, { http = false } = {}) {
  let url
  try {
    url = new URL(text)
  } catch {
    throw new Error(t('«{text}» — не адрес. Нужен вида https://jira.example.com', { text }))
  }
  if (url.username !== '' || url.password !== '') throw new Error(t('Логин и пароль в адресе не нужны: для них есть токен'))
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (http || isLoopback(url.hostname)))) {
    throw new Error(t('Адрес {host} без https: токен был бы виден в сети. Если это ваша внутренняя сеть, поставьте источнику "http": true', { host: url.host }))
  }
  return url.origin + url.pathname.replace(/\/+$/, '')
}

function token(value, where) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || !/^(env:[A-Za-z_][A-Za-z0-9_]*|file:.+)$/.test(value)) {
    throw new Error(t('{where}: сам токен в настройки не пишут. Укажите, где он лежит: "env:ИМЯ_ПЕРЕМЕННОЙ" или "file:имя-файла"', { where }))
  }
  return value
}

function every(value, where) {
  if (value === undefined || value === null) return null
  if (!Number.isSafeInteger(value) || value < MIN_EVERY || value > MAX_EVERY) throw new Error(t('{where}: every — от {minEvery} до {maxEvery} секунд', { where, minEvery: MIN_EVERY, maxEvery: MAX_EVERY }))
  return value
}

// Проверенный источник: только нужные поля
function checkSource(value) {
  if (!isObject(value)) throw new Error(t('Источник записан неверно'))
  if (!isText(value.name, MAX_NAME)) throw new Error(t('У источника нет имени (name)'))
  const where = t('Источник «{name}»', { name: value.name })
  if (!isText(value.group, MAX_NAME)) throw new Error(t('{where}: не сказано, в какую группу нести сообщения (group)', { where }))
  const base = { name: value.name, type: value.type, group: cleanName(value.group) }
  if (value.type === 'hook') {
    if (typeof value.key !== 'string' || !/^[0-9a-f]{64}$/.test(value.key)) throw new Error(t('{where}: нет отпечатка ключа. Заведите источник командой hook', { where }))
    return { ...base, key: value.key, calls: value.calls !== false }
  }
  if (value.type === 'github') {
    if (typeof value.repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(value.repo)) throw new Error(t('{where}: repo — это «владелец/репозиторий»', { where }))
    const what = value.what === undefined ? WHAT : value.what
    if (!Array.isArray(what) || what.length === 0 || !what.every((one) => WHAT.includes(one))) throw new Error(t('{where}: what — список из {list}', { where, list: WHAT.join(', ') }))
    const api = serviceUrl(value.api === undefined ? 'https://api.github.com' : value.api, { http: value.http === true })
    return { ...base, repo: value.repo, what: WHAT.filter((one) => what.includes(one)), api, token: token(value.token, where), every: every(value.every, where) }
  }
  if (value.type === 'jira') {
    if (!isText(value.jql, 2000)) throw new Error(t('{where}: нет запроса (jql), например "project = KOT"', { where }))
    if (value.email !== undefined && value.email !== null && !isText(value.email, 200)) throw new Error(t('{where}: email записан неверно', { where }))
    const place = token(value.token, where)
    if (place === null) throw new Error(t('{where}: Jira без токена не отвечает. Нужен token', { where }))
    return { ...base, url: serviceUrl(value.url, { http: value.http === true }), jql: value.jql, email: value.email || null, token: place, every: every(value.every, where) }
  }
  throw new Error(t('{where}: вид бывает hook, github или jira', { where }))
}

// Проверенные настройки. Ошибка называет, что поправить
function checkConfig(value) {
  if (!isObject(value)) throw new Error(t('Настройки записаны неверно'))
  const name = cleanName(value.name)
  if (!isName(name)) throw new Error(t('Имя бота (name) — от 1 до {maxName} знаков', { maxName: MAX_NAME }))
  const language = value.language === undefined ? 'ru' : value.language
  if (language !== 'ru' && language !== 'en') throw new Error(t('Язык бота (language) — ru или en'))
  if (!Array.isArray(value.owners) || value.owners.length === 0) throw new Error(t('Не сказано, чей это бот (owners): нужен хотя бы один адрес из Kot'))
  const owners = [...new Set(value.owners.map((address) => encodeAddress(decodeAddress(address))))]
  const listen = isObject(value.listen) ? value.listen : {}
  const host = listen.host === undefined ? '127.0.0.1' : listen.host
  const port = listen.port === undefined ? PORT : listen.port
  if (!isText(host, 200) || !Number.isInteger(port) || port < 0 || port > 65535) throw new Error(t('listen записан неверно: { "host": "127.0.0.1", "port": {port} }', { port: PORT }))
  const list = value.sources === undefined ? [] : value.sources
  if (!Array.isArray(list) || list.length > MAX_SOURCES) throw new Error(t('sources — это список, не больше {maxSources}', { maxSources: MAX_SOURCES }))
  const sources = list.map(checkSource)
  const names = sources.map((source) => source.name)
  const twice = names.find((one, i) => names.indexOf(one) !== i)
  if (twice !== undefined) throw new Error(t('Источников с именем «{twice}» два: имена должны различаться', { twice }))
  return { name, language, owners, listen: { host, port }, sources }
}

// Папка бота на диске
class Home {
  constructor(dir) {
    this.dir = homeOf(dir)
    this.config = path.join(this.dir, 'bot.json')
    this.secret = path.join(this.dir, 'identity.secret')
    this.state = path.join(this.dir, 'state.json')
    this.core = path.join(this.dir, 'core')
  }

  get ready() {
    return fs.existsSync(this.secret)
  }

  create() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
  }

  // Сначала рядом и целиком на диск, потом на место прежнего: оборванная запись не испортит ни секрета, ни настроек
  _write(file, text) {
    const tmp = file + '.tmp'
    const fd = fs.openSync(tmp, 'w', 0o600)
    try {
      fs.writeSync(fd, text)
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(tmp, file)
  }

  writeSecret(secret) {
    if (this.ready) throw new Error(t('В папке {dir} бот уже есть', { dir: this.dir }))
    this._write(this.secret, secret)
  }

  readSecret() {
    if (!this.ready) throw new Error(t('В папке {dir} бота ещё нет. Сначала команда init', { dir: this.dir }))
    return fs.readFileSync(this.secret, 'utf8')
  }

  // Настройки как записаны: команды дописывают их, не трогая остального
  rawConfig() {
    let text
    try {
      text = fs.readFileSync(this.config, 'utf8')
    } catch {
      throw new Error(t('В папке {dir} нет настроек. Сначала команда init', { dir: this.dir }))
    }
    try {
      return JSON.parse(text)
    } catch (err) {
      throw new Error(t('Файл bot.json испорчен: {message}', { message: err.message }))
    }
  }

  readConfig() {
    return checkConfig(this.rawConfig())
  }

  writeConfig(config) {
    checkConfig(config)
    this._write(this.config, JSON.stringify(config, null, 2) + '\n')
  }

  readState() {
    try {
      const state = JSON.parse(fs.readFileSync(this.state, 'utf8'))
      if (isObject(state) && isObject(state.groups) && isObject(state.told)) return { groups: state.groups, told: state.told }
    } catch {
      // Файла нет или он испорчен: бот начнёт счёт новостей заново
    }
    return { groups: {}, told: {} }
  }

  writeState(state) {
    this._write(this.state, JSON.stringify(state))
  }

  // Токен по его месту. Читается каждый раз: файл могли заменить, и перезапускать ради этого бота незачем
  token(place) {
    if (place === null) return null
    if (place.startsWith('env:')) {
      const value = process.env[place.slice(4)]
      if (!value) throw new Error(t('Нет переменной {name} с токеном', { name: place.slice(4) }))
      return value.trim()
    }
    const file = path.resolve(this.dir, place.slice(5))
    try {
      return fs.readFileSync(file, 'utf8').trim()
    } catch {
      throw new Error(t('Не прочитан файл с токеном: {file}', { file }))
    }
  }
}

module.exports = { Home, checkConfig, hashOf, isLoopback, serviceUrl, PORT, WHAT }
