// Поиск по переписке всех чатов.
//
// Указатель держится только в памяти процесса ядра: на диск не пишется ничего, ни текста, ни слов.
// Он строится при первом поиске из лент устройства (core/feed.js) и обновляется по событию 'feed':
// пришли новые записи — дочитываются только они; что-то убрали, исправили или ленту перестроили —
// чат перечитывается целиком, но лишь при следующем поиске.
//
// Ищутся сообщения так, как их видит человек: с правками, без убранных у себя и у остальных,
// без заметок (core/notes.js), событий группы, стикеров и картинок своих коллекций. Подпись к картинке — тоже текст.
// Слова запроса ищутся как куски текста, все сразу, без учёта регистра; «ё» и «е» не различаются.

const { isCollected } = require('./cards')
const stickers = require('./stickertext')

// Самый короткий запрос, по которому ищем сообщения: по одной букве нашлось бы почти всё
const SHORTEST = 2
// Сколько найденного отдавать за раз
const LIMIT = 100
// Сколько мест найденного в одном чате отдавать за раз: окно переходит по ним стрелками
const IN_CHAT = 5000
// Сколько знаков текста до первого найденного оставлять в отрывке. Строка в списке слева вмещает около
// сорока знаков, а перед отрывком ещё имя автора: найденное должно остаться на виду
const BEFORE = 16
// Найденное, которое кончается не дальше этого знака, и так видно: отрывок тогда с начала сообщения
const VISIBLE = 30
// Длина отрывка
const SNIPPET = 160

// Текст для сравнения: строчные буквы, «ё» как «е». Длина и места знаков те же, что у исходного,
// поэтому найденное место в нём — то же место в исходном тексте
function fold(text) {
  let out = ''
  for (const ch of text) {
    let low = ch.toLowerCase()
    if (low === 'ё') low = 'е'
    out += low.length === ch.length ? low : ch
  }
  return out
}

// Слова запроса в виде для сравнения. Пустой список — искать нечего
function termsOf(query) {
  const terms = fold(String(query)).split(/\s+/).filter(Boolean)
  return terms.join('').length < SHORTEST ? [] : terms
}

// Все места слов terms в тексте folded: [[начало, конец], …] по порядку, пересекающиеся слиты
function hits(folded, terms, from = 0, to = folded.length) {
  const found = []
  for (const term of terms) {
    let at = folded.indexOf(term, from)
    while (at !== -1 && at + term.length <= to) {
      found.push([at, at + term.length])
      at = folded.indexOf(term, at + 1)
    }
  }
  found.sort((a, b) => a[0] - b[0])
  const merged = []
  for (const [start, end] of found) {
    const last = merged[merged.length - 1]
    if (last !== undefined && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}

// Не резать суррогатную пару: место сдвигается к её началу
const safe = (text, at) => (at > 0 && at < text.length && /[\udc00-\udfff]/.test(text[at]) ? at - 1 : at)

// Отрывок вокруг первого найденного, в одну строку, и места найденного в нём
function snippet(item, terms) {
  const all = hits(item.folded, terms)
  const first = all.length === 0 ? 0 : all[0][0]
  const firstEnd = all.length === 0 ? 0 : all[0][1]
  let start = first <= BEFORE || firstEnd <= VISIBLE ? 0 : safe(item.text, first - BEFORE)
  // Начинать со слова, а не с его середины, если слово недлинное
  if (start > 0) {
    const space = item.text.slice(start, first).search(/\s/)
    if (space !== -1) start += space + 1
  }
  const end = safe(item.text, Math.min(item.text.length, start + SNIPPET))
  const lead = start > 0 ? '…' : ''
  const text = lead + item.text.slice(start, end).replace(/\s/g, ' ') + (end < item.text.length ? '…' : '')
  const marks = hits(item.folded, terms, start, end).map(([a, b]) => [a - start + lead.length, Math.min(b, end) - start + lead.length])
  return { text, marks }
}

// Попадает ли запись ленты в поиск, и в каком виде
function itemOf(entry) {
  if (entry.event !== undefined) return null
  // Картинка своей коллекции (core/collection.js): в ленте «Сохранённых» её не видно, и найти её нечего
  if (isCollected(entry)) return null
  if (typeof entry.text !== 'string') return null
  // Файл находится и по имени: оно идёт перед подписью, как в списке чатов
  const text = entry.file !== undefined ? '📎 ' + entry.file.name + (entry.text === '' ? '' : ' ' + entry.text) : entry.text
  if (text === '') return null
  // Окно считает встроенным стикером только знакомое название; ядру названия не известны, и оно пропускает всё с
  // таким началом
  if (entry.image === undefined && entry.file === undefined && stickers.titleOf(text) !== null) return null
  if (stickers.isOwn(text, entry.image !== undefined)) return null
  return {
    pos: entry.pos,
    id: entry.id,
    identity: entry.identity,
    ts: entry.ts,
    // Время, по которому сообщение стоит в ленте: история — по написанию, остальное — по приходу
    moment: entry.history === true ? entry.ts : entry.at,
    image: entry.image !== undefined,
    text,
    folded: fold(text)
  }
}

class Search {
  constructor(messenger) {
    this.messenger = messenger
    // Указатель по чатам: id чата → { feed, items, last, stale, loading }. last — последнее прочитанное место ленты
    // (-1 — ничего). stale: null — свежий; 'more' — есть новые записи после last; 'all' — перечитать целиком.
    // loading — идущее чтение: второй поиск ждёт его, а не берёт недочитанное
    this.chats = new Map()
    this._onFeed = ({ id, added = 0, removed = 0, noted = 0 }) => {
      const index = this.chats.get(id)
      if (index === undefined) return
      if (removed > 0 || noted > 0) index.stale = 'all'
      else if (added > 0 && index.stale === null) index.stale = 'more'
    }
    messenger.on('feed', this._onFeed)
  }

  close() {
    this.messenger.off('feed', this._onFeed)
    this.chats.clear()
  }

  // Указатель одного чата в свежем виде
  async _fresh(chat) {
    let index = this.chats.get(chat.id)
    // Ленту чата заменили (сменили ключ, открыли заново): прежний указатель не годится
    if (index !== undefined && index.feed !== chat.feed) index = undefined
    if (index === undefined) {
      index = { feed: chat.feed, items: [], last: -1, stale: 'all', loading: null }
      this.chats.set(chat.id, index)
    }
    while (index.loading !== null) await index.loading
    if (index.stale === null) return index
    index.loading = this._load(index).finally(() => {
      index.loading = null
    })
    await index.loading
    return index
  }

  // Дочитывает указатель чата или перечитывает его целиком
  async _load(index) {
    const all = index.stale === 'all'
    // Событие, пришедшее во время чтения, снова пометит указатель
    index.stale = null
    const me = this.messenger.identity
    let entries
    try {
      entries = await index.feed.visible({ after: all ? -1 : index.last, me })
    } catch (err) {
      // Не дочитали (ленту закрыли посреди чтения): в следующий раз читать заново
      index.stale = 'all'
      throw err
    }
    const items = all ? [] : index.items
    let last = all ? -1 : index.last
    for (const entry of entries) {
      const item = itemOf(entry)
      if (item !== null) items.push(item)
      last = Math.max(last, entry.pos)
    }
    index.items = items
    index.last = last
  }

  // Сообщения всех чатов, в которых есть все слова запроса; новые первыми.
  // { total, results: [{ chat, item, snippet }] } — total считает всё найденное, results — не больше limit
  async find(query, { limit = LIMIT } = {}) {
    const terms = termsOf(query)
    if (terms.length === 0) return { total: 0, results: [] }
    const found = []
    const live = new Set()
    for (const chat of [...this.messenger.chats.values()]) {
      if (!chat.feed) continue
      live.add(chat.id)
      const index = await this._fresh(chat)
      for (const item of index.items) {
        if (terms.every((term) => item.folded.includes(term))) found.push({ chat, item })
      }
    }
    // Чатов, которых больше нет, в указателе не держим
    for (const id of this.chats.keys()) if (!live.has(id)) this.chats.delete(id)
    found.sort((a, b) => b.item.moment - a.item.moment || b.item.pos - a.item.pos)
    const results = found.slice(0, Math.max(1, Math.min(limit, LIMIT))).map((one) => ({ ...one, snippet: snippet(one.item, terms) }))
    return { total: found.length, results }
  }

  // Места сообщений одного чата, в которых есть все слова запроса, от нового к старому — в том порядке,
  // в каком они стоят в ленте. { total, positions }: total считает всё найденное, positions — не больше IN_CHAT.
  // Отрывков нет: окно само подсвечивает найденное в ленте
  async findIn(chat, query) {
    const terms = termsOf(query)
    if (terms.length === 0 || !chat.feed) return { total: 0, positions: [] }
    const index = await this._fresh(chat)
    const positions = index.items.filter((item) => terms.every((term) => item.folded.includes(term))).map((item) => item.pos)
    positions.sort((a, b) => b - a)
    return { total: positions.length, positions: positions.slice(0, IN_CHAT) }
  }
}

module.exports = { Search, fold, termsOf, hits, snippet, SHORTEST, LIMIT, IN_CHAT }
