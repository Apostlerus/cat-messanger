// Проверка «Кто прочитал» (с 0.22.0, core/reads.js).
//
// Первый шаг — правила без сети. Остальное — ядра приложения через Hyperswarm: отметки в чате на двоих и в группе,
// на нескольких устройствах, после выключения и смены ключа; выключатель; чужим отметкам лишнего не верим.
const rules = require('../core/reads')
const h = require('./helpers')

const WAIT = 40000
const until = (fn) => h.until(fn, WAIT)

const chatWith = async (app, other) => (await app.listChats()).find((c) => c.peer === other.profile().address) || null
const groupOf = async (app) => (await app.listChats()).find((c) => c.group !== null) || null
const find = async (app, id, text) => (await app.readFeed(id)).entries.find((m) => m.text === text)
const readOf = async (app, id, text) => ((await find(app, id, text)) || {}).read
const arrives = (app, id, text) => until(async () => (await find(app, id, text)) !== undefined)
// Человек увидел в этом чате всё до сообщения text включительно
const sees = async (app, id, text) => {
  if (!(await arrives(app, id, text))) throw new Error('сообщение «' + text + '» не дошло')
  await app.markRead(id, (await find(app, id, text)).pos)
}
const readersOf = async (app, id, text) => app.readers(id, (await find(app, id, text)).pos)

async function meet(a, b) {
  const { id, invite } = await a.createChat(b.profile().address)
  await b.acceptInvite(invite)
  await until(async () => {
    const [mine, theirs] = [await chatWith(a, b), await chatWith(b, a)]
    return mine !== null && mine.peerJoined && theirs !== null && theirs.state === 'ready' && theirs.peerJoined
  })
  return [id, (await chatWith(b, a)).id]
}

// Чего ждать не приходится: даём сети время и смотрим, что ничего не изменилось
const QUIET = 1500

function judge(report) {
  report.step('1. Правила: шаги и что по ним видно')
  const j = 'ab'.repeat(32)
  const k = 'cd'.repeat(32)
  const steps = rules.join([[3, 5, 100]], [[6, 9, 200]])
  report.check('прочитанное известно со временем', rules.when(steps, 4) === 100 && rules.when(steps, 6) === 200 && rules.when(steps, 9) === 200)
  report.check('раньше увиденного — тоже прочитано, но без времени', rules.when(steps, 1) === null)
  report.check('дальше увиденного — не прочитано', rules.when(steps, 10) === undefined && rules.when([], 0) === undefined)
  report.check('между шагами — прочитано без времени', rules.when(rules.join([[1, 2, 100]], [[5, 6, 200]]), 3) === null)
  report.check('два устройства читателя: верно более раннее время', rules.when(rules.join([[3, 9, 300]], steps), 7) === 200 && rules.when(rules.join([[3, 5, 70]], steps), 4) === 70)
  report.check('история времени не имеет и чужого не портит', rules.when([[0, 5, 0]], 3) === null && rules.when(rules.join([[3, 5, 0]], steps), 4) === 100 && rules.when(rules.join(steps, [[3, 5, 0]]), 4) === 100)
  const many = Array.from({ length: 300 }, (_, i) => [i, i, 1000 + i])
  const kept = rules.join([], many)
  report.check('шагов хранится не больше предела, остаются последние', kept.length === rules.KEPT && rules.when(kept, 299) === 1299 && rules.when(kept, 10) === null)
  report.check('порядок, в котором пришли шаги, ничего не меняет', JSON.stringify(rules.join(rules.join([], many.slice(250)), many.slice(200, 250))) === JSON.stringify(kept))
  const said = rules.telling([[j, kept], [k, [[0, 3, 5]]]])
  report.check('говорим последние шаги и по последнему шагу каждого журнала', said[j].length === rules.SAID && said[j][said[j].length - 1][1] === 299 && said[k].length === 1)
  const junk = { [j]: [[5, 3, 1], [1, 2], 'x', [1, 2, -1], [1, 2, 9999], [0, 1.5, 3]], x: [[1, 2, 3]], [k]: 7 }
  report.check('негодное отбрасывается, а время из будущего — это сейчас', JSON.stringify(rules.clean(junk, 5000)) === JSON.stringify([[j, [[1, 2, 5000]]]]) && rules.clean(null, 1).length === 0 && rules.clean([], 1).length === 0)
}

module.exports = async function readsCheck(report) {
  judge(report)

  const w = await h.world('reads')
  try {
    let a = await w.start('a')
    let b = await w.start('b')
    const c = await w.start('c')
    for (const [app, name] of [[a, 'Алиса'], [b, 'Боб'], [c, 'Вера']]) await app.setName(name)
    const [ab, ba] = await meet(a, b)

    // ---------------------------------------------------------------
    report.step('2. Чат на двоих')
    for (const text of ['раз', 'два', 'три']) await a.send(ab, text)
    await arrives(b, ba, 'три')
    await h.sleep(QUIET)
    report.check('дошло, но не прочитано', (await readOf(a, ab, 'раз')) === null && (await readOf(a, ab, 'три')) === null)
    const before = Date.now()
    let news = 0
    const onfeed = ({ id }) => id === ab && news++
    a.on('feed', onfeed)
    await sees(b, ba, 'два')
    const told = await until(async () => (await readOf(a, ab, 'два')) !== null)
    a.off('feed', onfeed)
    const second = await readOf(a, ab, 'два')
    report.check('Боб увидел два первых — у Алисы они прочитаны, со временем', told && second.count === 1 && second.at >= before && second.at <= Date.now() && (await readOf(a, ab, 'раз')) !== null, JSON.stringify(second))
    report.check('третье — ещё нет', (await readOf(a, ab, 'три')) === null)
    report.check('окну об этом сказали', news > 0)
    report.check('прочитанное считается дошедшим', (await find(a, ab, 'два')).fixed === true)
    const list = await readersOf(a, ab, 'раз')
    report.check('в списке прочитавших — Боб', list.length === 1 && list[0].address === b.profile().address && list[0].at === second.at, JSON.stringify(list))
    report.check('у Боба чужое сообщение отметки не несёт, и список у него пуст', (await readOf(b, ba, 'два')) === null && (await readersOf(b, ba, 'два')).length === 0)
    await sees(b, ba, 'раз')
    await h.sleep(300)
    report.check('прокрутка назад ничего не меняет', (await readOf(a, ab, 'два')).at === second.at)

    // ---------------------------------------------------------------
    report.step('3. Встретились позже')
    await w.stop('a')
    await sees(b, ba, 'три')
    const readAt = Date.now()
    await h.sleep(1200)
    a = await w.start('a')
    const later = await until(async () => (await readOf(a, ab, 'три')) !== null)
    const third = await readOf(a, ab, 'три')
    report.check('прочитано, пока Алисы не было: узнала при встрече, и время — когда прочитал Боб', later && third.at !== null && third.at <= readAt, JSON.stringify(third))
    report.check('прежние отметки после перезапуска на месте', (await readOf(a, ab, 'два')).at === second.at)

    // ---------------------------------------------------------------
    report.step('4. Второе устройство автора и смена ключа')
    const a2 = await w.pair('a2', a)
    await until(async () => ((await chatWith(a2, b)) || {}).state === 'ready')
    const a2b = (await chatWith(a2, b)).id
    await arrives(a2, a2b, 'три')
    report.check('новое устройство Алисы узнаёт о прочитанном само', await until(async () => ((await readOf(a2, a2b, 'три')) || {}).at === third.at), JSON.stringify(await readOf(a2, a2b, 'три')))
    await a2.send(a2b, 'со второго')
    await sees(b, ba, 'со второго')
    report.check('написанное со второго устройства: прочтение видно на обоих', (await until(async () => (await readOf(a2, a2b, 'со второго')) !== null)) && (await until(async () => (await readOf(a, ab, 'со второго')) !== null)))
    const { key } = a.chats.get(ab).now
    await a.rekeyChat(ab)
    await until(() => [[a, ab], [b, ba], [a2, a2b]].every(([app, id]) => app.chats.get(id).now.key !== key && app.chats.get(id).now.base.writable && !app.chats.get(id).moving))
    await a.send(ab, 'под новым ключом')
    await sees(b, ba, 'под новым ключом')
    report.check('после смены ключа отметки ходят по-прежнему', await until(async () => ((await readOf(a, ab, 'под новым ключом')) || {}).count === 1))
    report.check('и прежние целы', (await readOf(a, ab, 'два')).at === second.at)
    await w.stop('a2')

    // ---------------------------------------------------------------
    report.step('5. Выключатель')
    report.check('сначала он включён', b.profile().showReads === true)
    await b.profiles.setMine({ showReads: false })
    await a.send(ab, 'тайком')
    await sees(b, ba, 'тайком')
    await b.send(ba, 'от Боба')
    await sees(a, ab, 'от Боба')
    await h.sleep(QUIET)
    report.check('Боб выключил: Алиса о его чтении не знает', (await readOf(a, ab, 'тайком')) === null)
    report.check('и сам он чужого чтения не видит', (await readOf(b, ba, 'от Боба')) === null && (await readersOf(b, ba, 'от Боба')).length === 0)
    report.check('Алиса ему о своём и не сообщала', b.handover.met().every((link) => link.read === null || !JSON.stringify(link.read).includes(b.chats.get(ba).now.base.local.key.toString('hex'))))
    report.check('сказанное раньше у Алисы остаётся', (await readOf(a, ab, 'два')).at === second.at)
    await b.profiles.setMine({ showReads: true })
    report.check('включил снова: чужое чтение видно, и то, что было при выключенном', await until(async () => ((await readOf(b, ba, 'от Боба')) || {}).count === 1))
    await h.sleep(QUIET)
    report.check('а своё, прочитанное при выключенном, Алисе не отмечает', (await readOf(a, ab, 'тайком')) === null)
    await a.send(ab, 'уже открыто')
    await sees(b, ba, 'уже открыто')
    await until(async () => (await readOf(a, ab, 'уже открыто')) !== null)
    const hidden = await readOf(a, ab, 'тайком')
    report.check('после следующего прочитанного оно тоже прочитано, но без времени', hidden !== null && hidden.at === null && (await readOf(a, ab, 'уже открыто')).at !== null, JSON.stringify(hidden))
    await a.profiles.setMine({ showReads: false })
    report.check('выключила Алиса: отметок не видно и у прежних', (await readOf(a, ab, 'два')) === null && (await readersOf(a, ab, 'два')).length === 0)
    await a.profiles.setMine({ showReads: true })
    report.check('включила — снова видны', (await readOf(a, ab, 'два')).at === second.at)

    // ---------------------------------------------------------------
    report.step('6. Группа')
    await meet(a, c)
    const { id: ga } = await a.groups.create('Дача', [b, c].map((app) => app.profile().address))
    const enter = async (app) => {
      await until(async () => ((await groupOf(app)) || {}).state === 'invited')
      await app.groups.answer((await groupOf(app)).id, true)
      await until(async () => ((await groupOf(app)) || {}).state === 'ready')
      return (await groupOf(app)).id
    }
    const gb = await enter(b)
    const gc = await enter(c)
    await a.send(ga, 'всем привет')
    await sees(b, gb, 'всем привет')
    report.check('прочитал один', await until(async () => ((await readOf(a, ga, 'всем привет')) || {}).count === 1))
    await h.sleep(300)
    await sees(c, gc, 'всем привет')
    report.check('прочитали двое', await until(async () => ((await readOf(a, ga, 'всем привет')) || {}).count === 2))
    const both = await readersOf(a, ga, 'всем привет')
    report.check('в списке оба, последний — сверху', both.map((one) => one.address).join() === [c, b].map((app) => app.profile().address).join() && both[0].at > both[1].at, JSON.stringify(both))
    report.check('в общем счёте — время первого', (await readOf(a, ga, 'всем привет')).at === both[1].at)
    const spoken = [...b.handover.met(), ...c.handover.met()].map((link) => JSON.stringify(link.read || {})).join()
    const ofAlice = a.chats.get(ga).now.base.local.key.toString('hex')
    report.check('остальным участникам о чужом чтении не говорят', !spoken.includes(ofAlice) && b.chats.get(gb).feed.readers.size === 0)

    // Новичок: прежняя переписка для него — история
    const d = await w.start('d')
    await d.setName('Глеб')
    await meet(a, d)
    await a.groups.invite(ga, [d.profile().address])
    const gd = await enter(d)
    await arrives(d, gd, 'всем привет')
    await sees(d, gd, 'всем привет')
    await until(async () => (await readersOf(a, ga, 'всем привет')).length === 3)
    const newcomer = (await readersOf(a, ga, 'всем привет')).find((one) => one.address === d.profile().address)
    report.check('новичок прочёл историю: он в списке, но без времени', newcomer !== undefined && newcomer.at === null, JSON.stringify(newcomer))

    // ---------------------------------------------------------------
    report.step('7. Лишнему не верим')
    const feed = a.chats.get(ga).feed
    const own = (writer) => writer === ofAlice
    const ofBob = b.chats.get(gb).now.base.local.key.toString('hex')
    report.check('о чужом журнале не слушаем', (await feed.readBy(b.identity, { [ofBob]: [[0, 9, 5]] }, own)) === false && !feed.readers.has(ofBob))
    await feed.readBy(b.identity, { [ofAlice]: [[0, 50, Date.now() + 1e9]] }, own)
    const { at } = (await readersOf(a, ga, 'всем привет')).find((one) => one.address === b.profile().address)
    report.check('время из будущего ничего не портит', at === both[1].at)
    for (const link of b.handover.met()) if (link.identity === a.identity) for (const marks of [null, 7, 'x', [], { x: 1 }]) b._offered(link, { type: 'read', marks })
    await a.send(ga, 'после мусора')
    report.check('мусор в канале работать не мешает', await arrives(b, gb, 'после мусора'))

    report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join(' · '))
  } finally {
    await w.end()
  }
}
