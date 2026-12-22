// Проверка упоминаний (core/mentions.js) и того, о чём уведомлять в чате (core/levels.js).
//
// Первая часть — без сети: как зовут каждого, где в тексте упоминание, чему в чужой записи не верить, что видит
// сборка до 0.26.0. Дальше — ядра приложения в одном процессе через Hyperswarm: группа Алисы, Боба и Веры,
// у Веры потом второе устройство.
//
// Что проверяется: @Имя зовёт одного, @all — всех, @here — только тех, к кому сообщение пришло сразу; зовут и ответ,
// и подпись к картинке и файлу, и ссылка с превью; правка зовёт и перестаёт звать; своя подпись собеседника в чат
// не уходит; в чате на двоих и в «Сохранённых» звать некого; выбор уведомлений доходит до второго своего устройства.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const mentions = require('../core/mentions')
const notes = require('../core/notes')
const { Levels } = require('../core/levels')
const { pictureHead, until: wait, world } = require('./helpers')

const until = (fn, timeout = 40000) => wait(fn, timeout)
const ME = 'aa'.repeat(32)
const VERA = 'bb'.repeat(32)
const OTHER = 'cc'.repeat(32)

module.exports = async function mentionsCheck(report) {
  rules(report)
  records(report)
  await network(report)
}

function rules(report) {
  report.step('1. Как кого зовут и где в тексте упоминание')
  const people = (...names) => names.map((name, i) => ({ identity: String(i), name, address: 'abcdef' + 'y'.repeat(42) + 'end' + i }))
  const tags = (...names) => [...mentions.tagsOf(people(...names)).values()].join(' | ')
  report.check('по имени, каким человек зовёт себя', tags('Вера', 'Боб') === '@Вера | @Боб', tags('Вера', 'Боб'))
  report.check('одинаковые имена различает конец адреса', tags('Вера', 'вера', 'Боб') === '@Вера end0 | @вера end1 | @Боб', tags('Вера', 'вера', 'Боб'))
  report.check('имена «all» и «here» — тоже: иначе позвали бы всех', tags('All', 'here') === '@All end0 | @here end1', tags('All', 'here'))
  report.check('без имени — коротким адресом', tags('') === '@abcdef…end0', tags(''))

  const known = new Map([[VERA, '@Вера'], [OTHER, '@Вера Петрова']])
  const found = (text) => mentions.find(text, known).map(({ tag, who }) => tag + '=' + (who === VERA ? 'В' : who === OTHER ? 'П' : who)).join(' ')
  const cases = [
    ['@Вера, привет', '@Вера=В'],
    ['привет @вера', '@вера=В'],
    ['@Вера Петрова пришла', '@Вера Петрова=П'],
    ['(@Вера) и «@all»', '@Вера=В @all=all'],
    ['@All сбор', '@All=all'],
    ['кто @here?', '@here=here'],
    ['Готово.\n@Вера', '@Вера=В'],
    ['😀@Вера😀', '@Вера=В'],
    ['@Вера @Вера', '@Вера=В'],
    ['с @Верами', ''],
    ['почта ivan@all.ru', ''],
    ['https://site.ru/@Вера', ''],
    ['@allo @hereby @ @', ''],
    ['', '']
  ]
  const wrong = cases.filter(([text, want]) => found(text) !== want).map(([text]) => text + ' → ' + found(text))
  report.check('упоминания находятся, а почта, адреса страниц и другие слова — нет', wrong.length === 0, wrong.join('; '))
  const at = mentions.spans('Ну @Вера, @Вера', [{ tag: '@Вера', who: VERA }]).map(({ start, end }) => start + '-' + end).join()
  report.check('место в тексте — каждое', at === '3-8,10-15', at)

  report.step('2. Чему в чужой записи не верить')
  const ref = (list, body) => JSON.stringify((mentions.mentionsRef(list, body) || []).map(({ tag }) => tag))
  report.check('годное принимается, лишние поля отбрасываются', JSON.stringify(mentions.mentionsRef([{ tag: '@Вера', who: VERA, x: 1 }], '@Вера')) === JSON.stringify([{ tag: '@Вера', who: VERA }]))
  report.check('чего в тексте не видно, то не зовёт', ref([{ tag: '@Вера', who: VERA }, { tag: '@all', who: 'all' }], 'просто текст, @Вера') === '["@Вера"]')
  report.check('«@Вера», которая зовёт всех, не годится', mentions.mentionsRef([{ tag: '@Вера', who: 'all' }], '@Вера') === null)
  const bad = [null, 'да', [null], [{ tag: 'Вера', who: VERA }], [{ tag: '@', who: VERA }], [{ tag: '@Вера', who: 'x' }], [{ tag: '@Ве\nра', who: VERA }], [{ tag: '@' + 'а'.repeat(200), who: VERA }], Array(65).fill({ tag: '@Вера', who: VERA })]
  report.check('кривые списки отбрасываются', bad.every((list) => mentions.mentionsRef(list, '@Вера Вера @Ве\nра @' + 'а'.repeat(200)) === null))

  const entry = (who, fields = {}) => ({ identity: OTHER, at: 1000, ts: 1000, mentions: [{ tag: '@x', who }], ...fields })
  report.check('зовут меня, всех, другого', mentions.callOf(entry(ME), ME) === 'me' && mentions.callOf(entry('all'), ME) === 'all' && mentions.callOf(entry(VERA), ME) === null)
  report.check('своё сообщение меня не зовёт', mentions.callOf(entry('all', { identity: ME }), ME) === null)
  report.check('@here зовёт, только если сообщение пришло сразу', mentions.callOf(entry('here'), ME) === 'here' && mentions.callOf(entry('here', { at: 1000 + mentions.HERE_FOR + 1 }), ME) === null)
  report.check('и если это не история', mentions.callOf(entry('here', { history: true }), ME) === null && mentions.callOf(entry('all', { history: true }), ME) === 'all')
}

function records(report) {
  report.step('3. Запись в журнале')
  const list = [{ tag: '@Вера', who: VERA }]
  const { text, fields } = notes.mentioned('@Вера, привет', list)
  const said = notes.read({ type: 'msg', ts: 1, text, ...fields })
  report.check('упоминание читается из записи', said !== null && said.kind === 'mention' && said.body === '@Вера, привет' && said.mentions[0].who === VERA)
  report.check('сборке до 0.26.0 виден тот же текст со знаком', text === '🔔 @Вера, привет' && notes.markOf(text) === 'mention', text)
  report.check('с негодным списком текст остаётся, но никого не зовёт', JSON.stringify(notes.read({ type: 'msg', ts: 1, text, body: 'привет', mentions: [{ tag: '@Вера', who: VERA }] })) === JSON.stringify({ kind: 'mention', body: 'привет' }))
  const entry = { pos: 1, id: ME + ':1', identity: OTHER, ts: 1, text: '@Вера, привет', mentions: list }
  const edit = (body, extra = {}) => notes.apply(entry, [{ pos: 2, identity: OTHER, ts: 2, kind: 'edit', body, ...extra }], ME)
  report.check('правка без имени больше не зовёт', edit('привет').mentions === undefined && edit('@Вера!').mentions.length === 1)
  report.check('правка может позвать другого', edit('@all', { mentions: [{ tag: '@all', who: 'all' }] }).mentions[0].who === 'all')
  const levels = new Levels({})
  const mark = (level, ts = 5) => levels._read({ level, ts })
  report.check('при равном времени верен тот выбор, что тише', levels.tie(mark('none'), mark('mentions')) && levels.tie(mark('mentions'), mark('all')) && !levels.tie(mark('all'), mark('none')) && mark('громко') === null)
}

async function network(report) {
  const w = await world('mentions')
  const address = (app) => app.profile().address
  const chats = async (app) => app.listChats()
  const group = async (app) => (await chats(app)).find((c) => c.group !== null && c.group.title === 'Работа')
  const entries = async (app) => (await app.readFeed((await group(app)).id)).entries.filter((m) => m.event === null)
  const seen = async (app, text) => {
    let entry
    await until(async () => (entry = (await entries(app)).find((m) => m.text === text)) !== undefined)
    return entry
  }
  const calls = async (app, text) => (await seen(app, text)).call
  const readAll = async (app) => app.markRead((await group(app)).id, (await entries(app)).pop().pos)
  const refusal = async (fn) => {
    try {
      await fn()
      return ''
    } catch (err) {
      return err.message
    }
  }
  try {
    report.step('4. Группа: Алиса, Боб и Вера')
    const [a, b, c] = await Promise.all(['a', 'b', 'c'].map((who) => w.start(who)))
    for (const [app, name] of [[a, 'Алиса'], [b, 'Боб'], [c, 'Вера']]) await app.setName(name)
    let withC = null
    for (const app of [b, c]) {
      const { id, invite } = await a.createChat(address(app))
      await app.acceptInvite(invite)
      await until(async () => (await chats(a)).some((chat) => chat.id === id && chat.peerJoined) && (await chats(app)).some((chat) => chat.peer === address(a) && chat.state === 'ready'))
      withC = id
    }
    await a.renameContact(address(c), 'Верочка с работы')
    await a.groups.create('Работа', [address(b), address(c)])
    for (const app of [b, c]) {
      await until(async () => ((await group(app)) || {}).state === 'invited')
      await app.groups.answer((await group(app)).id, true)
    }
    await until(async () => (await Promise.all([a, b, c].map(group))).every((g) => g !== undefined && g.state === 'ready' && !g.moving && g.group.people.filter((p) => p.tag !== null && p.name !== '').length === 3))
    const id = (await group(a)).id
    const tag = (await group(a)).group.people.find((p) => p.address === address(c)).tag
    report.check('зовут именем, которое человек дал себе сам, а не своей подписью', tag === '@Вера', tag)

    await a.send(id, '@вера, посмотри')
    const got = await seen(c, '@вера, посмотри')
    report.check('у Веры: место упоминания, зовут её', got.call === 'me' && JSON.stringify(got.mentions) === JSON.stringify([{ start: 0, end: 5, who: address(c), me: true }]), JSON.stringify(got.mentions))
    const byBob = await seen(b, '@вера, посмотри')
    report.check('у Боба то же сообщение никого не зовёт, но кого звали — видно', byBob.call === null && byBob.mentions.length === 1 && !byBob.mentions[0].me)
    report.check('в списке чатов: одно непрочитанное у обоих, зовут только Веру', (await group(c)).unread === 1 && (await group(c)).called === 1 && (await group(b)).unread === 1 && (await group(b)).called === 0)
    await a.send(id, 'просто так')
    await seen(c, 'просто так')
    const info = await group(c)
    report.check('последнее из зовущих известно, хотя после него написали ещё', info.unread === 2 && info.called === 1 && info.lastCall.text === '@вера, посмотри' && info.last.text === 'просто так' && info.lastCall.author === address(a))
    await readAll(c)
    report.check('прочитали — больше не зовут', (await group(c)).called === 0 && (await group(c)).lastCall === null)

    await a.send(id, '@all, сбор в пять')
    await a.send(id, 'есть кто? @here')
    report.check('@all и @here зовут обоих', (await Promise.all([b, c].flatMap((app) => [calls(app, '@all, сбор в пять'), calls(app, 'есть кто? @here')]))).join() === 'all,here,all,here')
    const late = (text) => a.chats.get(id).send('🔔 ' + text, Date.now() - mentions.HERE_FOR - 1000, null, { body: text, mentions: [{ tag: text, who: text.slice(1) }] })
    await late('@here')
    await late('@all')
    report.check('дошло позже: @all зовёт, @here уже нет', (await calls(b, '@here')) === null && (await calls(b, '@all')) === 'all')
    await a.chats.get(id).send('🔔 тихо', Date.now(), null, { body: 'тихо', mentions: [{ tag: '@Боб', who: b.identity }] })
    report.check('позвать тайком нельзя: упоминание должно быть видно', (await calls(b, 'тихо')) === null)
    await a.send(id, 'чужие слова: @all, @Боб', { calls: false })
    report.check('текст, которому звать запретили, никого не зовёт', (await calls(b, 'чужие слова: @all, @Боб')) === null)

    report.step('5. Ответ, картинка, файл, ссылка и правка')
    const target = (await entries(b)).find((m) => m.text === 'просто так').pos
    await b.send((await group(b)).id, '@Вера, видела?', { reply: target })
    await b.sendPicture((await group(b)).id, { bytes: b4a.concat([pictureHead('image/png', 20, 10), crypto.randomBytes(2000)]), mime: 'image/png', width: 20, height: 10, text: 'это @Вера' })
    const bytes = crypto.randomBytes(500)
    await b.sendFile((await group(b)).id, { chunks: [bytes], name: 'план.txt', size: bytes.byteLength, text: '@Вера, план' })
    const url = 'https://example.com/'
    await b.send((await group(b)).id, url + ' @Вера', { preview: { url, title: 'Пример', text: '', image: null } })
    const [reply, picture, file, link] = [await seen(c, '@Вера, видела?'), await seen(c, 'это @Вера'), await seen(c, '@Вера, план'), await seen(c, url + ' @Вера')]
    report.check('ответ зовёт', reply.call === 'me' && reply.reply !== null)
    report.check('подпись к картинке зовёт', picture.call === 'me' && picture.image !== null)
    report.check('подпись к файлу зовёт', file.call === 'me' && file.file !== null)
    report.check('ссылка с превью зовёт', link.call === 'me' && link.preview !== null)

    const mine = await seen(a, 'просто так')
    await a.edit(id, mine.pos, 'просто так, @Боб')
    report.check('правка может позвать', (await calls(b, 'просто так, @Боб')) === 'me')
    await a.edit(id, mine.pos, 'просто так')
    report.check('и перестать звать', (await calls(b, 'просто так')) === null)

    report.step('6. Где звать некого')
    await a.send(withC, '@all @Вера')
    let two
    await until(async () => (two = (await c.readFeed((await chats(c)).find((chat) => chat.peer === address(a)).id)).entries.find((m) => m.text === '@all @Вера')) !== undefined)
    report.check('в чате на двоих упоминаний нет', two.call === null && two.mentions.length === 0)
    await a.saved.keep(id, (await seen(a, '@вера, посмотри')).pos)
    const saved = (await chats(a)).find((chat) => chat.group !== null && chat.group.saved)
    await a.send(saved.id, '@all')
    const kept = (await a.readFeed(saved.id)).entries
    report.check('и в «Сохранённых» тоже', kept.length === 2 && kept.every((m) => m.mentions.length === 0 && m.call === null))

    report.step('7. Одинаковые имена')
    await b.setName('Вера')
    await until(async () => (await group(a)).group.people.filter((p) => /^@Вера .{4}$/.test(p.tag)).length === 2)
    const tags = (await group(a)).group.people.filter((p) => !p.me).map((p) => p.tag)
    report.check('к имени добавился конец адреса', tags.length === 2 && tags[0] !== tags[1], tags.join())
    const second = (await group(a)).group.people.find((p) => p.address === address(c)).tag
    await a.send(id, second + ', ты?')
    report.check('зовут того, чей адрес', (await calls(c, second + ', ты?')) === 'me' && (await calls(b, second + ', ты?')) === null)
    report.check('прежнее упоминание зовёт того же человека', (await calls(c, '@Вера, видела?')) === 'me' && (await calls(b, '@вера, посмотри')) === null)

    report.step('8. О чём уведомлять')
    const inC = (await group(c)).id
    const peerC = (await chats(c)).find((chat) => chat.peer === address(a)).id
    report.check('сначала — обо всём', (await chats(c)).every((chat) => chat.notify === 'all'))
    await c.notifyChat(inC, 'mentions')
    await c.notifyChat(peerC, 'none')
    report.check('выбор виден в списке', (await group(c)).notify === 'mentions' && (await chats(c)).find((chat) => chat.id === peerC).notify === 'none')
    report.check('«только упоминания» — лишь у группы', /только в группе/.test(await refusal(() => c.notifyChat(peerC, 'mentions'))))
    report.check('чужого выбора и чужого чата нет', /Такого выбора нет/.test(await refusal(() => c.notifyChat(inC, 'громко'))) && /Такого чата нет/.test(await refusal(() => c.notifyChat('00'.repeat(8), 'none'))))
    const c2 = await w.pair('c2', c)
    const levels = async (app) => (await chats(app)).map((chat) => (chat.group === null ? 'двое' : chat.group.title) + ':' + chat.notify).sort().join()
    await until(async () => (await levels(c2)) === 'Работа:mentions,двое:none')
    report.check('выбор пришёл на второе своё устройство', (await levels(c2)) === 'Работа:mentions,двое:none', await levels(c2))
    await c2.notifyChat((await group(c2)).id, 'all')
    await until(async () => (await group(c)).notify === 'all')
    report.check('и обратно', (await group(c)).notify === 'all')
    report.check('у других людей ничего не изменилось', (await levels(b)).split(',').every((one) => one.endsWith(':all')) && (await levels(a)).split(',').every((one) => one.endsWith(':all')))
    await w.stop('c')
    const back = await w.start('c')
    report.check('после перезапуска — с диска', (await chats(back)).find((chat) => chat.id === peerC).notify === 'none')
    report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  } finally {
    await w.end()
  }
}
