// Ответы, правка, удаление и реакции. Кроме ответа, это заметки о других сообщениях: в ленте
// они не стоят, а меняют то сообщение, о котором написаны.
//
// Функция apply базы чата при этом не меняется: заметка — обычное сообщение (msg), а то, о чём она,
// лежит в лишних полях той же записи. apply их не читает, поэтому вид базы у всех сборок один.
// Сборка до 0.12.0 показывает такую запись как обычное сообщение с понятным текстом («✏️ Исправлено: …»).
// Новая сборка достаёт лишние поля из журнала автора (readNode в core/base.js), и только у сообщений,
// текст которых начинается с одной из меток MARKS: открывать журнал ради каждого сообщения не нужно.
//
// Поля записи msg сверх text и ts (text — то, что увидит сборка до 0.12.0):
//   reply: { id, identity, text, image }, body   ответ: на какое сообщение, кто его написал и что в нём было
//                                                (text — начало текста, image — была ли картинка); body — сам ответ
//   edit: id, body                               новый текст своего сообщения; у картинки он может быть пустым
//   drop: id, scope                              своё сообщение убрано: 'others' — у остальных, 'all' — у всех
//   react: id, cat, cats                         реакции: cats — все коты REACTIONS, которые человек теперь ставит
//                                                сообщению (с 0.16.0); cat — один из них для сборок до 0.16.0,
//                                                которые знают только одну реакцию: последний поставленный, а когда
//                                                не осталось ни одного — null. Без cats (сборка до 0.16.0): cats = [cat]
//   file, body / voice, body                     файл или голосовое и подпись к ним (с 0.17.0, core/attach.js).
//                                                Могут стоять и в ответе: тогда это ответ файлом или голосом
// id — постоянное имя сообщения: журнал устройства и номер записи в нём (см. putEntry в core/chat.js)
const { isKey } = require('./base')
const { MAX_TEXT } = require('./chat')
const attach = require('./attach')

// Реакции: шесть котов. Имя уходит по сети, поэтому его не меняют; смайлик — для текста старым сборкам
const REACTIONS = [
  { cat: 'like', emoji: '👍' },
  { cat: 'love', emoji: '❤️' },
  { cat: 'laugh', emoji: '😂' },
  { cat: 'wow', emoji: '😮' },
  { cat: 'sad', emoji: '😢' },
  { cat: 'pray', emoji: '🙏' }
]
const CATS = REACTIONS.map(({ cat }) => cat)

// С чего начинается текст записи каждого вида. Человек может набрать такое и сам: тогда в журнале
// лишних полей не найдётся, и запись останется обычным сообщением
const MARKS = { reply: '↩️ «', edit: '✏️ ', drop: '🗑 ', react: '🐱 Реакция', file: '📎 ', voice: '🎤 ' }

// Сколько текста исходного сообщения хранит ответ
const QUOTE = 300

const marked = (text) => typeof text === 'string' && Object.values(MARKS).some((mark) => text.startsWith(mark))
// Ответ, вложение (файл или голосовое) или заметка — по метке, пока самой записи из журнала ещё нет.
// Ответ и вложение стоят в ленте и до того, как запись придёт; заметка — нет
const markOf = (text) => (text.startsWith(MARKS.reply) ? 'reply' : text.startsWith(MARKS.file) || text.startsWith(MARKS.voice) ? 'attach' : 'note')

const isId = (id) => {
  if (typeof id !== 'string' || id.length > 90) return false
  const at = id.indexOf(':')
  return at === 64 && isKey(id.slice(0, at)) && /^[1-9][0-9]{0,15}$/.test(id.slice(at + 1))
}
const isBody = (text) => typeof text === 'string' && text.length <= MAX_TEXT

// Не длиннее n знаков UTF-16 и без половины суррогатной пары на конце
function cut(text, n) {
  if (text.length <= n) return text
  const code = text.charCodeAt(n - 1)
  return text.slice(0, code >= 0xd800 && code <= 0xdbff ? n - 1 : n)
}

// Начало текста в одну строку: так его показывают в кавычках
function short(text, n = 40) {
  const line = String(text).replace(/\s+/g, ' ').trim()
  return line.length <= n ? line : cut(line, n - 1).trimEnd() + '…'
}

// Вложение сообщения одной строкой; '' — вложения нет
const attachLabel = (entry) => (entry.file !== undefined ? attach.fileLabel(entry.file) : entry.voice !== undefined ? attach.VOICE_LABEL : '')

// Как назвать сообщение в кавычках для старых сборок
const named = (entry) =>
  short(entry.text) ||
  (entry.image !== undefined ? 'картинка' : entry.file !== undefined ? short(entry.file.name) : entry.voice !== undefined ? 'голосовое сообщение' : '…')

// Файл или голосовое в записи: undefined — их нет, null — есть, но составлены неверно
function attachOf(op) {
  if (op.file !== undefined && op.voice !== undefined) return null
  if (op.file !== undefined) {
    const file = attach.fileRef(op.file)
    return file === null ? null : { file }
  }
  if (op.voice !== undefined) {
    const voice = attach.voiceRef(op.voice)
    return voice === null ? null : { voice }
  }
  return undefined
}

// Что лежит в записи из журнала автора: { kind, ... } или null, если это обычное сообщение.
//   reply   { kind: 'reply', reply: { id, identity, text, image }, body }
//   edit    { kind: 'edit', of, body }
//   drop    { kind: 'drop', of, scope }
//   react   { kind: 'react', of, cat, cats }   cats — всегда, у записи сборки до 0.16.0 из cat
//   attach  { kind: 'attach', body, file } или { kind: 'attach', body, voice }; у ответа file или voice тоже бывают
// Записи из сети не доверяем: всё, что составлено неверно, считается обычным сообщением
function read(op) {
  if (op === null || typeof op !== 'object' || op.type !== 'msg') return null
  const extra = attachOf(op)
  if (extra === null) return null
  if (op.reply !== undefined) {
    const r = op.reply
    if (r === null || typeof r !== 'object' || !isId(r.id) || !isKey(r.identity)) return null
    if (typeof r.text !== 'string' || r.text.length > QUOTE || typeof r.image !== 'boolean' || !isBody(op.body)) return null
    return { kind: 'reply', reply: { id: r.id, identity: r.identity, text: r.text, image: r.image }, body: op.body, ...extra }
  }
  if (extra !== undefined) return isBody(op.body) ? { kind: 'attach', body: op.body, ...extra } : null
  if (op.edit !== undefined) return isId(op.edit) && isBody(op.body) ? { kind: 'edit', of: op.edit, body: op.body } : null
  if (op.drop !== undefined) return isId(op.drop) && (op.scope === 'others' || op.scope === 'all') ? { kind: 'drop', of: op.drop, scope: op.scope } : null
  if (op.react !== undefined) {
    if (!isId(op.react) || (op.cat !== null && !CATS.includes(op.cat))) return null
    return { kind: 'react', of: op.react, cat: op.cat, cats: catsOf(op.cats, op.cat) }
  }
  return null
}

// Набор реакций из записи: годный список cats без повторов, а у записи сборки до 0.16.0 (или негодного списка) — из cat.
// Порядок — как в REACTIONS
function catsOf(cats, cat) {
  const list = Array.isArray(cats) && cats.length <= CATS.length && cats.every((one) => CATS.includes(one)) ? cats : cat === null ? [] : [cat]
  return CATS.filter((one) => list.includes(one))
}

// Записи для отправки: { text, fields }. text — для старых сборок, fields — лишние поля записи msg.
// entry — сообщение ленты, к которому запись относится (как его видит отправитель)
const fallback = (text) => cut(text, MAX_TEXT)

// shown — что под цитатой видят сборки до 0.12.0; по умолчанию сам ответ
function reply(entry, body, shown = body) {
  return {
    text: fallback(MARKS.reply + named(entry) + '»' + (shown === '' ? '' : '\n' + shown)),
    fields: {
      // У вложения без подписи в цитате его название: иначе цитата вышла бы пустой
      reply: { id: entry.id, identity: entry.identity, text: cut(entry.text || attachLabel(entry), QUOTE), image: entry.image !== undefined },
      body
    }
  }
}

// Сообщение с файлом или голосовым. what — { file } или { voice } с готовой ссылкой (core/attach.js),
// body — подпись, to — сообщение ленты, на которое это ответ, или null
function attached(what, body, to = null) {
  const label = what.file !== undefined ? attach.fileText(what.file) : attach.voiceText(what.voice)
  const shown = label + (body === '' ? '' : '\n' + body)
  if (to !== null) {
    const note = reply(to, body, shown)
    return { text: note.text, fields: { ...note.fields, ...what } }
  }
  return { text: fallback(shown), fields: { ...what, body } }
}

function edit(entry, body) {
  const what = entry.image !== undefined ? 'картинке' : entry.voice !== undefined ? 'голосовому' : 'файлу'
  const text = body === '' ? 'Подпись к ' + what + ' убрана' : 'Исправлено: ' + body
  return { text: fallback(MARKS.edit + text), fields: { edit: entry.id, body } }
}

function drop(entry, scope) {
  return { text: fallback(MARKS.drop + 'Удалено сообщение «' + named(entry) + '»'), fields: { drop: entry.id, scope } }
}

// cats — все реакции человека после правки; cat — какую из них показать сборкам до 0.16.0 (null — ни одной)
function react(entry, cat, cats = cat === null ? [] : [cat]) {
  const said = cat === null ? ' снята с ' : ' ' + REACTIONS.find((r) => r.cat === cat).emoji + ' на '
  return { text: fallback(MARKS.react + said + '«' + named(entry) + '»'), fields: { react: entry.id, cat, cats: catsOf(cats, cat) } }
}

// Каким сообщение видит человек identity с учётом заметок о нём (notes: [{ pos, identity, ts, kind, ... }],
// по порядку ленты). null — оно убрано. Сверх полей записи ленты:
//   edited     когда исправлено, по часам автора
//   removed    'others' — автор убрал его у остальных; так его видит только сам автор
//   reactions  [{ cat, who: [личность] }] в порядке REACTIONS; только если реакции есть
// Править и убирать сообщение может только его автор, реагировать — кто угодно, у каждого свой набор реакций.
// Из нескольких правок, как и из нескольких записей о реакциях одного человека, действует поздняя: по времени
// написания, а при равном — по месту в ленте. Запись о реакциях несёт весь набор, поэтому поздняя заменяет прежние
const hasAttach = (entry) => entry.image !== undefined || entry.file !== undefined || entry.voice !== undefined

function apply(entry, notes, identity) {
  const later = (note, than) => than === null || note.ts > than.ts || (note.ts === than.ts && note.pos > than.pos)
  let edited = null
  let scope = null
  const cats = new Map()
  for (const note of notes) {
    if (note.kind === 'react') {
      if (later(note, cats.get(note.identity) || null)) cats.set(note.identity, note)
      continue
    }
    if (note.identity !== entry.identity) continue
    if (note.kind === 'edit' && later(note, edited) && (note.body !== '' || hasAttach(entry))) edited = note
    if (note.kind === 'drop') scope = scope === 'all' || note.scope === 'all' ? 'all' : 'others'
  }
  if (scope === 'all' || (scope === 'others' && entry.identity !== identity)) return null
  const out = { ...entry }
  if (edited !== null) {
    out.text = edited.body
    out.edited = edited.ts
  }
  if (scope === 'others') out.removed = 'others'
  const setOf = (note) => note.cats || (note.cat === null ? [] : [note.cat])
  const reactions = CATS.map((cat) => ({ cat, who: [...cats].filter(([, note]) => setOf(note).includes(cat)).map(([who]) => who) })).filter(
    ({ who }) => who.length > 0
  )
  if (reactions.length > 0) out.reactions = reactions
  return out
}

module.exports = { REACTIONS, CATS, MARKS, QUOTE, marked, markOf, read, reply, attached, attachLabel, hasAttach, edit, drop, react, apply, short, cut, isId }
