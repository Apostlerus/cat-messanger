// Упоминания в группе (с 0.26.0): @Имя зовёт человека, @all — всех, @here — тех, кто сейчас на связи.
//
// Кого позвали, решает не сервер, а Kot каждого получателя: в сообщении лежит список упомянутых, и каждый находит
// в нём себя сам. Поэтому «чат без звука» и «только упоминания» (core/levels.js) отправителю обойти нечем.
//
// Поле mentions записи msg: [{ tag, who }]
//   tag   как упоминание написано в тексте, вместе с «@»
//   who   личность человека, 'all' или 'here'
// Личность, а не имя: имя человек меняет, и у двоих оно бывает одно. Мест в тексте в записи нет, их каждый находит сам:
// упоминание, которого в тексте не видно, никого не зовёт. Поэтому позвать всех тайком переделанной программой нельзя.
//
// Список составляет ядро отправителя по тексту и участникам группы: окну и телефону остаётся вставить tag в поле.
// Набранное руками считается так же, большие и маленькие буквы не различаются: телефон сам пишет «@All».
//
// Подпись, которую человек дал собеседнику у себя, в tag не попадает: её видят только свои устройства.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const { isKey, NAME_FORBIDDEN } = require('./base')

const ALL = 'all'
const HERE = 'here'
const EVERYONE = [ALL, HERE]

// Больше упоминаний в одном сообщении не читаем: в группе до 30 человек, а писать имя можно по-разному
const MAX_MENTIONS = 64
// «@», имя до 64 знаков, пробел и конец адреса
const MAX_TAG = 80

// @here зовёт того, к кому сообщение пришло сразу, как написано. Запас — на расхождение часов
const HERE_FOR = 5 * 60 * 1000

// После чего «@» не начинает упоминания: так пишут почту и адреса страниц
const GLUED = /[\p{L}\p{N}_.+/@=&#]/u
// Имя не кончилось: «@Верами» — не «@Вера»
const WORD = /[\p{L}\p{N}_]/u

const low = (text) => text.toLowerCase()

// Как упомянуть каждого: Map личность -> tag. people — [{ identity, name, address }], name — как человек зовёт себя сам.
// Одинаковые имена, как и имена «all» и «here», различает конец адреса, а у кого имени нет, того зовут коротким
// адресом, каким его показывает и окно
function tagsOf(people) {
  const times = new Map(EVERYONE.map((word) => [word, 1]))
  for (const { name } of people) times.set(low(name), (times.get(low(name)) || 0) + 1)
  const call = (name, address) => (name === '' ? address.slice(0, 6) + '…' + address.slice(-4) : times.get(low(name)) > 1 ? name + ' ' + address.slice(-4) : name)
  return new Map(people.map(({ identity, name, address }) => [identity, '@' + call(name, address)]))
}

// Где в тексте стоят эти упоминания: [{ start, end, mention }] по порядку, без наложений. Из подходящих к одному месту
// верно самое длинное: «@Вера Петрова», а не «@Вера»
function spans(text, mentions) {
  if (mentions.length === 0 || !text.includes('@')) return []
  const known = [...mentions].sort((a, b) => b.tag.length - a.tag.length)
  const out = []
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at)) {
    const found = at > 0 && GLUED.test(text[at - 1]) ? undefined : known.find(({ tag }) => stands(text, at, tag))
    if (found === undefined) at++
    else {
      out.push({ start: at, end: at + found.tag.length, mention: found })
      at += found.tag.length
    }
  }
  return out
}

function stands(text, at, tag) {
  const end = at + tag.length
  if (low(text.slice(at, end)) !== low(tag)) return false
  const next = text.codePointAt(end)
  return next === undefined || !WORD.test(String.fromCodePoint(next)) || !WORD.test(tag[tag.length - 1])
}

// Кого зовёт набранный текст: список для записи. tags — Map из tagsOf без самого автора
function find(text, tags) {
  const everyone = EVERYONE.map((word) => ({ tag: '@' + word, who: word }))
  const out = new Map()
  for (const { start, end, mention } of spans(text, [...everyone, ...[...tags].map(([who, tag]) => ({ tag, who }))])) {
    const tag = text.slice(start, end)
    out.set(low(tag) + mention.who, { tag, who: mention.who })
  }
  return [...out.values()].slice(0, MAX_MENTIONS)
}

// Упоминания из записи, которой мы не доверяем: только годные и только те, что в тексте body видно. null — ни одного
function mentionsRef(value, body) {
  if (!Array.isArray(value) || value.length > MAX_MENTIONS) return null
  const good = value.filter(
    (one) =>
      one !== null &&
      typeof one === 'object' &&
      typeof one.tag === 'string' &&
      one.tag.length > 1 &&
      one.tag.length <= MAX_TAG &&
      one.tag[0] === '@' &&
      !NAME_FORBIDDEN.test(one.tag) &&
      (EVERYONE.includes(one.who) ? low(one.tag) === '@' + one.who : isKey(one.who))
  )
  return seen(good.map(({ tag, who }) => ({ tag, who })), body)
}

// Те из упоминаний, что стоят в тексте; null — ни одного. Так же после правки: чьё имя убрали, того уже не зовут
function seen(mentions, body) {
  const here = new Set(spans(body, mentions).map(({ mention }) => mention))
  const out = mentions.filter((one) => here.has(one))
  return out.length === 0 ? null : out
}

// Зовёт ли запись ленты человека me: 'me' — по имени, 'all', 'here' или null
function callOf(entry, me) {
  if (entry.mentions === undefined || entry.identity === me) return null
  const has = (who) => entry.mentions.some((one) => one.who === who)
  if (has(me)) return 'me'
  if (has(ALL)) return ALL
  return has(HERE) && entry.history !== true && entry.at - entry.ts <= HERE_FOR ? HERE : null
}

module.exports = { tagsOf, spans, find, mentionsRef, seen, callOf, ALL, HERE, HERE_FOR, MAX_MENTIONS, MAX_TAG }
