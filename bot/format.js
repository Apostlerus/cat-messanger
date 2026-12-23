// Текст сообщений бота: разобрать присланное и привести в порядок чужое.
//
// Присылают по-разному, и всё это понятно боту:
//   curl -d 'Сборка упала'                     просто текст, хотя curl и называет его формой
//   { "text": "…" }                            JSON, как у входящих вебхуков Slack. Их умеют слать Grafana, Jenkins,
//                                              Alertmanager, Uptime Kuma и другие
//   payload={ "text": "…" }                    то же формой, старый способ Slack
// В JSON понимается и разметка Slack: <!here> и <!channel> зовут, как @here и @all, <адрес|слова> — ссылка.

const { t } = require('../core/lang')

const MAX_LENGTH = 8000
const MAX_LINE = 200

const cut = (text, max) => {
  const signs = [...text]
  return signs.length <= max ? text : signs.slice(0, max - 1).join('') + '…'
}

// Управляющие знаки и знаки, меняющие направление письма: ими подделывают вид текста. Перевод строки остаётся
const plain = (text) => String(text).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')

// Чужое название в одну строку: заголовок задачи, имя человека
const line = (text, max = MAX_LINE) => cut(plain(text === null || text === undefined ? '' : text).replace(/\s+/gu, ' ').trim(), max)

const clip = (text) => {
  const clean = plain(text).trim()
  return clean.length <= MAX_LENGTH ? clean : cut(clean.slice(0, MAX_LENGTH), MAX_LENGTH - 20) + '\n' + t('(дальше обрезано)')
}

const SIGNS = { '&lt;': '<', '&gt;': '>', '&amp;': '&' }

function fromSlack(text) {
  return String(text)
    .replace(/<([^<>|]+)(?:\|([^<>]*))?>/g, (all, what, label = '') => {
      if (/^!here$/.test(what)) return '@here'
      if (/^!(channel|everyone)$/.test(what)) return '@all'
      if (/^[@#!]/.test(what)) return label
      if (!/^(https?|mailto):/i.test(what)) return all
      if (label === '' || label === what) return what
      return label + ' (' + what + ')'
    })
    .replace(/&(?:lt|gt|amp);/g, (sign) => SIGNS[sign])
}

function fromJson(data) {
  if (data === null || typeof data !== 'object') return ''
  const out = []
  const add = (value) => {
    if (typeof value === 'string' && value.trim() !== '') out.push(fromSlack(value).trim())
  }
  add(data.text)
  // Вложения Slack: в них главное кладут Grafana и Alertmanager
  for (const one of Array.isArray(data.attachments) ? data.attachments.slice(0, 20) : []) {
    if (one === null || typeof one !== 'object') continue
    const before = out.length
    add(one.pretext)
    add(typeof one.title === 'string' && typeof one.title_link === 'string' ? one.title + '\n' + one.title_link : one.title)
    add(one.text)
    if (out.length === before) add(one.fallback)
  }
  return out.join('\n')
}

// Что прислали → текст сообщения. Пустая строка — сообщения в присланном нет
function textOf(type, body) {
  const kind = String(type || '').split(';')[0].trim().toLowerCase()
  const parse = (text) => {
    try {
      return fromJson(JSON.parse(text))
    } catch {
      throw new Error(t('Это не JSON'))
    }
  }
  if (kind === 'application/json') return clip(parse(body))
  if (kind === 'application/x-www-form-urlencoded' && body.startsWith('payload=')) return clip(parse(new URLSearchParams(body).get('payload')))
  return clip(body)
}

// Байты — в текст. curl в русской Windows шлёт текст в кодировке windows-1251 и не говорит об этом: то,
// что не читается как UTF-8, читаем так. Названную отправителем кодировку берём, если она нам известна
function decode(type, bytes) {
  const named = /charset="?([\w-]+)/i.exec(type || '')
  for (const charset of [named === null ? 'utf-8' : named[1], 'utf-8']) {
    try {
      return new TextDecoder(charset, { fatal: true }).decode(bytes)
    } catch {}
  }
  return new TextDecoder('windows-1251').decode(bytes)
}

module.exports = { decode, textOf, fromSlack, clip, line, MAX_LENGTH }
