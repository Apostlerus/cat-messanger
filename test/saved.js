// Проверка «Сохранённые» (core/saved.js, core/cards.js, core/reminders.js).
//
// Первая часть — без сети: правила карточек, повтор напоминаний, сведение списков. Дальше — ядра приложения
// в одном процессе через Hyperswarm: Алиса с двумя устройствами и Борис. Часы ядра подставные: напоминания
// срабатывают без ожидания.
//
// Что проверяется: карточки и пароли видны только своим устройствам, пароль не попадает ни в ленту для окна, ни в
// поиск, ни в текст для старых сборок; отметки с двух устройств сводятся; напоминание срабатывает на всех своих
// устройствах и исчезает на всех; «В сохранённые» кладёт копию текста, картинки, файла и голосового; сборка до 0.21.0
// видит обычные сообщения, а после обновления карточки встают на место.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const cards = require('../core/cards')
const notes = require('../core/notes')
const { hex } = require('../core/base')
const { messages, MAX_TEXT } = require('../core/chat')
const h = require('./helpers')

const WAIT = 40000
const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const KB = 1024

const until = (fn, timeout = WAIT) => h.until(fn, timeout)
const refusal = async (fn) => {
  try {
    await fn()
    return ''
  } catch (err) {
    return err.message
  }
}
const throws = (fn) => {
  try {
    fn()
    return ''
  } catch (err) {
    return err.message
  }
}
const address = (app) => app.profile().address
const savedOf = async (app) => (await app.listChats()).filter((c) => c.group !== null && c.group.saved)
const feed = async (app, id) => (await app.readFeed(id)).entries
const cardsOf = async (app, id, kind) => (await feed(app, id)).filter((m) => m.card !== null && m.card.kind === kind)
const listOf = (entry) => entry.card.items.map((item) => (item.done ? '+' : '-') + item.text).join(' ')

module.exports = async function savedCheck(report) {
  rules(report)
  schedule(report)
  await network(report)
  await twins(report)
}

// ------------------------------------------------------------------ правила

function rules(report) {
  report.step('1. Правила карточек')
  let n = 0
  const newId = () => String(++n).padStart(16, '0')
  const make = (card, old = null, now = 1) => cards.make(card, old, now, newId)
  const list = make({ kind: 'todo', title: '  Покупки ', items: [{ text: ' молоко ' }, { text: '' }, { text: 'хлеб', done: true }] }, null, 100)
  report.check('список дел: пробелы убраны, пустое дело пропущено', list.title === 'Покупки' && list.items.length === 2 && list.items[0].text === 'молоко' && list.items[1].done === true)
  report.check('текст для старых сборок понятен', cards.textFor(list) === '☑️ Покупки\n☐ молоко\n☑ хлеб', cards.textFor(list).replace(/\n/g, ' / '))
  const { text, fields } = notes.carding(list)
  const said = notes.read({ type: 'msg', ts: 1, text, ...fields })
  report.check('карточка читается из записи журнала такой же', said !== null && said.kind === 'card' && JSON.stringify(said.card) === JSON.stringify(list))
  report.check('список без дел не принимается', throws(() => make({ kind: 'todo', title: 'Пусто', items: [{ text: ' ' }] })) === 'В списке нет ни одного дела')
  report.check('больше 100 дел не принимается', /не больше 100/.test(throws(() => make({ kind: 'todo', title: '', items: Array(101).fill({ text: 'а' }) }))))

  const bad = [
    { kind: 'todo', title: 'x', ts: 1, items: [{ id: 'нет', text: 'a', done: false, ts: 1 }] },
    { kind: 'todo', title: 'x', ts: 1, items: [list.items[0], list.items[0]] },
    { kind: 'todo', title: 5, ts: 1, items: [] },
    { kind: 'remind', text: 'x', at: 1, plan: 1, first: 1, repeat: 'hour', done: null },
    { kind: 'remind', text: 'x', at: -1, plan: 1, first: 1, repeat: 'none', done: null },
    { kind: 'secret', title: '', login: '', password: 'x', site: '', note: '' },
    { kind: 'картина' },
    null
  ]
  report.check('неверно составленные карточки не принимаются', bad.every((card) => cards.cardRef(card) === null))
  report.check('запись с такой карточкой — обычное сообщение', notes.read({ type: 'msg', ts: 1, text: '☑️ x', card: bad[0] }) === null)

  const secret = make({ kind: 'secret', title: 'Почта', login: 'anna', password: ' с пробелом ', site: 'mail.example', note: 'коды: 1234' })
  const spoken = notes.carding(secret).text + cards.textOf(secret) + notes.recard({ id: 'x' }, secret).text + notes.recard({ id: 'x' }, secret).fields.body
  report.check('пароль хранится как есть, с пробелами', secret.password === ' с пробелом ')
  report.check('ни пароля, ни заметки к нему в тексте записи нет', !spoken.includes('с пробелом') && !spoken.includes('1234') && spoken.includes('Почта'), notes.carding(secret).text.replace(/\n/g, ' / '))
  report.check(
    'пароль без названия и пустой пароль не принимаются',
    /Назовите/.test(throws(() => make({ kind: 'secret', title: '', password: 'x' }))) && /пустой/.test(throws(() => make({ kind: 'secret', title: 'x', password: '' })))
  )

  // Отметили порознь: на одном устройстве молоко, на другом добавили сыр и убрали хлеб
  const [milk, bread] = list.items
  const ticked = cards.tick(list, milk.id, true, 200)
  const changed = make({ kind: 'todo', title: 'Покупки', items: [{ ...milk }, { text: 'сыр' }] }, list, 210)
  const view = (card) => card.title + ': ' + cards.shown(card).map((item) => (item.done ? '+' : '-') + item.text).join(' ')
  const one = cards.merge(list, [{ ts: 200, pos: 1, card: ticked }, { ts: 210, pos: 2, card: changed }])
  const two = cards.merge(list, [{ ts: 210, pos: 1, card: changed }, { ts: 200, pos: 2, card: ticked }])
  report.check('правки с двух устройств сводятся по делам', view(one) === 'Покупки: +молоко -сыр', view(one))
  report.check('порядок, в котором правки пришли, не важен', JSON.stringify(one) === JSON.stringify(two))
  report.check('убранное дело не возвращается от прежней правки', one.items.some((item) => item.id === bread.id && item.gone === true))
  const renamed = make({ kind: 'todo', title: 'Покупки', items: [{ id: milk.id, text: 'молоко 3,2%' }], seen: [milk.id, bread.id] }, one, 400)
  report.check('пока список правили, с другого устройства пришло дело и отметка: они остались', view(renamed) === 'Покупки: +молоко 3,2% -сыр', view(renamed))
  const all = cards.shown(one).map((item) => item.id)
  const without = make({ kind: 'todo', title: 'Покупки', items: [{ id: milk.id, text: 'молоко' }], seen: all }, one, 400)
  report.check('а то, что человек видел и убрал, — убрано', view(without) === 'Покупки: +молоко', view(without))
  report.check('повторная отметка ничего не меняет', cards.tick(ticked, milk.id, true, 300) === null)
  report.check('отметить удалённое дело нельзя', /уже нет/.test(throws(() => cards.tick(changed, bread.id, true, 300))))

  const huge = make({ kind: 'todo', title: 'Большой', items: Array.from({ length: 100 }, (x, i) => ({ text: 'дело ' + i + ' ' + 'я'.repeat(400) })) })
  report.check(
    'текст длинного списка для старых сборок обрезан до предела сообщения',
    notes.carding(huge).text.length === MAX_TEXT && notes.recard({ id: 'x' }, huge).fields.body.length === MAX_TEXT
  )
}

// ------------------------------------------------------------------ когда напомнить

function schedule(report) {
  report.step('2. Повтор, «Готово» и «Отложить»')
  const at = (...parts) => new Date(...parts).getTime()
  const when = (ts) => cards.textFor({ kind: 'remind', text: '', at: ts, repeat: 'none', done: null }).split('\n')[0].slice(cards.MARKS.remind.length)
  const make = (first, repeat, now = first - 1) => cards.make({ kind: 'remind', text: 'Позвонить', at: first, repeat }, null, now)
  const next = (card, now) => cards.finish(card, now)

  const once = make(at(2026, 11, 18, 15, 0), 'none')
  report.check('текст для старых сборок: когда и о чём', cards.textFor(once) === '⏰ 18.12.2026, 15:00\nПозвонить', cards.textFor(once).replace('\n', ' / '))
  report.check('разовое после «Готово» выполнено', next(once, once.at + 5).done === once.at + 5)
  report.check('прошедшее время не принимается', /уже прошло/.test(throws(() => make(1000, 'none', 2000))))

  const daily = make(at(2026, 11, 18, 9, 0), 'day')
  report.check('каждый день: завтра в то же время', next(daily, daily.at + HOUR).at === at(2026, 11, 19, 9, 0) && next(daily, daily.at + HOUR).done === null)
  report.check('пропущенные дни не копятся: следующий раз впереди', next(daily, daily.at + 5 * DAY + HOUR).at === at(2026, 11, 24, 9, 0), when(next(daily, daily.at + 5 * DAY + HOUR).at))
  report.check('каждую неделю', next(make(at(2026, 11, 18, 9, 0), 'week'), at(2026, 11, 18, 10, 0)).at === at(2026, 11, 25, 9, 0))
  const monthly = make(at(2026, 11, 31, 9, 0), 'month')
  const run = []
  for (let card = monthly, i = 0; i < 3; i++) {
    card = next(card, card.at + 1)
    run.push(when(card.at))
  }
  report.check('каждый месяц 31-го: 31 января, 28 февраля, 31 марта', run.join(' ') === '31.01.2027, 09:00 28.02.2027, 09:00 31.03.2027, 09:00', run.join(' '))
  const leap = make(at(2028, 1, 29, 9, 0), 'year')
  report.check('каждый год 29 февраля: в обычный год 28-го', when(next(leap, leap.at + 1).at) === '28.02.2029, 09:00' && when(cards.following(leap, at(2032, 0, 1))) === '29.02.2032, 09:00')
  const far = at(2046, 5, 1, 12, 0)
  report.check('через много лет следующий раз тоже верен', when(cards.following(daily, far)) === '02.06.2046, 09:00' && when(cards.following(monthly, far)) === '30.06.2046, 09:00')

  const later = cards.snooze(daily, '10m', daily.at + MINUTE)
  report.check('отложить на 10 минут: время новое, расписание прежнее', later.at === daily.at + 11 * MINUTE && later.plan === daily.plan)
  report.check('«Готово» после отложенного — следующий раз по расписанию', next(later, later.at + 1).at === at(2026, 11, 19, 9, 0))
  report.check('отложить на час и до завтра, на 9 утра', cards.snooze(once, '1h', once.at).at === once.at + HOUR && cards.snooze(once, 'tomorrow', once.at).at === at(2026, 11, 19, 9, 0))
  report.check('«Готово» раньше срока переносит на следующий раз', next(daily, daily.at - 2 * HOUR).at === at(2026, 11, 19, 9, 0))
  const same = cards.make({ kind: 'remind', text: 'Написать', at: later.at, repeat: 'day' }, later, later.at + DAY)
  report.check('правка одного текста не трогает время, даже прошедшее', same.text === 'Написать' && same.at === later.at && same.plan === daily.plan)
}

// ------------------------------------------------------------------ ядра приложения

async function network(report) {
  const clock = { shift: 0 }
  const now = () => Date.now() + clock.shift
  const w = await h.world('saved', { now })
  try {
    report.step('3. Чат «Сохранённые»')
    let a = await w.start('a')
    const b = await w.start('b')
    const { id: withB, invite } = await a.createChat(address(b))
    await b.acceptInvite(invite)
    await until(async () => (await b.listChats()).some((c) => c.peer === address(a) && c.state === 'ready' && c.peerJoined) && (await a.listChats()).some((c) => c.id === withB && c.peerJoined))
    const bob = (await b.listChats())[0].id

    report.check('пока чат не открывали, его нет', (await savedOf(a)).length === 0)
    const [{ id }, again] = await Promise.all([a.saved.open(), a.saved.open()])
    report.check('открыли дважды — чат один', again.id === id && (await savedOf(a)).length === 1)
    const [info] = await savedOf(a)
    report.check('чат пуст, непрочитанного нет', info.id === id && info.last === null && info.unread === 0 && info.state === 'ready', JSON.stringify([info.last, info.unread, info.state]))
    report.check('события группы в ленте не показаны', (await feed(a, id)).length === 0)
    await a.send(withB, 'Привет')
    report.check('«Сохранённые» выше чата с новым сообщением', (await a.listChats())[0].id === id)
    const refusals = [await refusal(() => a.groups.invite(id, [address(b)])), await refusal(() => a.groups.rename(id, 'Х')), await refusal(() => a.groups.leave(id))]
    report.check('звать, переименовать и выйти нельзя', refusals.every((text) => /только вы/.test(text)), refusals[0])

    await a.send(id, 'Заметка себе')
    await a.saved.add({ kind: 'todo', title: 'Покупки', items: [{ text: 'молоко' }, { text: 'хлеб' }] })
    let [list] = await cardsOf(a, id, 'todo')
    report.check('заметка и список дел в ленте', (await feed(a, id)).length === 2 && list.card.title === 'Покупки' && listOf(list) === '-молоко -хлеб', JSON.stringify(list && list.card))
    const item = list.card.items[0].id
    await a.saved.tick(id, list.pos, item, true)
    ;[list] = await cardsOf(a, id, 'todo')
    report.check('дело отмечено, места в ленте это не занимает', listOf(list) === '+молоко -хлеб' && (await feed(a, id)).length === 2 && list.edited === null)
    report.check('править карточку как текст нельзя', /собственном окошке/.test(await refusal(() => a.edit(id, list.pos, 'другое'))))
    report.check('в обычном чате карточек не правят', /только в «Сохранённых»/.test(await refusal(() => a.saved.tick(withB, 0, item, true))))

    // ---------------------------------------------------------------
    report.step('4. Пароль')
    await a.saved.add({ kind: 'secret', title: 'Почта', login: 'anna', password: 'Тайна-2026', site: 'mail.example', note: 'резервный код 7788' })
    const [secret] = await cardsOf(a, id, 'secret')
    const all = JSON.stringify([await a.readFeed(id), await a.listChats()])
    report.check('в ленте и в списке чатов пароля нет', !all.includes('Тайна') && !all.includes('7788') && secret.card.title === 'Почта' && secret.card.noted === true, JSON.stringify(secret.card))
    report.check('в списке чатов — название пароля', (await savedOf(a))[0].last.text.startsWith('🔑 Почта'))
    const found = async (query) => (await a.searchMessages(query)).total
    report.check('поиск находит запись по названию и логину, но не по паролю и не по заметке', (await found('почта')) === 1 && (await found('anna')) === 1 && (await found('Тайна')) === 0 && (await found('7788')) === 0)
    report.check('поиск находит дела списка', (await found('молоко')) === 1)
    const shown = await a.saved.reveal(id, secret.pos)
    report.check('пароль и заметка отдаются отдельно', shown.password === 'Тайна-2026' && shown.note === 'резервный код 7788')
    await a.saved.edit(id, secret.pos, { kind: 'secret', title: 'Почта', login: 'anna', password: 'Другая', site: '', note: '' })
    report.check('пароль сменили', (await a.saved.reveal(id, secret.pos)).password === 'Другая' && (await cardsOf(a, id, 'secret'))[0].card.noted === false)

    const texts = (await messages(a.chats.get(id).base)).filter((m) => m.event === undefined).map((m) => m.text)
    report.check(
      'вид базы: обычные сообщения с понятным текстом, без пароля',
      texts.includes('☑️ Покупки\n☐ молоко\n☐ хлеб') && texts.some((t) => t.startsWith('✏️ Исправлено: ☑️ Покупки\n☑ молоко')) && !texts.join().includes('Тайна') && !texts.join().includes('Другая'),
      texts.map((t) => t.replace(/\n/g, ' / ')).join(' | ')
    )

    // ---------------------------------------------------------------
    report.step('5. Второе своё устройство')
    const a2 = await w.pair('a2', a)
    await until(async () => (await savedOf(a2)).length === 1 && (await cardsOf(a2, (await savedOf(a2))[0].id, 'secret')).length === 1)
    const id2 = (await savedOf(a2))[0].id
    report.check('чат пришёл с отметкой «Сохранённые», второй не заведён', (await a2.saved.open()).id === id2 && (await savedOf(a2)).length === 1)
    await until(async () => listOf((await cardsOf(a2, id2, 'todo'))[0]) === '+молоко -хлеб')
    report.check('список пришёл с отметкой', listOf((await cardsOf(a2, id2, 'todo'))[0]) === '+молоко -хлеб')
    const its = (await cardsOf(a2, id2, 'secret'))[0]
    await until(async () => (await a2.saved.reveal(id2, its.pos)).password === 'Другая')
    report.check('пароль на втором устройстве — нынешний', (await a2.saved.reveal(id2, its.pos)).password === 'Другая')
    report.check('у собеседника «Сохранённых» Алисы нет', (await savedOf(b)).length === 0)

    // Устройство принято в чат и может писать
    await until(async () => (await savedOf(a2))[0].state === 'ready')
    await w.stop('a2')
    await a.saved.edit(id, list.pos, { kind: 'todo', title: 'Покупки на неделю', items: [...list.card.items, { text: 'сыр' }] })
    await w.stop('a')
    const twin = await w.start('a2')
    const far = (await cardsOf(twin, id2, 'todo'))[0]
    await twin.saved.tick(id2, far.pos, far.card.items[1].id, true)
    a = await w.start('a')
    const expected = 'Покупки на неделю +молоко +хлеб -сыр'
    const look = async (app, where) => {
      const [entry] = await cardsOf(app, where, 'todo')
      return entry.card.title + ' ' + listOf(entry)
    }
    await until(async () => (await look(a, id)) === expected && (await look(twin, id2)) === expected)
    report.check('отмеченное и добавленное порознь сошлось на обоих', (await look(a, id)) === expected && (await look(twin, id2)) === expected, await look(a, id))

    // ---------------------------------------------------------------
    report.step('6. Напоминания')
    const events = { a: 0, a2: 0 }
    const alarms = []
    a.on('reminders', () => events.a++)
    a.on('alarm', ({ at }) => alarms.push(at))
    twin.on('reminders', () => events.a2++)
    const due = (app) => app.reminders.state().due.map((one) => one.text + (one.missed ? ' (пропущено)' : '')).join()
    const wake = () => Promise.all([a.reminders.soon(), twin.reminders.soon()])
    await a.saved.add({ kind: 'remind', text: 'Позвонить маме', at: now() + HOUR, repeat: 'none' })
    await a.saved.add({ kind: 'remind', text: 'Полить цветы', at: now() + 2 * HOUR, repeat: 'day' })
    // Второе напоминание каждое устройство перечитывает само, и второе устройство может оказаться быстрее первого
    await until(() => a.reminders.state().next !== null && a.reminders.items.length === 2 && twin.reminders.items.length === 2)
    report.check('ядро назвало время ближайшего', alarms.at(-1) === a.reminders.state().next, alarms.length)
    report.check('пока время не пришло, ничего не сработало', due(a) === '' && due(twin) === '' && a.reminders.items.length === 2 && events.a === 0)
    clock.shift += HOUR + MINUTE
    await wake()
    report.check('сработало на обоих устройствах', events.a === 1 && events.a2 === 1 && due(a) === 'Позвонить маме' && due(twin) === 'Позвонить маме', due(a) + ' / ' + due(twin))
    const ring = twin.reminders.state().due[0]
    await twin.saved.done(ring.id, ring.pos)
    await until(() => due(a) === '' && due(twin) === '')
    report.check('«Готово» на втором убрало и на первом', due(a) === '' && (await cardsOf(a, id, 'remind'))[0].card.done !== null)

    clock.shift += HOUR
    report.check('таймер проспал, но спросили — и сработало', a.reminders.state().due.length === 0 && a.reminders.check().due.length === 1)
    await wake()
    report.check('пришло время второго', due(a) === 'Полить цветы' && due(twin) === 'Полить цветы', due(a))
    const water = a.reminders.state().due[0]
    await a.saved.snooze(water.id, water.pos, '10m')
    await until(() => due(a) === '' && due(twin) === '')
    report.check('отложили на первом — убралось на обоих', due(twin) === '' && a.reminders.state().next > now() + 9 * MINUTE && a.reminders.state().next <= now() + 10 * MINUTE)
    await w.stop('a')
    clock.shift += HOUR
    a = await w.start('a')
    report.check('Kot был выключен — при запуске показано пропущенным', due(a) === 'Полить цветы (пропущено)', due(a))
    await twin.reminders.soon()
    const missed = a.reminders.state().due[0]
    const { plan } = (await cardsOf(a, id, 'remind'))[1].card
    await a.saved.done(missed.id, missed.pos)
    const repeated = (await cardsOf(a, id, 'remind'))[1].card
    await until(() => due(a) === '' && due(twin) === '')
    report.check('повторяющееся после «Готово» ждёт завтрашнего дня', repeated.done === null && Math.abs(repeated.at - plan - DAY) <= HOUR, (repeated.at - plan) / HOUR + ' ч')
    await a.remove(id, missed.pos, 'all')
    await until(() => a.reminders.items.length === 0 && twin.reminders.items.length === 0)
    report.check('удалённое напоминание больше не ждут ни на одном устройстве', a.reminders.state().next === null && twin.reminders.state().next === null)

    // ---------------------------------------------------------------
    report.step('7. «В сохранённые»')
    await a.renameContact(address(b), 'Борис')
    const png = b4a.concat([h.pictureHead('image/png', 20, 10), crypto.randomBytes(30 * KB)])
    const webm = b4a.concat([b4a.from([0x1a, 0x45, 0xdf, 0xa3]), crypto.randomBytes(5 * KB)])
    const data = crypto.randomBytes(200 * KB)
    await b.send(bob, 'Код от домофона 45к')
    await b.sendPicture(bob, { bytes: png, mime: 'image/png', width: 20, height: 10, text: 'вид' })
    await b.sendFile(bob, { chunks: [data], name: 'план.pdf', mime: 'application/pdf', size: data.byteLength, text: 'смотри' })
    await b.sendVoice(bob, { bytes: webm, mime: 'audio/webm', duration: 4200, wave: [1, 2, 3] })
    const here = () => feed(a, withB)
    await until(async () => {
      const got = await here()
      return got.length === 5 && [got[2].image, got[3].file, got[4].voice].every((one) => one !== null && one.state === 'ready')
    })
    const source = await here()
    const before = (await feed(a, id)).length
    for (const entry of source) await a.saved.keep(withB, entry.pos)
    const kept = (await feed(a, id)).slice(before)
    report.check('сохранены все пять, в том же порядке', kept.length === 5 && kept[0].text === 'Привет' && kept[1].text === 'Код от домофона 45к', kept.map((m) => m.text).join(' | '))
    report.check('подпись «откуда»: чужое и своё', kept[1].from.who === 'Борис' && kept[1].from.mine === false && kept[0].from.mine === true && kept[0].from.chat === 'Борис' && kept[1].from.ts === source[1].ts, JSON.stringify(kept[0].from))
    const picture = await a.readPicture(id, kept[2].pos)
    report.check('картинка та же, подпись к ней на месте', picture !== null && b4a.equals(picture.bytes, png) && kept[2].text === 'вид' && kept[2].from.who === 'Борис')
    const copy = []
    const { blocks, name } = await a.fileBlocks(id, kept[3].pos)
    for await (const block of blocks) copy.push(block)
    report.check('файл тот же', name === 'план.pdf' && b4a.equals(b4a.concat(copy), data) && kept[3].text === 'смотри' && kept[3].from.who === 'Борис')
    const voice = await a.readVoice(id, kept[4].pos)
    report.check('голосовое то же', voice !== null && b4a.equals(voice.bytes, webm) && kept[4].voice.duration === 4200)
    report.check('сохранить то, что уже в «Сохранённых», нельзя', /уже в/.test(await refusal(() => a.saved.keep(id, kept[0].pos))))
    await until(async () => (await feed(twin, id2)).filter((m) => m.from !== null).length === 5)
    const there = (await feed(twin, id2)).filter((m) => m.from !== null)
    report.check('сохранённое пришло и на второе устройство', there[1].from.who === 'Борис' && there[3].file !== null && there[3].file.name === 'план.pdf')
    const fake = notes.carding({ kind: 'todo', title: 'Подделка', ts: 1, items: [] })
    await b.chats.get(bob).send(fake.text, Date.now(), null, fake.fields)
    await until(async () => (await here()).some((m) => m.text === '☑️ Подделка'))
    report.check('карточка от собеседника в обычном чате — просто текст', (await here()).find((m) => m.text === '☑️ Подделка').card === null)

    const dacha = await a.groups.create('Дача', [])
    await a.send(dacha.id, 'Купить семена')
    await a.saved.keep(dacha.id, (await feed(a, dacha.id)).find((m) => m.event === null).pos)
    const last = (await feed(a, id)).pop()
    report.check('из группы: в подписи её название', last.from.group === true && last.from.chat === 'Дача' && last.from.mine === true && last.text === 'Купить семена', JSON.stringify(last.from))

    // ---------------------------------------------------------------
    report.step('8. После обновления со сборки до 0.21.0')
    // Портим ленту второго устройства так, как её записала бы прежняя сборка: карточки и сохранённое — просто текст,
    // в правках карточек нет, отметок c/ и saved нет
    const seen = async (app) => JSON.stringify((await feed(app, id2)).map((m) => [m.text, m.card, m.from]))
    await until(async () => (await feed(twin, id2)).length === (await feed(a, id)).length)
    await a.saved.add({ kind: 'remind', text: 'Счётчики', at: now() + DAY, repeat: 'month' })
    await until(() => twin.reminders.items.length === 1)
    const wanted = await seen(twin)
    await spoil(twin, id2)
    report.check('прежняя сборка видела бы одни тексты', (await twin.chats.get(id2).feed.cards('remind', twin.identity)).length === 0)
    await w.stop('a2')
    const updated = await w.start('a2')
    await until(async () => (await savedOf(updated)).length === 1 && (await seen(updated)) === wanted)
    report.check('отметка вернулась с другого устройства, карточки и правки — из журнала', (await seen(updated)) === wanted)
    await until(() => updated.reminders.items.length === 1)
    report.check('напоминание после этого тоже ждёт своего часа', updated.reminders.items.length === 1 && updated.reminders.items[0].text === 'Счётчики')
    report.check('предупреждений ядра нет', w.warnings.length === 0, w.warnings.join('; '))
  } finally {
    await w.end()
  }
}

// Делает ленту чата id такой, какой её оставила бы сборка до 0.21.0
async function spoil(app, id) {
  const { base, gid } = app.chats.get(id)
  const prefix = 'feed/' + id + '/'
  const texts = new Map((await messages(base)).map((m) => [m.id, m.text]))
  const batch = app.db.batch()
  for (const { key, value } of await app.db.range({ gte: prefix + 'e/', lt: prefix + 'e0' })) {
    const { card, from, ...rest } = value
    if (card === undefined && from === undefined) continue
    batch.put(key, value.file === undefined && value.voice === undefined ? { ...rest, text: texts.get(value.id) } : rest)
  }
  for (const { key, value } of await app.db.range({ gte: prefix + 'x/', lt: prefix + 'x0' })) {
    const { card, ...rest } = value
    if (card !== undefined) batch.put(key, rest)
  }
  for (const { key } of await app.db.range({ gte: prefix + 'c/', lt: prefix + 'c0' })) batch.del(key)
  const { saved, ...record } = await app.db.get('group/' + gid)
  batch.put('group/' + gid, record)
  await batch.flush()
}

// ------------------------------------------------------------------ два чата, заведённые порознь

async function twins(report) {
  report.step('9. Устройства завели по своему чату, пока были порознь')
  const w = await h.world('saved-twins')
  try {
    let a = await w.start('a')
    let a2 = await w.pair('a2', a)
    await w.stop('a')
    const empty = await a2.saved.open()
    await w.stop('a2')
    a = await w.start('a')
    const other = await a.saved.open()
    await a.send(other.id, 'Написано на первом')
    a2 = await w.start('a2')
    await until(() => a.saved.all().length === 2 && a2.saved.all().length === 2)
    report.check('верен созданный раньше, на обоих один и тот же', a.saved.all()[0].gid === a2.saved.all()[0].gid && a2.saved.all()[0].id === empty.id)
    report.check('второй с записью не пропал: стоит рядом', (await savedOf(a)).length === 2 && (await savedOf(a))[0].last === null)
    await a.remove(other.id, (await feed(a, other.id))[0].pos, 'all')
    await until(async () => (await savedOf(a)).length === 1 && (await savedOf(a2)).length === 1)
    report.check('опустевший второй чат в списке не показан', (await savedOf(a))[0].group.key === a2.saved.all()[0].gid)
    report.check('предупреждений ядра нет', w.warnings.length === 0, w.warnings.join('; '))
  } finally {
    await w.end()
  }
}
