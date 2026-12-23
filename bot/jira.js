// Новости Jira: новые задачи и смена состояния у тех, что подходят под запрос (jql).
//
// Облачная Jira и своя (Data Center) отвечают по разным адресам. Различаются они тем, как входят: в облачную — почта
// и токен, в свою — один личный токен. Поэтому есть почта — Jira облачная.
//   облачная   GET /rest/api/3/search/jql, Authorization: Basic почта:токен
//   своя       GET /rest/api/2/search,     Authorization: Bearer токен
//
// Время в запросе Jira понимает по часовому поясу того, чей токен. Поэтому бот просит «изменённые за последние столько-то
// минут», а точное время смотрит уже в ответе: там оно с поясом.
const { ask, Trouble } = require('./service')
const { line } = require('./format')
const { t } = require('../core/lang')

const FIELDS = 'summary,status,issuetype,reporter,created,updated'
// Запас к промежутку: индекс Jira отстаёт, а минуты в запросе целые
const SPARE = 10
const WEEK = 7 * 24 * 60

// «2026-12-22T21:00:00.000+0700» — без двоеточия в поясе. Date такое понимает не везде
const time = (text) => {
  const at = Date.parse(String(text || '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))
  return Number.isFinite(at) ? at : null
}
const nameOf = (person) => (person && person.displayName ? line(person.displayName, 60) : '')

function issueEvents(issues, url) {
  const out = []
  for (const one of issues) {
    if (one === null || typeof one !== 'object' || typeof one.key !== 'string') continue
    const fields = one.fields || {}
    const name = line(one.key, 60) + ' ' + t('«{title}»', { title: line(fields.summary) })
    const place = '\n' + url + '/browse/' + encodeURIComponent(one.key)
    const created = time(fields.created)
    if (created !== null) {
      const about = [fields.issuetype && line(fields.issuetype.name, 60), nameOf(fields.reporter)].filter(Boolean).join(', ')
      out.push({ key: 'new:' + one.key, at: created, text: '🆕 ' + name + (about === '' ? '' : ' (' + about + ')') + place })
    }
    const histories = one.changelog && Array.isArray(one.changelog.histories) ? one.changelog.histories : []
    for (const history of histories) {
      const at = time(history && history.created)
      const move = at !== null && Array.isArray(history.items) ? history.items.find((item) => item && item.field === 'status') : undefined
      if (move === undefined) continue
      const author = nameOf(history.author)
      // toString здесь — поле ответа, «в какое состояние». Без него было бы одноимённое свойство всякого объекта
      const to = Object.hasOwn(move, 'toString') ? move.toString : ''
      out.push({
        key: 'move:' + one.key + ':' + (history.id || at),
        at,
        text: '➡️ ' + name + ': ' + line(move.fromString, 60) + ' → ' + line(to, 60) + (author === '' ? '' : ' (' + author + ')') + place
      })
    }
  }
  return out
}

// «ORDER BY» человека мешал бы своему условию; порядок здесь всё равно один
const bare = (jql) => jql.replace(/\border\s+by\b[\s\S]*$/i, '').trim()

function createJira({ source, token }) {
  const cloud = source.email !== null
  const jql = bare(source.jql)

  // since — с какого времени новости ещё не рассказаны
  return async function read({ since, now }) {
    const minutes = Math.min(WEEK, Math.max(0, Math.ceil((now - since) / 60000)) + SPARE)
    const query = new URLSearchParams({
      jql: (jql === '' ? '' : '(' + jql + ') AND ') + 'updated >= "-' + minutes + 'm" ORDER BY updated DESC',
      fields: FIELDS,
      expand: 'changelog',
      maxResults: '50'
    })
    const secret = token()
    const headers = { Accept: 'application/json', Authorization: cloud ? 'Basic ' + Buffer.from(source.email + ':' + secret).toString('base64') : 'Bearer ' + secret }
    const answer = await ask(source.url + (cloud ? '/rest/api/3/search/jql?' : '/rest/api/2/search?') + query, { headers })
    if (answer.data === null || !Array.isArray(answer.data.issues)) throw new Trouble(t('ответ не того вида. Верен ли адрес?'))
    return { title: null, events: issueEvents(answer.data.issues, source.url), at: answer.at, commit: () => {} }
  }
}

const pace = () => 60

module.exports = { createJira, pace, issueEvents }
