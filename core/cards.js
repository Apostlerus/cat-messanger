// Записи чата «Сохранённые» (с 0.21.0): список дел, напоминание, пароль, а ещё подпись «откуда» у сообщения,
// сохранённого из другого чата, и картинка своей коллекции: гифка (с 0.26.0, core/gifs.js) или стикер (с 0.30.0,
// core/stickers.js). Сам чат — в core/saved.js.
//
// Как и ответы (core/notes.js), это обычные сообщения с лишними полями: apply базы их не читает, вид базы у всех
// сборок один. Сборка до 0.21.0 видит понятный текст: «☑️ Покупки», ниже «☐ молоко»; «⏰ 18.12.2026, 15:00 — позвонить».
// В тексте для неё никогда нет самого пароля.
//
// Поля записи msg сверх text и ts:
//   card: { kind: 'todo', title, ts, items: [{ id, text, done, ts } или { id, gone: true, ts }] }
//   card: { kind: 'remind', text, at, plan, first, repeat, done }
//   card: { kind: 'secret', title, login, password, site, note }
//   card: { kind: 'gif', hash }      сама гифка — картинка той же записи; hash — BLAKE2b её байтов (core/collection.js)
//   card: { kind: 'sticker', hash }  то же для стикера
//   from: { who, mine, chat, group, ts }, body
//
// Меняют карточку обычной правкой (edit, body) с полем card — новым видом карточки целиком: сборка до 0.21.0
// правит текст на месте и показывает, что отмечено. Отметить дела могли на двух своих устройствах порознь, поэтому
// у каждого дела своё время, и списки сводятся по делам (merge): верно более позднее. У напоминания и пароля
// верна более поздняя правка целиком.
//
// Напоминание: at — когда напомнить, с учётом «отложить»; plan — время по расписанию, к которому это относится;
// first — с какого времени идёт повтор: от него считаются дни, месяцы и годы, и 31-е число не съезжает на 28-е.
// done — когда выполнено; у повторяющегося всегда null: «Готово» сдвигает его к следующему разу.
//
// Файл не зависит ни от Electron, ни от Node.
const { t } = require('./lang')

const MAX_TITLE = 200
const MAX_ITEM = 500
const MAX_ITEMS = 100
// Вместе с удалёнными: их помним, чтобы дело не вернулось с другого устройства
const MAX_RECORDS = 300
const MAX_REMIND = 2000
const MAX_LOGIN = 200
const MAX_PASSWORD = 1000
const MAX_SITE = 500
const MAX_NOTE = 4000
const MAX_FROM = 200
// Последнее время, которое умеет Date
const MAX_TIME = 8.64e15

// Картинки своих коллекций (core/collection.js)
const COLLECTED = ['gif', 'sticker']

const REPEATS = ['none', 'day', 'week', 'month', 'year']
const SNOOZES = ['10m', '1h', 'tomorrow']
// Во сколько напомнить завтра
const MORNING = 9

const MARKS = { kept: '📌 ', todo: '☑️ ', remind: '⏰ ', secret: '🔑 ', gif: '🎬 ', sticker: '🐾 ' }

const isText = (text, max, min = 0) => typeof text === 'string' && text.length >= min && text.length <= max
const isTime = (ts) => Number.isSafeInteger(ts) && ts >= 0 && ts <= MAX_TIME
const isItemId = (id) => typeof id === 'string' && /^[0-9a-f]{16}$/.test(id)
const isHash = (hash) => typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash)

// ------------------------------------------------------------------ что пришло в записи

function itemRef(item) {
  if (item === null || typeof item !== 'object' || !isItemId(item.id) || !isTime(item.ts)) return null
  if (item.gone === true) return { id: item.id, gone: true, ts: item.ts }
  if (!isText(item.text, MAX_ITEM, 1) || typeof item.done !== 'boolean') return null
  return { id: item.id, text: item.text, done: item.done, ts: item.ts }
}

// Карточка только с нужными полями или null, если она составлена неверно. Записи из сети не доверяем
function cardRef(card) {
  if (card === null || typeof card !== 'object') return null
  if (card.kind === 'todo') {
    if (!isText(card.title, MAX_TITLE) || !isTime(card.ts) || !Array.isArray(card.items) || card.items.length > MAX_RECORDS) return null
    const items = card.items.map(itemRef)
    if (items.includes(null) || new Set(items.map(({ id }) => id)).size !== items.length) return null
    return { kind: 'todo', title: card.title, ts: card.ts, items }
  }
  if (card.kind === 'remind') {
    if (!isText(card.text, MAX_REMIND, 1) || !isTime(card.at) || !isTime(card.plan) || !isTime(card.first) || !REPEATS.includes(card.repeat)) return null
    if (card.done !== null && !isTime(card.done)) return null
    return { kind: 'remind', text: card.text, at: card.at, plan: card.plan, first: card.first, repeat: card.repeat, done: card.done }
  }
  if (card.kind === 'secret') {
    if (!isText(card.title, MAX_TITLE, 1) || !isText(card.login, MAX_LOGIN) || !isText(card.password, MAX_PASSWORD)) return null
    if (!isText(card.site, MAX_SITE) || !isText(card.note, MAX_NOTE)) return null
    return { kind: 'secret', title: card.title, login: card.login, password: card.password, site: card.site, note: card.note }
  }
  if (COLLECTED.includes(card.kind)) return isHash(card.hash) ? { kind: card.kind, hash: card.hash } : null
  return null
}

// Откуда сохранено сообщение: кто написал (who; mine — сам человек), в каком чате (group — в группе) и когда
function fromRef(from) {
  if (from === null || typeof from !== 'object') return null
  if (!isText(from.who, MAX_FROM) || !isText(from.chat, MAX_FROM) || typeof from.mine !== 'boolean' || typeof from.group !== 'boolean' || !isTime(from.ts)) return null
  return { who: from.who, mine: from.mine, chat: from.chat, group: from.group, ts: from.ts }
}

// ------------------------------------------------------------------ новая карточка: то, что ввёл человек

const line = (text) => String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim()
const lines = (text) => String(text === undefined || text === null ? '' : text).trim()

function limited(text, max, what) {
  if (text.length > max) throw new Error(t('{what} длиннее {max} знаков', { what, max }))
  return text
}

// Список дел. items — [{ id, text, done }]: у нового дела id нет, newId даёт его. old — карточка до правки или null:
// время остаётся прежним у того, что не менялось, а пропавшее из списка запоминается удалённым
// seen — имена дел, которые человек видел, когда правил: дело, пришедшее за это время с другого устройства, не удаляется.
// done можно не передавать: тогда отметка остаётся какой была
function todo({ title, items, seen }, old, now, newId) {
  const clean = limited(line(title), MAX_TITLE, t('Название списка'))
  const before = new Map(old === null ? [] : old.items.map((item) => [item.id, item]))
  const out = []
  for (const item of Array.isArray(items) ? items : []) {
    const text = limited(line(item.text), MAX_ITEM, t('Дело'))
    if (text === '') continue
    const was = isItemId(item.id) ? before.get(item.id) : undefined
    const done = item.done === undefined && was !== undefined ? was.done === true : item.done === true
    if (was === undefined) {
      out.push({ id: newId(), text, done, ts: now })
      continue
    }
    before.delete(item.id)
    const same = was.gone !== true && was.text === text && was.done === done
    out.push(same ? was : { id: was.id, text, done, ts: Math.max(now, was.ts + 1) })
  }
  for (const item of [...before.values()]) {
    if (!Array.isArray(seen) || item.gone === true || seen.includes(item.id)) continue
    before.delete(item.id)
    out.push(item)
  }
  if (out.length === 0) throw new Error(t('В списке нет ни одного дела'))
  if (out.length > MAX_ITEMS) throw new Error(t('В списке может быть не больше {maxItems} дел', { maxItems: MAX_ITEMS }))
  const gone = [...before.values()].map((item) => (item.gone === true ? item : { id: item.id, gone: true, ts: Math.max(now, item.ts + 1) }))
  gone.sort((a, b) => b.ts - a.ts)
  return {
    kind: 'todo',
    title: clean,
    ts: old !== null && old.title === clean ? old.ts : old === null ? now : Math.max(now, old.ts + 1),
    items: [...out, ...gone.slice(0, MAX_RECORDS - out.length)]
  }
}

// Напоминание. Прежнее время при правке можно оставить, даже если оно уже прошло
function remind({ text, at, repeat }, old, now) {
  const clean = limited(lines(text), MAX_REMIND, t('Напоминание'))
  if (clean === '') throw new Error(t('Напишите, о чём напомнить'))
  if (!REPEATS.includes(repeat)) throw new Error(t('Такого повтора нет'))
  if (!isTime(at)) throw new Error(t('Выберите, когда напомнить'))
  const same = old !== null && old.at === at
  if (!same && at <= now) throw new Error(t('Это время уже прошло'))
  // Время и повтор те же: отложенное остаётся отложенным, а выполненное — выполненным
  if (same && old.repeat === repeat) return { ...old, text: clean }
  return { kind: 'remind', text: clean, at, plan: at, first: at, repeat, done: null }
}

function secret({ title, login, password, site, note }) {
  const name = limited(line(title), MAX_TITLE, t('Название'))
  if (name === '') throw new Error(t('Назовите, от чего этот пароль'))
  // Пароль не трогаем: пробел в нём может быть нарочно
  const word = limited(String(password === undefined || password === null ? '' : password), MAX_PASSWORD, t('Пароль'))
  if (word === '') throw new Error(t('Пароль пустой'))
  return {
    kind: 'secret',
    title: name,
    login: limited(line(login), MAX_LOGIN, t('Логин')),
    password: word,
    site: limited(line(site), MAX_SITE, t('Адрес сайта')),
    note: limited(lines(note), MAX_NOTE, t('Заметка'))
  }
}

function make(card, old, now, newId) {
  const kind = card === null || typeof card !== 'object' ? null : card.kind
  if (old !== null && old.kind !== kind) throw new Error(t('Вид записи менять нельзя'))
  if (kind === 'todo') return todo(card, old, now, newId)
  if (kind === 'remind') return remind(card, old, now)
  if (kind === 'secret') return secret(card)
  throw new Error(t('Такой записи не бывает'))
}

// Одно дело отмечено (on) или отметка снята; null — в списке так уже и есть
function tick(card, id, on, now) {
  const item = card.items.find((one) => one.id === id && one.gone !== true)
  if (item === undefined) throw new Error(t('Такого дела в списке уже нет'))
  if (item.done === on) return null
  return { ...card, items: card.items.map((one) => (one === item ? { ...item, done: on, ts: Math.max(now, item.ts + 1) } : one)) }
}

// ------------------------------------------------------------------ время напоминания

// Через n шагов повтора после first, по местным часам: «каждый день в 9» остаётся в 9 и после перевода часов.
// Числа, которого в месяце нет, заменяет последнее: 31 января, 28 февраля, 31 марта
function step(first, repeat, n) {
  const date = new Date(first)
  if (repeat === 'day' || repeat === 'week') {
    date.setDate(date.getDate() + n * (repeat === 'week' ? 7 : 1))
    return date.getTime()
  }
  const months = repeat === 'year' ? n * 12 : n
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, last))
  return date.getTime()
}

// Самый длинный шаг повтора: сутки бывают 25-часовыми, когда переводят часы
const HOUR = 60 * 60 * 1000
const LONGEST = { day: 25 * HOUR, week: 169 * HOUR, month: 745 * HOUR, year: 8785 * HOUR }

// Следующий раз по расписанию после времени after; null — повтора нет
function following(card, after) {
  if (card.repeat === 'none') return null
  // Начинаем заведомо не позже нужного и доходим до него по одному
  let n = Math.max(0, Math.floor((after - card.first) / LONGEST[card.repeat]))
  while (step(card.first, card.repeat, n) <= after) n++
  return step(card.first, card.repeat, n)
}

// «Готово»: разовое выполнено, повторяющееся ждёт следующего раза — не раньше, чем после того, к которому относится
function finish(card, now) {
  const next = following(card, Math.max(now, card.plan))
  return next === null ? { ...card, done: now } : { ...card, at: next, plan: next, done: null }
}

// «Отложить»: на 10 минут, на час или до завтрашнего утра. Расписание повтора от этого не меняется
function snooze(card, until, now) {
  if (!SNOOZES.includes(until)) throw new Error(t('На столько отложить нельзя'))
  if (card.done !== null) throw new Error(t('Это напоминание уже выполнено'))
  let at = now + (until === '1h' ? 60 : 10) * 60 * 1000
  if (until === 'tomorrow') {
    const date = new Date(now)
    date.setDate(date.getDate() + 1)
    date.setHours(MORNING, 0, 0, 0)
    at = date.getTime()
  }
  return { ...card, at }
}

// ------------------------------------------------------------------ сведение правок

// Какой карточка стала после правок. edits — [{ ts, pos, card }]; карточка другого вида в правке не в счёт
function merge(card, edits) {
  const list = edits.filter((edit) => edit.card !== undefined && edit.card.kind === card.kind).sort((a, b) => a.ts - b.ts || a.pos - b.pos)
  if (list.length === 0) return card
  const last = list[list.length - 1].card
  if (card.kind !== 'todo') return last

  const later = (a, b) => b === undefined || a.ts > b.ts || (a.ts === b.ts && JSON.stringify(a) > JSON.stringify(b))
  const versions = [card, ...list.map((edit) => edit.card)]
  const found = new Map()
  let name = card
  for (const version of versions) {
    if (version.ts > name.ts || (version.ts === name.ts && version.title > name.title)) name = version
    for (const item of version.items) if (later(item, found.get(item.id))) found.set(item.id, item)
  }
  // Порядок — как в последней правке; чего в ней нет (добавили на другом устройстве порознь) — в конце
  const order = [...new Set([...last.items, ...versions.flatMap((version) => version.items)].map(({ id }) => id))]
  return { kind: 'todo', title: name.title, ts: name.ts, items: order.map((id) => found.get(id)).slice(0, MAX_RECORDS) }
}

// Запись ленты — картинка своей коллекции (core/collection.js). В ленте «Сохранённых» такие не показываются
const isCollected = (entry) => entry.card !== undefined && entry.card !== null && COLLECTED.includes(entry.card.kind)

// Чего в ленте «Сохранённых» не видно: таких картинок и событий группы — кроме хозяина, там никого нет
const isAside = (entry) => entry.event !== undefined || isCollected(entry)

// Дела списка, которые видны
const shown = (card) => card.items.filter((item) => item.gone !== true)

// ------------------------------------------------------------------ текст

const two = (n) => String(n).padStart(2, '0')
function moment(ts) {
  const d = new Date(ts)
  return two(d.getDate()) + '.' + two(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + two(d.getHours()) + ':' + two(d.getMinutes())
}
const EVERY = { none: '', day: ', каждый день', week: ', каждую неделю', month: ', каждый месяц', year: ', каждый год' }

// Карточка одним текстом: для поиска, списка чатов и цитаты в ответе. Пароля и заметки к нему здесь нет
function textOf(card) {
  if (card.kind === 'todo') return MARKS.todo + [card.title === '' ? 'Список дел' : card.title, ...shown(card).map((item) => (item.done ? '☑ ' : '☐ ') + item.text)].join('\n')
  if (card.kind === 'remind') return MARKS.remind + card.text
  if (card.kind === 'gif') return MARKS.gif + 'Гифка'
  if (card.kind === 'sticker') return MARKS.sticker + 'Стикер'
  return MARKS.secret + [card.title, card.login, card.site].filter((part) => part !== '').join('\n')
}

// То же для сборок до 0.21.0: они не покажут ни времени напоминания, ни того, где смотреть пароль
function textFor(card) {
  if (card.kind === 'remind') return MARKS.remind + (card.done === null ? moment(card.at) + EVERY[card.repeat] : 'Выполнено') + '\n' + card.text
  if (card.kind === 'secret') return textOf(card) + '\nПароль виден в Kot 0.21.0 и новее'
  if (card.kind === 'gif') return MARKS.gif + 'Гифка из ваших гифок. Панель гифок есть в Kot 0.26.0 и новее'
  if (card.kind === 'sticker') return MARKS.sticker + 'Стикер из ваших стикеров. Вкладка «Мои» есть в Kot 0.30.0 и новее'
  return textOf(card)
}

// Откуда сохранено, одной строкой: «Анна», «Анна, группа «Дача»», «Вы, чат: Анна»
function fromText(from) {
  const who = from.mine ? 'Вы' : from.who
  if (from.group) return who + ', группа «' + from.chat + '»'
  return from.mine ? who + ', чат: ' + from.chat : who
}

module.exports = {
  MARKS,
  isCollected,
  isAside,
  REPEATS,
  SNOOZES,
  MAX_ITEMS,
  cardRef,
  fromRef,
  make,
  tick,
  following,
  finish,
  snooze,
  merge,
  shown,
  textOf,
  textFor,
  fromText
}
