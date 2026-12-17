// Проверка «Поиск по переписке» (core/search.js).
//
// Первая часть — без сети: как текст приводится к виду для сравнения, какие запросы слишком коротки,
// отрывок вокруг найденного и места найденного в нём. Вторая — ядра приложения через Hyperswarm:
// чат на двоих и группа из троих.
//
// Что проверяется: ищется по всем чатам сразу, новые первыми; регистр и «ё» не важны; нужны все слова
// запроса; ищется исправленный текст, а не прежний; убранное не находится (у себя — только у себя);
// заметки, стикеры и события группы не находятся; новое сообщение находится без перезапуска;
// на диск указатель не пишется.
const fs = require('fs')
const path = require('path')
const { Search, fold, termsOf, hits, snippet } = require('../core/search')
const h = require('./helpers')

const WAIT = 40000
const until = (fn) => h.until(fn, WAIT)
const find = async (app, id, text) => (await app.readFeed(id)).entries.find((m) => m.text === text) || null
const texts = (found) => found.results.map((r) => r.text)

module.exports = async function searchCheck(report) {
  rules(report)
  await live(report)
}

// ------------------------------------------------------------------ правила

function rules(report) {
  report.step('1. Текст для сравнения и отрывок')
  report.check('строчные буквы, «ё» как «е», длина та же', fold('Ёлка в СУББОТУ') === 'елка в субботу' && fold('Ёлка').length === 4)
  const odd = 'İx'
  report.check('буква, у которой строчная длиннее, остаётся как есть: места не съезжают', fold(odd).length === odd.length, JSON.stringify(fold(odd)))
  report.check('запрос короче двух букв — искать нечего', termsOf('а').length === 0 && termsOf('  ').length === 0 && termsOf('ab').length === 1)
  report.check('слова запроса — по пробелам', JSON.stringify(termsOf(' Павлик  СУББОТА ')) === '["павлик","суббота"]')
  report.check('места слов слиты, если пересекаются', JSON.stringify(hits('абвгд абв', ['абв', 'бвг'])) === '[[0,4],[6,9]]')

  const text = 'Начало длинного сообщения, в котором много слов до нужного места, а потом наконец встречается Павлик и суббота, и ещё немного текста после'
  const item = { text, folded: fold(text) }
  const cut = snippet(item, termsOf('павлик суббот'))
  const marked = cut.marks.map(([a, b]) => cut.text.slice(a, b))
  report.check('длинное сообщение: отрывок начинается с «…» и со слова', cut.text.startsWith('…') && !cut.text.startsWith('… '), cut.text)
  report.check('места найденного в отрывке указывают на слова запроса', JSON.stringify(marked) === '["Павлик","суббот"]', JSON.stringify(marked))
  const lines = snippet({ text: 'раз\nдва Павлик', folded: fold('раз\nдва Павлик') }, ['павлик'])
  report.check('отрывок в одну строку', lines.text === 'раз два Павлик' && lines.text.slice(...lines.marks[0]) === 'Павлик', JSON.stringify(lines))
  const emoji = 'ab'.repeat(20) + '😀'.repeat(20) + ' кот'
  const safe = snippet({ text: emoji, folded: fold(emoji) }, ['кот'])
  report.check('отрывок не режет смайлик пополам', !/^…[\udc00-\udfff]/.test(safe.text) && safe.text.slice(...safe.marks[0]) === 'кот', safe.text)
}

// ------------------------------------------------------------------ ядра через сеть

async function live(report) {
  report.step('2. Поиск по чатам через Hyperswarm')
  const w = await h.world('search', { rekeyWait: 3000 })
  const a = await w.start('alice')
  const b = await w.start('bob')
  const c = await w.start('vera')
  for (const [app, name] of [[a, 'Алиса'], [b, 'Боб'], [c, 'Вера']]) await app.setName(name)
  const { id: ab, invite } = await a.createChat(b.profile().address)
  const { id: ba } = await b.acceptInvite(invite)
  const { invite: inviteC } = await a.createChat(c.profile().address)
  await c.acceptInvite(inviteC)
  await until(async () => (await a.listChats()).filter((one) => one.group === null && one.peerJoined).length === 2)

  await a.send(ab, 'Встретимся у Павлика в субботу')
  await b.send(ba, 'Ёлка стоит у входа')
  await a.send(ab, '\u{1F431} Стикер: Привет')
  await a.send(ab, 'Привет всем')
  await until(async () => (await find(b, ba, 'Привет всем')) !== null && (await find(a, ab, 'Ёлка стоит у входа')) !== null)

  const { id: g } = await a.groups.create('Дача', [b.profile().address, c.profile().address])
  const gid = { a: g }
  for (const [key, app] of [['b', b], ['c', c]]) {
    await until(async () => ((await app.listChats()).find((one) => one.group !== null) || {}).state === 'invited')
    gid[key] = (await app.listChats()).find((one) => one.group !== null).id
    await app.groups.answer(gid[key], true)
    await until(async () => ((await app.listChats()).find((one) => one.id === gid[key]) || {}).state === 'ready')
  }
  await c.send(gid.c, 'В субботу возьму ёлочные игрушки')
  await until(async () => (await find(a, g, 'В субботу возьму ёлочные игрушки')) !== null)

  const saturday = await a.searchMessages('СУББОТ')
  report.check(
    'одно слово находится во всех чатах, без учёта регистра, новые первыми',
    JSON.stringify(texts(saturday)) === JSON.stringify(['В субботу возьму ёлочные игрушки', 'Встретимся у Павлика в субботу']) && saturday.total === 2,
    JSON.stringify(texts(saturday))
  )
  const [inGroup, inPair] = saturday.results
  report.check(
    'у найденного: чат, место, своё ли, автор в группе',
    inGroup.chatId === g && inGroup.author === c.profile().address && !inGroup.mine && inPair.chatId === ab && inPair.mine && inPair.author === null && inPair.pos >= 0,
    JSON.stringify({ g, ab, inGroup: [inGroup.chatId, inGroup.author, inGroup.mine], vera: c.profile().address, inPair: [inPair.chatId, inPair.mine, inPair.author, inPair.pos] })
  )
  report.check('место найденного в отрывке', inPair.text.slice(...inPair.marks[0]) === 'субботу' || inPair.text.slice(...inPair.marks[0]) === 'суббот', JSON.stringify(inPair.marks))
  const fir = texts(await a.searchMessages('елочн'))
  const big = texts(await a.searchMessages('ЁЛКА'))
  report.check('«е» находит «ё», «Ё» — «ё»', JSON.stringify(fir) === '["В субботу возьму ёлочные игрушки"]' && JSON.stringify(big) === '["Ёлка стоит у входа"]', JSON.stringify([fir, big]))
  report.check('нужны все слова запроса', texts(await a.searchMessages('павлик суббот')).length === 1 && texts(await a.searchMessages('павлик воскресенье')).length === 0)
  report.check('по одной букве не ищет', (await a.searchMessages('в')).total === 0)
  report.check('стикеры не находятся', JSON.stringify(texts(await a.searchMessages('привет'))) === '["Привет всем"]')
  report.check('события группы не находятся', (await a.searchMessages('дача')).total === 0)

  // Два поиска разом на свежем указателе: второй ждёт чтения, начатого первым, а не берёт недочитанное
  const fresh = new Search(a)
  const [one, two] = await Promise.all([fresh.find('суббот'), fresh.find('суббот')])
  fresh.close()
  report.check('два поиска разом на свежем указателе находят одно и то же', one.total === 2 && two.total === 2, one.total + ' / ' + two.total)

  // Новое после первого поиска находится сразу
  await b.send(ba, 'Павлик просил не опаздывать')
  await until(async () => (await find(a, ab, 'Павлик просил не опаздывать')) !== null)
  report.check('новое сообщение находится без перезапуска', texts(await a.searchMessages('павлик'))[0] === 'Павлик просил не опаздывать')

  // Правка: ищется новый текст
  const meet = await find(a, ab, 'Встретимся у Павлика в субботу')
  await a.edit(ab, meet.pos, 'Встретимся у Павлика в воскресенье')
  await until(async () => (await find(b, ba, 'Встретимся у Павлика в воскресенье')) !== null)
  report.check('исправленное находится по новому тексту, а не по прежнему', texts(await b.searchMessages('воскрес')).length === 1 && !texts(await b.searchMessages('суббот')).some((t) => /Павлика/.test(t)))

  // Заметки не находятся: у старой сборки это строки «✏️ Исправлено», «🐱 Реакция»
  const hello = await find(b, ba, 'Привет всем')
  await b.react(ba, hello.pos, 'like')
  await until(async () => ((await find(a, ab, 'Привет всем')) || { reactions: [] }).reactions.length === 1)
  report.check('реакции и правки не находятся', (await a.searchMessages('реакция')).total === 0 && (await a.searchMessages('исправлено')).total === 0)

  // Убранное
  await a.send(ab, 'Убрать у всех: пароль от вайфая')
  await a.send(ab, 'Убрать у собеседника: пароль от двери')
  await b.send(ba, 'Убрать у себя: пароль от почты')
  await until(async () => (await find(b, ba, 'Убрать у собеседника: пароль от двери')) !== null && (await find(a, ab, 'Убрать у себя: пароль от почты')) !== null)
  report.check('до удаления находятся все три', (await b.searchMessages('пароль')).total === 3 && (await a.searchMessages('пароль')).total === 3)
  await a.remove(ab, (await find(a, ab, 'Убрать у всех: пароль от вайфая')).pos, 'all')
  await a.remove(ab, (await find(a, ab, 'Убрать у собеседника: пароль от двери')).pos, 'others')
  await b.remove(ba, (await find(b, ba, 'Убрать у себя: пароль от почты')).pos, 'me')
  await until(async () => (await find(b, ba, 'Убрать у всех: пароль от вайфая')) === null && (await find(b, ba, 'Убрать у собеседника: пароль от двери')) === null)
  const atB = texts(await b.searchMessages('пароль'))
  const atA = texts(await a.searchMessages('пароль'))
  report.check('у Боба убранное не находится: ни у всех, ни у собеседника, ни у себя', atB.length === 0, JSON.stringify(atB))
  report.check(
    'у Алисы находится только своё, убранное у собеседника, и сообщение Боба, которое он убрал лишь у себя',
    JSON.stringify(atA) === JSON.stringify(['Убрать у себя: пароль от почты', 'Убрать у собеседника: пароль от двери']),
    JSON.stringify(atA)
  )

  // Сколько отдавать
  for (let i = 1; i <= 5; i++) await a.send(ab, 'Список покупок, пункт ' + i)
  const some = await a.searchMessages('покупок', { limit: 2 })
  report.check('limit ограничивает найденное, total считает всё', some.results.length === 2 && some.total === 5 && some.results[0].text.endsWith('5'), some.total + ' / ' + texts(some).join(' | '))

  // Поиск в одном чате: все места, от нового к старому по ленте
  const inChat = await a.searchChat(ab, 'ПОКУПОК пункт')
  const newest = (await a.searchMessages('пункт 5')).results[0]
  report.check(
    'в одном чате: все места найденного, от нового к старому, первое — самое новое сообщение',
    inChat.total === 5 && inChat.positions.length === 5 && inChat.positions.every((pos, i) => i === 0 || pos < inChat.positions[i - 1]) && inChat.positions[0] === newest.pos,
    JSON.stringify(inChat)
  )
  const inGroupOnly = await a.searchChat(g, 'суббот')
  report.check('в одном чате другие чаты не ищутся', inGroupOnly.total === 1 && inGroupOnly.positions[0] === inGroup.pos, JSON.stringify(inGroupOnly))
  const short = await a.searchChat(ab, 'п')
  report.check('по одной букве в чате не ищется', short.total === 0 && short.positions.length === 0)
  const stranger = await a.searchChat('нет-такого', 'пункт').then(
    () => 'нашлось',
    (err) => err.message
  )
  report.check('чужой id не принимается', stranger === 'Такого чата нет', stranger)

  // Указатель не на диске: ни одного найденного слова в открытом виде в папке данных
  const plain = []
  const walk = (dir) => {
    for (const one of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, one.name)
      if (one.isDirectory()) walk(full)
      else if (fs.readFileSync(full).includes(Buffer.from('покупок'))) plain.push(path.relative(w.root, full))
    }
  }
  // Файлы базы заняты, пока ядро работает: смотрим после остановки
  await w.stop('alice')
  walk(path.join(w.root, 'alice'))
  report.check('в папке данных найденное слово в открытом виде не лежит', plain.length === 0, plain.join(', '))

  await w.end()
}
