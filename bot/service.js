// Запрос к службе (GitHub, Jira) и что делать, когда она не отвечает.
//
// Прокси Node сам не замечает: чтобы бот ходил через него, задают NODE_USE_ENV_PROXY=1 и HTTPS_PROXY (README).
const { t } = require('../core/lang')

const MAX_ANSWER = 8 * 1024 * 1024
const TIMEOUT = 30 * 1000

// wait — через сколько миллисекунд спрашивать снова, если служба это сказала
class Trouble extends Error {
  constructor(text, wait = null) {
    super(text)
    this.wait = wait
  }
}

async function readLimited(response) {
  const parts = []
  let size = 0
  for await (const part of response.body || []) {
    size += part.byteLength
    if (size > MAX_ANSWER) throw new Trouble(t('ответ больше {maxAnswer} МБ', { maxAnswer: MAX_ANSWER / 1024 / 1024 }))
    parts.push(part)
  }
  return Buffer.concat(parts).toString('utf8')
}

// Служба просит подождать: Retry-After — секунды или дата, x-ratelimit-reset — время, когда запросы снова будут
function pause(headers, now) {
  const after = headers.get('retry-after')
  if (after !== null) {
    const ms = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - now
    if (Number.isFinite(ms)) return Math.max(1000, ms)
  }
  if (headers.get('x-ratelimit-remaining') === '0') {
    const ms = Number(headers.get('x-ratelimit-reset')) * 1000 - now
    if (Number.isFinite(ms)) return Math.max(1000, ms)
  }
  return null
}

const REASONS = {
  401: () => t('токен не принят: он неверный или истёк'),
  403: () => t('доступа нет: у токена не хватает прав'),
  404: () => t('такого там нет, или у токена нет доступа'),
  429: () => t('слишком много запросов')
}

// Ответ: { status, data, headers, at }. at — время по часам службы: свои часы у бота могут и врать. 304 — нового нет
async function ask(url, { headers = {}, timeout = TIMEOUT, now = Date.now } = {}) {
  let response
  let text
  try {
    response = await fetch(url, { headers: { 'User-Agent': 'kot-bot', ...headers }, signal: AbortSignal.timeout(timeout) })
    text = await readLimited(response)
  } catch (err) {
    if (err instanceof Trouble) throw err
    // Настоящая причина у fetch лежит глубже: «fetch failed» ничего не говорит
    const reason = err.name === 'TimeoutError' ? t('нет ответа {timeout} секунд', { timeout: timeout / 1000 }) : (err.cause && (err.cause.code || err.cause.message)) || err.message
    throw new Trouble(t('не отвечает: {reason}', { reason }))
  }
  const date = Date.parse(response.headers.get('date') || '')
  const at = Number.isFinite(date) ? date : now()
  if (response.status === 304) return { status: 304, data: null, headers: response.headers, at }
  if (!response.ok) {
    const wait = [403, 429, 503].includes(response.status) ? pause(response.headers, at) : null
    const known = REASONS[wait !== null ? 429 : response.status]
    const reason = known === undefined ? t('ответ {status}', { status: response.status }) : known()
    throw new Trouble(reason + ' (' + response.status + ')', wait)
  }
  try {
    return { status: response.status, data: JSON.parse(text), headers: response.headers, at }
  } catch {
    throw new Trouble(t('ответ — не JSON. Верен ли адрес?'))
  }
}

module.exports = { ask, Trouble }
