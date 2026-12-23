// Новости репозитория GitHub: новые и закрытые задачи, PR, выпуски, упавшие сборки.
//
// Бот спрашивает сам, поэтому открывать к нему доступ снаружи не нужно. Для открытого репозитория хватит и запросов без
// токена, но их 60 в час на адрес; с токеном — 5000, и ответ «нового нет» тогда в счёт не идёт.
// Поля и пределы — по документации GitHub REST API, версия 2026-03-10.
const { ask, Trouble } = require('./service')
const { line } = require('./format')
const { t } = require('../core/lang')

const VERSION = '2026-03-10'
const time = (text) => {
  const at = Date.parse(text || '')
  return Number.isFinite(at) ? at : null
}
const who = (user) => (user && user.login ? ' — ' + line(user.login, 60) : '')
const list = (data) => {
  if (!Array.isArray(data)) throw new Trouble(t('ответ не того вида. Верен ли адрес?'))
  return data.filter((one) => one !== null && typeof one === 'object')
}

// Каждое событие: { key, at, text }. key отличает его от всех других: о рассказанном второй раз бот не говорит
function issueEvents(items, what) {
  const out = []
  for (const one of items) {
    const pull = one.pull_request !== undefined && one.pull_request !== null
    if (!what.includes(pull ? 'pulls' : 'issues')) continue
    const name = one.number + ' ' + t('«{title}»', { title: line(one.title) })
    const add = (kind, at, text) => {
      if (at !== null) out.push({ key: kind + ':' + one.number + ':' + at, at, text: text + '\n' + line(one.html_url, 500) })
    }
    add('opened', time(one.created_at), (pull ? t('🔀 Новый PR #') : t('🆕 Новая задача #')) + name + who(one.user))
    const closed = time(one.closed_at)
    if (closed === null) continue
    if (!pull) add('closed', closed, t('✅ Закрыта задача #{name}{who}', { name, who: who(one.closed_by) }))
    else if (time(one.pull_request.merged_at) !== null) add('closed', closed, t('🟣 Принят PR #{name}{who}', { name, who: who(one.closed_by) }))
    else add('closed', closed, t('🚫 Закрыт без слияния PR #{name}{who}', { name, who: who(one.closed_by) }))
  }
  return out
}

const releaseEvents = (items) =>
  items
    .filter((one) => one.draft !== true && time(one.published_at) !== null)
    .map((one) => {
      const tag = line(one.tag_name, 80)
      const name = line(one.name)
      const title = name === '' || name === tag ? tag : tag + ' ' + t('«{title}»', { title: name })
      return { key: 'release:' + one.id, at: time(one.published_at), text: (one.prerelease === true ? t('📦 Предварительный выпуск ') : t('📦 Выпуск ')) + title + '\n' + line(one.html_url, 500) }
    })

const runEvents = (items) =>
  items
    .filter((one) => one.conclusion === 'failure' && time(one.updated_at) !== null)
    .map((one) => ({
      key: 'run:' + one.id + ':' + (one.run_attempt || 1),
      at: time(one.updated_at),
      text: t('❌ Не прошла сборка «{name}», {branch}: {title}', { name: line(one.name, 80), branch: line(one.head_branch, 80), title: line(one.display_title) }) + '\n' + line(one.html_url, 500)
    }))

// Чтец источника: read() → { events, at, commit }. Ответ «нового нет» возможен, только если прошлые новости уже
// рассказаны, поэтому метки ответов запоминает commit, а его зовут после отправки
function createGithub({ source, token }) {
  const tags = new Map()
  const base = source.api + '/repos/' + source.repo
  const places = [
    { on: source.what.some((one) => one === 'issues' || one === 'pulls'), path: '/issues?state=all&sort=updated&direction=desc&per_page=50', events: (data) => issueEvents(list(data), source.what) },
    { on: source.what.includes('releases'), path: '/releases?per_page=10', events: (data) => releaseEvents(list(data)) },
    { on: source.what.includes('runs'), path: '/actions/runs?status=failure&per_page=30', events: (data) => runEvents(list(data && data.workflow_runs)) }
  ].filter((place) => place.on)

  return async function read() {
    const secret = token()
    const events = []
    const fresh = []
    let at = null
    for (const place of places) {
      const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': VERSION }
      if (secret !== null) headers.Authorization = 'Bearer ' + secret
      if (tags.has(place.path)) headers['If-None-Match'] = tags.get(place.path)
      const answer = await ask(base + place.path, { headers })
      // Время первого ответа: случившееся, пока спрашивали остальное, достанется следующему разу
      if (at === null) at = answer.at
      if (answer.status === 304) continue
      events.push(...place.events(answer.data))
      fresh.push([place.path, answer.headers.get('etag')])
    }
    const commit = () => {
      for (const [path, tag] of fresh) {
        if (tag === null) tags.delete(path)
        else tags.set(path, tag)
      }
    }
    return { title: source.repo, events, at, commit }
  }
}

// Как часто спрашивать, если человек не сказал: без токена три вопроса раз в 5 минут — 36 в час из 60
const pace = (source) => (source.token === null ? 5 * 60 : 60)

module.exports = { createGithub, pace }
