// Проверка «Ответы, правка, удаление и реакции» (core/notes.js).
//
// Первая часть — без сети: правила заметок и лента двух устройств одного чата, в том числе устройство,
// у которого записей из журнала автора на диске нет. Остальное — ядра приложения через Hyperswarm:
// чат на двоих и группа из троих.
//
// Что проверяется: ответ хранит, на что он; править и убирать у других можно только своё; реакций
// у человека одна; подделку от чужого лента не принимает; старая сборка видит обычные сообщения с понятным
// текстом, потому что вид базы не меняется; заметки не трогают счётчик непрочитанных и последнее сообщение.
const crypto = require('hypercore-crypto')
const path = require('path')
const notes = require('../core/notes')
const { openChat, join, ops, messages, hex } = require('../core/chat')
const { openLog, fetchNode } = require('../core/base')
const { Feed } = require('../core/feed')
const LocalDB = require('../core/localdb')
const h = require('./helpers')

const WAIT = 40000
const until = (fn) => h.until(fn, WAIT)
const refused = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return err.message
  }
}

const entries = async (app, id) => (await app.readFeed(id)).entries
const find = async (app, id, text) => (await entries(app, id)).find((m) => m.text === text) || null
const cats = (entry) => (entry === null ? '' : entry.reactions.map((r) => r.cat + ':' + r.count + (r.mine ? '*' : '')).join(' '))

module.exports = async function notesCheck(report) {
  await rules(report)
  await offline(report)
  await pair(report)
  await group(report)
}

// ------------------------------------------------------------------ правила

async function rules(report) {
  report.step('1. Правила заметок')
  const writer = hex(crypto.randomBytes(32))
  const identity = hex(crypto.randomBytes(32))
  const id = writer + ':5'
  const entry = { id, identity, text: 'Встретимся\nв шесть у метро', ts: 1, writer }

  const r = notes.reply(entry, 'Хорошо')
  report.check('ответ: текст для старых сборок начинается с метки и показывает, на что ответ', r.text === '↩️ «Встретимся в шесть у метро»\nХорошо', r.text)
  report.check('ответ: в лишних полях имя сообщения, автор и его текст, а сам ответ отдельно', r.fields.reply.id === id && r.fields.reply.identity === identity && r.fields.body === 'Хорошо')
  const read = notes.read({ type: 'msg', text: r.text, ts: 2, ...r.fields })
  report.check('ответ читается обратно', read !== null && read.kind === 'reply' && read.body === 'Хорошо' && read.reply.text === entry.text)
  report.check('все виды записей начинаются с метки', [r, notes.edit(entry, 'x'), notes.drop(entry, 'all'), notes.react(entry, 'like'), notes.react(entry, null)].every((n) => notes.marked(n.text)))
  report.check(
    'текст для старых сборок понятен',
    notes.edit(entry, 'Встретимся в семь').text === '✏️ Исправлено: Встретимся в семь' &&
      notes.react(entry, 'like').text === '🐱 Реакция 👍 на «Встретимся в шесть у метро»' &&
      notes.drop(entry, 'others').text === '🗑 Удалено сообщение «Встретимся в шесть у метро»',
    notes.react(entry, 'like').text
  )
  const long = 'я'.repeat(20000)
  report.check('длинный ответ: текст для старых сборок обрезан до границы, сам ответ целиком', notes.reply(entry, long).text.length === 16 * 1024 && notes.reply(entry, long).fields.body === long)

  const bad = [
    { type: 'msg', text: '✏️ x', ts: 1, edit: 'чужое', body: 'x' },
    { type: 'msg', text: '✏️ x', ts: 1, edit: id, body: 5 },
    { type: 'msg', text: '🗑 x', ts: 1, drop: id, scope: 'everyone' },
    { type: 'msg', text: '🐱 Реакция', ts: 1, react: id, cat: 'dog' },
    { type: 'msg', text: '↩️ «x»', ts: 1, reply: { id, identity, text: 'x' }, body: 'y' },
    { type: 'msg', text: '↩️ «x»', ts: 1, reply: { id, identity: 'кто-то', text: 'x', image: false }, body: 'y' },
    { type: 'profile', text: '✏️ x', edit: id, body: 'x' }
  ]
  report.check('неверно составленные записи считаются обычными сообщениями', bad.every((op) => notes.read(op) === null))
  const several = notes.react(entry, 'laugh', ['laugh', 'like'])
  report.check(
    'запись о нескольких реакциях: весь набор, а сборкам до 0.16.0 — последняя поставленная',
    several.text === '🐱 Реакция 😂 на «Встретимся в шесть у метро»' && several.fields.cat === 'laugh' && several.fields.cats.join() === 'like,laugh',
    JSON.stringify(several.fields)
  )
  const readCats = (fields) => (notes.read({ type: 'msg', text: '🐱 Реакция', ts: 1, react: id, ...fields }) || {}).cats
  report.check(
    'запись сборки до 0.16.0 — набор из одного кота; негодный набор заменяется так же',
    readCats({ cat: 'love' }).join() === 'love' && readCats({ cat: null }).length === 0 && readCats({ cat: 'love', cats: ['like', 'dog'] }).join() === 'love' && readCats({ cat: 'love', cats: 'like' }).join() === 'love'
  )

  const other = hex(crypto.randomBytes(32))
  const at = (pos, fields) => ({ pos, identity, ts: pos, ...fields })
  const list = [
    at(1, { kind: 'edit', body: 'первая правка' }),
    at(3, { kind: 'edit', body: 'вторая правка' }),
    { pos: 2, identity: other, ts: 9, kind: 'edit', body: 'чужая правка' },
    at(4, { kind: 'react', cat: 'like' }),
    { pos: 5, identity: other, ts: 5, kind: 'react', cat: 'love' },
    { pos: 6, identity: other, ts: 6, kind: 'react', cat: 'laugh' }
  ]
  const seen = notes.apply(entry, list, other)
  report.check('действует поздняя правка автора, чужая не в счёт', seen.text === 'вторая правка' && seen.edited === 3, seen.text)
  report.check(
    'записи сборки до 0.16.0: у каждого одна реакция, поздняя; порядок — как у котов',
    JSON.stringify(seen.reactions) === JSON.stringify([{ cat: 'like', who: [identity] }, { cat: 'laugh', who: [other] }]),
    JSON.stringify(seen.reactions)
  )
  const many = notes.apply(entry, [...list, { pos: 7, identity: other, ts: 7, kind: 'react', cat: 'love', cats: ['like', 'love', 'pray'] }], other)
  report.check(
    'с 0.16.0 у человека набор реакций: поздняя запись заменяет весь набор',
    JSON.stringify(many.reactions) === JSON.stringify([{ cat: 'like', who: [identity, other] }, { cat: 'love', who: [other] }, { cat: 'pray', who: [other] }]),
    JSON.stringify(many.reactions)
  )
  const gone = [at(7, { kind: 'drop', scope: 'others' })]
  report.check('убранное у остальных: у автора с пометкой, у других его нет', notes.apply(entry, gone, identity).removed === 'others' && notes.apply(entry, gone, other) === null)
  report.check('убранное у всех не видно никому', notes.apply(entry, [at(8, { kind: 'drop', scope: 'all' })], identity) === null)
  report.check('чужое удаление не действует', notes.apply(entry, [{ pos: 9, identity: other, ts: 9, kind: 'drop', scope: 'all' }], identity) !== null)
  report.check('пустой текст правки годится только для подписи к картинке', notes.apply(entry, [at(10, { kind: 'edit', body: '' })], other).text === entry.text)
}

// ------------------------------------------------------------------ лента без сети

async function offline(report) {
  report.step('2. Лента: заметки вне показа, а записи, которых нет на диске, ждут из сети')
  const root = h.tmpRoot('notes-feed')
  const encryptionKey = crypto.randomBytes(32)
  const make = async (name, key) => {
    const store = await h.makeStore(root, name)
    const chat = await openChat(store, { key, encryptionKey, ackInterval: 100 })
    return { name, store, chat }
  }
  const feedOf = async (device, dir) => {
    const db = new LocalDB(path.join(root, dir))
    await db.ready()
    const feed = new Feed(db, 'chat')
    await feed.ready()
    await feed.add(device.chat, { first: true })
    return { db, feed }
  }

  const alice = await h.newPerson()
  const bob = await h.newPerson()
  const a = await make('a', null)
  await a.chat.append(ops.init(a.chat, alice.device))
  await a.chat.append(ops.addMember(bob.identityPublicKey))
  const b = await make('b', a.chat.key)
  const unlink = h.link(a.chat, b.chat)
  await h.settle([a.chat, b.chat])
  await join(b.chat, bob.device)
  await h.settle([a.chat, b.chat])

  const me = { a: alice.identityPublicKey, b: bob.identityPublicKey }
  const send = async (device, text, fields = null) => {
    await device.chat.append(ops.msg(text, Date.now(), null, fields))
    await h.settle([a.chat, b.chat])
  }
  await send(a, 'Встретимся в шесть')
  const first = (await messages(a.chat)).find((m) => m.text === 'Встретимся в шесть')
  const target = { ...first, image: undefined }
  const reply = notes.reply(target, 'Хорошо')
  await send(b, reply.text, reply.fields)
  const fix = notes.edit(target, 'Встретимся в семь')
  await send(a, fix.text, fix.fields)
  const like = notes.react(target, 'like')
  await send(b, like.text, like.fields)
  // Подделка: Боб «исправляет» и «убирает» чужое сообщение
  const forged = notes.edit(target, 'Не приду')
  await send(b, forged.text, forged.fields)
  const forgedDrop = notes.drop(target, 'all')
  await send(b, forgedDrop.text, forgedDrop.fields)

  const atB = await feedOf(b, 'b-feed')
  const list = await atB.feed.read({ me: hex(me.b) })
  const texts = list.map((m) => m.text)
  report.check('в ленте два сообщения: исходное и ответ; заметок в показе нет', texts.length === 2, JSON.stringify(texts))
  const shown = list[0]
  report.check('правка автора действует, подделка Боба нет', shown.text === 'Встретимся в семь' && shown.edited > 0, shown.text)
  report.check('реакция Боба на месте', JSON.stringify(shown.reactions) === JSON.stringify([{ cat: 'like', who: [hex(me.b)] }]))
  report.check('ответ: текст ответа и на что он', list[1].text === 'Хорошо' && list[1].reply.id === first.id && list[1].reply.text === 'Встретимся в шесть')
  report.check('size считает только записи для показа', atB.feed.size === 2, String(atB.feed.size))
  const old = (await messages(b.chat)).map((m) => m.text)
  report.check('старая сборка видит те же записи обычными сообщениями', old.length === 6 && old[2].startsWith('✏️ Исправлено: '), JSON.stringify(old))

  // Устройство без журнала Алисы на диске: записи её заметок придётся ждать
  unlink()
  const logA = openLog(b.chat, hex(a.chat.local.key))
  await logA.ready()
  await logA.clear(0, logA.length)
  await logA.close()
  const fresh = await feedOf(b, 'b-feed-2')
  const before = await fresh.feed.read({ me: hex(me.b) })
  const waiting = await fresh.feed.pending()
  report.check('без журнала автора правка не применена и не показана, её ждут', before.length === 2 && before[0].text === 'Встретимся в шесть' && waiting.length === 1, JSON.stringify(before.map((m) => m.text)))
  h.link(a.chat, b.chat)
  const wait = fetchNode(b.chat, waiting[0].writer, waiting[0].number)
  const op = await wait.done
  report.check('запись пришла из сети', op !== null && op.edit === first.id)
  await fresh.feed.resolve(waiting[0].pos, op)
  const after = await fresh.feed.read({ me: hex(me.b) })
  report.check('когда пришла, правка встала на место', after[0].text === 'Встретимся в семь' && (await fresh.feed.pending()).length === 0 && fresh.feed.size === 2)

  for (const { feed, db } of [atB, fresh]) {
    await feed.close()
    await db.close()
  }
  for (const device of [a, b]) {
    await device.chat.close()
    await device.store.close()
  }
  await h.cleanup(root, [])
}

// ------------------------------------------------------------------ чат на двоих

async function pair(report) {
  report.step('3. Чат на двоих через Hyperswarm')
  const w = await h.world('notes-pair')
  const a = await w.start('alice')
  const b = await w.start('bob')
  const { id: idA, invite } = await a.createChat(b.profile().address)
  const { id: idB } = await b.acceptInvite(invite)
  await until(async () => (await b.listChats()).some((c) => c.id === idB && c.state === 'ready' && c.peerJoined))

  await a.send(idA, 'Встретимся в шесть')
  await until(async () => (await find(b, idB, 'Встретимся в шесть')) !== null)
  const atB = await find(b, idB, 'Встретимся в шесть')
  await b.send(idB, 'Хорошо', { reply: atB.pos })
  const replied = await until(async () => {
    const m = await find(a, idA, 'Хорошо')
    return m !== null && m.reply !== null
  })
  const r = await find(a, idA, 'Хорошо')
  report.check('ответ дошёл: у Алисы видно, что это ответ на её сообщение', replied && r.reply.mine && r.reply.text === 'Встретимся в шесть' && r.reply.id === atB.id)
  report.check('Боб видит свой ответ так же', (await find(b, idB, 'Хорошо')).reply.mine === false)

  const mine = await find(a, idA, 'Встретимся в шесть')
  report.check('чужое сообщение не исправить', (await refused(() => b.edit(idB, atB.pos, 'Не приду'))) !== null)
  await a.edit(idA, mine.pos, 'Встретимся в семь')
  const edited = await until(async () => ((await find(b, idB, 'Встретимся в семь')) || {}).edited > 0)
  report.check('правка дошла до Боба, у сообщения отметка «исправлено»', edited)
  report.check('у Алисы то же', ((await find(a, idA, 'Встретимся в семь')) || {}).edited > 0)
  const quote = await find(b, idB, 'Хорошо')
  report.check('цитата в ответе осталась прежней: она снимок', quote.reply.text === 'Встретимся в шесть')

  const target = await find(b, idB, 'Встретимся в семь')
  await b.react(idB, target.pos, 'like')
  await until(async () => cats(await find(a, idA, 'Встретимся в семь')) === 'like:1')
  await a.react(idA, mine.pos, 'like')
  await until(async () => cats(await find(b, idB, 'Встретимся в семь')) === 'like:2*')
  report.check('две реакции «нравится», своя отмечена', cats(await find(a, idA, 'Встретимся в семь')) === 'like:2*')
  await b.react(idB, target.pos, 'laugh')
  const added = await until(async () => cats(await find(a, idA, 'Встретимся в семь')) === 'like:2* laugh:1')
  report.check('Боб поставил ещё одну реакцию: у человека их может быть несколько', added, cats(await find(a, idA, 'Встретимся в семь')))
  await b.react(idB, target.pos, 'like', false)
  const one = await until(async () => cats(await find(a, idA, 'Встретимся в семь')) === 'like:1* laugh:1')
  report.check('Боб снял одну из своих, вторая осталась', one, cats(await find(a, idA, 'Встретимся в семь')))
  await b.react(idB, target.pos, 'love')
  await until(async () => cats(await find(a, idA, 'Встретимся в семь')) === 'like:1* love:1 laugh:1')
  await b.react(idB, target.pos, null)
  const off = await until(async () => cats(await find(a, idA, 'Встретимся в семь')) === 'like:1*')
  report.check('Боб снял все свои реакции разом', off, cats(await find(a, idA, 'Встретимся в семь')))
  report.check('реакции, которой нет, не поставить', (await refused(() => b.react(idB, target.pos, 'dog'))) !== null)
  const reacted = (await find(a, idA, 'Встретимся в семь')).reactions[0]
  report.check('у реакции видно, чья она', reacted.people.length === 1 && reacted.people[0] === a.profile().address)

  const listA = (await a.listChats()).find((c) => c.id === idA)
  report.check('реакции не прибавляют непрочитанных', listA.unread === 1, String(listA.unread))
  report.check('последнее в списке чатов — сообщение, а не реакция', listA.last.text === 'Хорошо', listA.last.text)

  // Удаление
  await a.send(idA, 'Секрет')
  await a.send(idA, 'Ещё секрет')
  await a.send(idA, 'Лишнее')
  await until(async () => (await find(b, idB, 'Лишнее')) !== null)
  const secret = await find(a, idA, 'Секрет')
  report.check('чужое сообщение у других не убрать', (await refused(async () => b.remove(idB, (await find(b, idB, 'Секрет')).pos, 'all'))) !== null)
  await b.remove(idB, (await find(b, idB, 'Лишнее')).pos, 'me')
  report.check('Боб убрал чужое у себя: у него нет', (await find(b, idB, 'Лишнее')) === null)
  await h.sleep(1500)
  report.check('а у Алисы оно осталось', (await find(a, idA, 'Лишнее')) !== null)
  await a.remove(idA, secret.pos, 'others')
  const gone = await until(async () => (await find(b, idB, 'Секрет')) === null)
  report.check('Алиса убрала у собеседника: у Боба его нет', gone)
  report.check('у Алисы оно осталось с пометкой', ((await find(a, idA, 'Секрет')) || {}).removed === 'others')
  await a.remove(idA, (await find(a, idA, 'Ещё секрет')).pos, 'all')
  const all = await until(async () => (await find(b, idB, 'Ещё секрет')) === null && (await find(a, idA, 'Ещё секрет')) === null)
  report.check('убранное у всех пропало у обоих', all)
  const listB = (await b.listChats()).find((c) => c.id === idB)
  // После ответа Боба Алиса писала только то, что потом убрала
  report.check('убранное не считается непрочитанным', listB.unread === 0, String(listB.unread))
  report.check('и последним в списке чатов не стоит', listB.last.text === 'Хорошо', listB.last.text)
  report.check('лента не просит показать более ранние из-за убранных', (await b.readFeed(idB)).earlier === false)

  // Цитата ведёт к сообщению
  const located = await b.locate(idB, atB.id)
  report.check('по имени сообщения из цитаты находится его место', located === atB.pos)
  report.check('убранное по имени не находится', (await b.locate(idB, secret.id)) === null)

  // Старая сборка видит обычные сообщения
  const old = (await messages(a.chats.get(idA).base)).map((m) => m.text)
  report.check(
    'в базе чата — обычные сообщения с понятным текстом',
    old.some((t) => t.startsWith('↩️ «Встретимся в шесть»')) && old.some((t) => t.startsWith('🐱 Реакция 👍')) && old.some((t) => t.startsWith('🗑 Удалено сообщение «Секрет»')),
    JSON.stringify(old)
  )

  // После перезапуска всё на месте
  await w.stop('bob')
  const b2 = await w.start('bob')
  await until(async () => (await entries(b2, idB)).length > 0)
  const again = await find(b2, idB, 'Встретимся в семь')
  report.check('после перезапуска правка, реакции и убранное на месте', again !== null && cats(again) === 'like:1' && (await find(b2, idB, 'Лишнее')) === null && (await find(b2, idB, 'Секрет')) === null)
  await w.end()
}

// ------------------------------------------------------------------ группа

async function group(report) {
  report.step('4. Группа')
  const w = await h.world('notes-group', { rekeyWait: 3000 })
  const a = await w.start('alice')
  const b = await w.start('bob')
  const c = await w.start('vera')
  for (const [app, name] of [[a, 'Алиса'], [b, 'Боб'], [c, 'Вера']]) await app.setName(name)
  for (const other of [b, c]) {
    const { invite } = await a.createChat(other.profile().address)
    await other.acceptInvite(invite)
  }
  await until(async () => (await a.listChats()).filter((one) => one.group === null && one.peerJoined).length === 2)
  const { id } = await a.groups.create('Дача', [b.profile().address, c.profile().address])
  const ids = { a: id }
  for (const [key, app] of [['b', b], ['c', c]]) {
    await until(async () => ((await app.listChats()).find((one) => one.group !== null) || {}).state === 'invited')
    ids[key] = (await app.listChats()).find((one) => one.group !== null).id
    await app.groups.answer(ids[key], true)
    await until(async () => ((await app.listChats()).find((one) => one.id === ids[key]) || {}).state === 'ready')
  }
  await a.send(id, 'Кто едет в субботу?')
  for (const [key, app] of [['b', b], ['c', c]]) await until(async () => (await find(app, ids[key], 'Кто едет в субботу?')) !== null)
  const atB = await find(b, ids.b, 'Кто едет в субботу?')
  await b.send(ids.b, 'Я', { reply: atB.pos })
  await b.react(ids.b, atB.pos, 'love')
  const atC = await find(c, ids.c, 'Кто едет в субботу?')
  await c.react(ids.c, atC.pos, 'love')
  const both = await until(async () => cats(await find(a, id, 'Кто едет в субботу?')) === 'love:2')
  report.check('реакции двух участников сложились', both, cats(await find(a, id, 'Кто едет в субботу?')))
  const atA = await until(async () => ((await find(a, id, 'Я')) || {}).reply !== undefined)
  const r = await find(a, id, 'Я')
  report.check('ответ в группе: видно, на чьё сообщение', atA && r.reply !== null && r.reply.mine && r.author === b.profile().address)
  const people = (await find(a, id, 'Кто едет в субботу?')).reactions[0].people.sort()
  report.check('у реакции видно, кто её поставил', JSON.stringify(people) === JSON.stringify([b.profile().address, c.profile().address].sort()))

  const mine = await find(b, ids.b, 'Я')
  await b.remove(ids.b, mine.pos, 'others')
  const gone = await until(async () => (await find(a, id, 'Я')) === null && (await find(c, ids.c, 'Я')) === null)
  report.check('убранное у участников пропало у остальных', gone)
  report.check('у автора осталось с пометкой', ((await find(b, ids.b, 'Я')) || {}).removed === 'others')
  await w.end()
}
