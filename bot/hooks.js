// Приём сообщений от своих скриптов и программ по HTTP:
//
//   POST http://127.0.0.1:8787/hook/<ключ>    в теле — текст или JSON (bot/format.js)
//
// Ключ у каждого источника свой: по нему видно, в какую группу нести. Это 32 случайных байта, и знает его только тот,
// кому его дали; в настройках бота лежит отпечаток. Ключ можно прислать и заголовком: Authorization: Bearer <ключ> —
// тогда его не будет в адресе, а значит, и в журналах программ на пути.
//
// По умолчанию бот слушает только этот компьютер. Слушать всю сеть можно (listen в bot.json), но соединение здесь
// без шифрования: в чужой сети перед ботом нужен свой https.
//
// Ответы: 200 — сообщение в группе; 400 — в присланном нет текста; 404 — такого ключа нет; 413 — слишком длинно;
// 429 — слишком часто; 503 — бот ещё не в группе.
const http = require('http')
const { decode, textOf } = require('./format')
const { hashOf } = require('./config')
const { t } = require('../core/lang')

const MAX_BODY = 256 * 1024
// Столько сообщений в минуту от одного источника: скрипт, который зациклился, не должен завалить группу навсегда —
// записи в чате хранят все участники
const PER_MINUTE = 30
const MINUTE = 60 * 1000

class Refusal extends Error {
  constructor(status, text, headers = {}) {
    super(text)
    this.status = status
    this.headers = headers
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const parts = []
    let size = 0
    req.on('data', (part) => {
      size += part.byteLength
      if (size > MAX_BODY) return reject(new Refusal(413, t('Слишком длинно: не больше {maxBody} КБ', { maxBody: MAX_BODY / 1024 }), { Connection: 'close' }))
      parts.push(part)
    })
    req.on('end', () => resolve(Buffer.concat(parts)))
    req.on('error', reject)
    req.on('close', () => reject(new Refusal(400, t('Соединение оборвалось'))))
  })
}

class Hooks {
  // sources  () — нынешние источники из настроек
  // deliver  (источник, текст) — отнести в группу; ошибка с полем status — ответ с этим кодом
  constructor({ sources, deliver, log, now = Date.now }) {
    Object.assign(this, { sources, deliver, log, now })
    this.times = new Map() // имя источника -> когда приходили последние сообщения
    this.server = http.createServer({ headersTimeout: 10000, requestTimeout: 20000, maxHeaderSize: 16 * 1024 }, (req, res) => this._answer(req, res))
  }

  listen({ host, port }) {
    return new Promise((resolve, reject) => {
      this.server.once('error', (err) => {
        reject(err.code === 'EADDRINUSE' ? new Error(t('Порт {port} занят другой программой. Поменяйте listen в bot.json', { port })) : err)
      })
      this.server.listen({ host, port }, () => {
        this.server.removeAllListeners('error')
        this.server.on('error', (err) => this.log(t('приём сообщений: {message}', { message: err.message })))
        resolve(this.server.address().port)
      })
    })
  }

  close() {
    return new Promise((resolve) => {
      if (!this.server.listening) return resolve()
      this.server.close(() => resolve())
      this.server.closeAllConnections()
    })
  }

  async _answer(req, res) {
    const say = (status, text, headers = {}) => {
      if (res.headersSent || res.destroyed) return
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers })
      res.end(text + '\n')
    }
    try {
      await this._take(req)
      say(200, 'ok')
    } catch (err) {
      if (err.status === undefined) this.log(t('приём сообщений: {message}', { message: err.message }))
      say(err.status || 500, err.status === undefined ? t('Не вышло, подробности в журнале бота') : err.message, err.headers)
    }
  }

  async _take(req) {
    const { pathname } = new URL(req.url, 'http://bot')
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '')
    const inPath = /^\/hook\/([^/]+)\/?$/.exec(pathname)
    const key = inPath !== null ? inPath[1] : pathname === '/hook' && bearer !== null ? bearer[1] : null
    // Нет ключа и чужой ключ — один ответ: по нему не понять, есть ли здесь что-нибудь
    const source = key === null ? undefined : this.sources().find((one) => one.type === 'hook' && one.key === hashOf(key))
    if (source === undefined) throw new Refusal(404, t('Здесь ничего нет'))
    if (req.method !== 'POST') throw new Refusal(405, t('Сообщения присылают методом POST'), { Allow: 'POST' })
    const body = await readBody(req)
    let text
    try {
      const type = req.headers['content-type']
      text = textOf(type, decode(type, body))
    } catch (err) {
      throw new Refusal(400, err.message)
    }
    if (text === '') throw new Refusal(400, t('Нет текста: пришлите его как есть или как {"text": "…"}'))
    this._pace(source.name)
    await this.deliver(source, text)
  }

  _pace(name) {
    const now = this.now()
    const times = (this.times.get(name) || []).filter((at) => now - at < MINUTE)
    this.times.set(name, times)
    if (times.length >= PER_MINUTE) {
      throw new Refusal(429, t('Слишком часто: не больше {perMinute} сообщений в минуту', { perMinute: PER_MINUTE }), { 'Retry-After': String(Math.ceil((times[0] + MINUTE - now) / 1000)) })
    }
    times.push(now)
  }
}

module.exports = { Hooks, Refusal, MAX_BODY, PER_MINUTE }
