// Проверка «Помощники в группе» (с 0.22.0).
//
// Первая часть — правила без сети (core/groupline.js) и модель базы с помощниками (core/groupbase.js). Остальное —
// ядра приложения через Hyperswarm: помощник зовёт и исключает, меняет ключ без ведущего, ведёт группу вместо
// того, кого давно не видно, а решения снятого помощника не в счёт.
const crypto = require('hypercore-crypto')
const model = require('../core/groupbase')
const rules = require('../core/groupline')
const chat = require('../core/chat')
const { messages } = chat
const h = require('./helpers')

const WAIT = 40000
const until = (fn) => h.until(fn, WAIT)
const world = (name, opts) => h.world('grouphelp-' + name, { rekeyWait: 1500, ...opts })

const groupIn = async (app, title) => (await app.listChats()).find((c) => c.group !== null && c.group.title === title) || null
const stateIn = async (app, title) => ((await groupIn(app, title)) || {}).state
const texts = async (app, id) => (await app.readFeed(id)).entries.filter((m) => m.event === null).map((m) => m.text)
const has = async (app, id, text) => (await texts(app, id)).includes(text)
const core = (app, id) => app.chats.get(id)
const keyOf = (app, id) => core(app, id).now.key
const names = async (app, title, fits) => {
  const info = await groupIn(app, title)
  return info === null ? '' : info.group.people.filter(fits).map((one) => one.name).sort().join()
}
const members = (app, title) => names(app, title, (one) => one.member)
const helpers = (app, title) => names(app, title, (one) => one.helper)
const leader = (app, title) => names(app, title, (one) => one.admin)
const events = async (app, id) => {
  const people = (await app.listChats()).find((c) => c.id === id).group.people
  const name = (address) => (people.find((one) => one.address === address) || { name: '?' }).name
  const list = (await app.readFeed(id)).entries.filter((m) => m.event !== null)
  return list.map((m) => [name(m.author), m.event.kind, m.event.who === null ? '' : name(m.event.who)].filter(Boolean).join(' '))
}
const refused = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return err.message
  }
}
async function reads(app, id) {
  const out = []
  for (const { base } of core(app, id).parts.values()) for (const m of await messages(base)) out.push(m.text)
  return out
}
const together = (list) =>
  until(() => list.every(([app, id]) => keyOf(app, id) === keyOf(...list[0]) && core(app, id).now.base.writable && !core(app, id).moving && core(app, id).duty === null))

async function meet(a, b) {
  const { id, invite } = await a.createChat(b.profile().address)
  await b.acceptInvite(invite)
  await until(async () => {
    const mine = (await a.listChats()).find((c) => c.id === id)
    const theirs = (await b.listChats()).find((c) => c.peer === a.profile().address)
    return mine.peerJoined && theirs !== undefined && theirs.state === 'ready' && theirs.peerJoined
  })
  return id
}
async function enter(b, title) {
  if (!(await until(async () => (await stateIn(b, title)) === 'invited'))) throw new Error('приглашение в группу «' + title + '» не дошло')
  const { id } = await groupIn(b, title)
  await b.groups.answer(id, true)
  if (!(await until(async () => (await stateIn(b, title)) === 'ready'))) throw new Error('в группу «' + title + '» не впустили: ' + (await stateIn(b, title)))
  return id
}
// Группа title, которую ведёт Алиса, а остальные в ней — участники. Возвращает { id, at: { имя: id } }
async function found(title, apps) {
  const [[, a], ...rest] = apps
  for (const [name, app] of apps) await app.setName(name)
  for (const [, app] of rest) await meet(a, app)
  const { id } = await a.groups.create(title, rest.map(([, app]) => app.profile().address))
  const at = {}
  for (const [name, app] of rest) at[name] = await enter(app, title)
  await together([[a, id], ...rest.map(([name, app]) => [app, at[name]])])
  return { id, at }
}

// -------------------------------------------------------------------------
function judge(report) {
  report.step('1. Правила: кто вправе завести базу и чьё решение главнее')
  const gid = 'g'
  // Ведёт А, помощники Б и В, участник Г. by — [устройство, личность]
  const base = (key, by, from, f = {}) => ({
    key,
    origin: {
      ...{ identity: by[1], device: by[0], chain: [by[0]], group: gid, after: f.after || from, from: from.map((k) => ({ key: k, count: 0 })) },
      ...{ gone: [], outs: f.counted || [], version: f.version || 2, lead: f.lead || 'А', term: f.version === 1 ? 0 : f.term || 1, helpers: f.helpers || [] }
    },
    admin: f.lead || 'А',
    heir: f.heir || null,
    people: (f.people || ['А', 'Б', 'В', 'Г']).map((key) => ({ key })),
    late: f.late || [],
    outs: f.outs || [],
    gone: [],
    helpers: f.now || f.helpers || [],
    fired: (f.fired || []).map(([identity, id]) => ({ identity, id })),
    devices: [by, ...(f.joined || [])].map(([key, identity]) => ({ key, identity, device: key, revoked: false })),
    adders: new Map(f.adders || [])
  })
  const bob = { identity: 'Б', id: 'б1' }
  const vera = { identity: 'В', id: 'в1' }
  const both = { helpers: [bob, vera] }
  const lost = (list) => rules.lostIn(list, 'А')
  const now = (...list) => rules.current(list, lost(list)).key
  // Один и тот же ответ, в каком бы порядке базы ни пришли
  const same = (...list) => (now(...list) === now(...list.slice().reverse()) ? now(...list) : 'разное')
  const ok = (one, ...rest) => rules.authorized(one, rest, gid)

  const g = base('g', ['a1', 'А'], [], { version: 1 })
  const p = base('p', ['a1', 'А'], ['g'], both)
  report.check('помощник может завести базу, а ведущим в ней остаётся прежний', ok(base('x', ['b1', 'Б'], ['p'], both), g, p))
  report.check('участник — не может, даже назвав ведущим прежнего', !ok(base('x', ['d1', 'Г'], ['p'], { helpers: [bob, { identity: 'Г', id: 'г1' }] }), g, p))
  report.check('и бывший чужой помощник тоже: в той базе его не назначали', !ok(base('x', ['b1', 'Б'], ['g'], both), g))
  report.check('ведущим помощник может стать сам, но не назвать другого', ok(base('x', ['b1', 'Б'], ['p'], { lead: 'Б', term: 2 }), g, p) && !ok(base('x', ['b1', 'Б'], ['p'], { lead: 'Г', term: 2 }), g, p))
  report.check('срок ведущего завысить нельзя', !ok(base('x', ['b1', 'Б'], ['p'], { ...both, term: 2 }), g, p) && !ok(base('x', ['b1', 'Б'], ['p'], { lead: 'Б', term: 3 }), g, p))
  report.check('и назначить нового помощника — тоже', !ok(base('x', ['b1', 'Б'], ['p'], { helpers: [bob, { identity: 'Г', id: 'г1' }] }), g, p))
  report.check('вернуться к базе без помощников нельзя и ведущему', !ok(base('x', ['a1', 'А'], ['p'], { version: 1 }), g, p))

  report.check('группа перешла на базу с помощниками, а другое устройство ведущего о ней не знало: верна она', same(g, base('z', ['a1', 'А'], ['g'], both), base('c', ['a2', 'А'], ['g'], { version: 1 })) === 'z')
  const taken = base('z', ['b1', 'Б'], ['p'], { lead: 'Б', term: 2, helpers: [vera, { identity: 'А', id: 'а1' }] })
  report.check('помощник стал вести группу: его база главнее той, что тогда же завёл прежний ведущий', same(g, p, taken, base('c', ['a1', 'А'], ['p'], both)) === 'z')
  report.check('и следующей, которую тот завёл, ещё не зная', same(g, p, taken, base('c', ['a1', 'А'], ['p'], both), base('d', ['a1', 'А'], ['c'], { ...both, after: ['g', 'p', 'c'] })) === 'z')

  // П снят: запись об этом — в прежней базе p, а он в это время завёл из неё свою
  const fired = base('p', ['a1', 'А'], ['g'], { ...both, now: [vera], fired: [['Б', 'б1']] })
  const late = base('x', ['b1', 'Б'], ['p'], { ...both, people: ['А', 'Б', 'В'], counted: [{ id: 'q:1', identity: 'Г', logs: {} }] })
  report.check('база снятого помощника не в счёт: нынешней остаётся прежняя', same(g, fired, late) === 'p')
  report.check('и стать ведущим он уже не может', same(g, fired, base('x', ['b1', 'Б'], ['p'], { lead: 'Б', term: 2 })) === 'p')
  report.check('не в счёт и то, что продолжает только её', same(g, fired, late, base('y', ['v1', 'В'], ['x'], { ...both, after: ['g', 'p', 'x'] })) === 'p')
  const after = base('n', ['a1', 'А'], ['x'], { helpers: [vera], fired: [['Б', 'б1']], after: ['g', 'p', 'x'] })
  report.check('а если ведущий его базу видел и снял потом, всё сделанное в ней в силе', same(g, p, late, after) === 'n' && rules.valid([g, p, late, after]).length === 4)
  const hB = base('h', ['b1', 'Б'], ['p'], { lead: 'Б', term: 2, helpers: [{ identity: 'А', id: 'а1' }], fired: [['В', 'в1']] })
  const hV = base('v', ['v1', 'В'], ['p'], { lead: 'В', term: 2, helpers: [{ identity: 'А', id: 'а2' }], fired: [['Б', 'б1']] })
  report.check('двое помощников стали ведущими и сняли друг друга: у всех верен один и тот же', same(g, p, hB, hV) !== 'разное' && rules.valid([hV, p, hB, g]).length === 3)

  // Прежний ведущий вернулся и вошёл в базу помощника: значит, о замене знает, и права его кончились (с 0.24.2)
  const joined = [['a1', 'А'], ['v1', 'В']]
  const known = base('z', ['b1', 'Б'], ['p'], { lead: 'Б', term: 2, after: ['g', 'p'], helpers: [vera, { identity: 'А', id: 'а1' }], joined })
  const back = base('c', ['a1', 'А'], ['p'], { helpers: [vera], fired: [['Б', 'б1']] })
  const aware = base('c', ['a1', 'А'], ['p'], { helpers: [vera], fired: [['Б', 'б1']], after: ['g', 'p', 'z'] })
  report.check('ведущий о замене не знал и снял помощника: группа остаётся за ним', same(g, p, taken, back) === 'c')
  report.check('а если уже вошёл в его базу — не вернётся', same(g, p, known, back) === 'z' && same(g, p, known, aware) === 'z')
  report.check('и задним числом помощника не снимет', same(g, fired, known) === 'z' && rules.valid([g, fired, known]).length === 3)
  // Срок растёт с каждой передачей: подставных ведущих можно сменить сколько угодно
  const s1 = base('s1', ['x1', 'Х'], ['p'], { lead: 'Х', term: 2, after: ['g', 'p', 'z'], people: ['А', 'В', 'Х'], heir: 'А' })
  const s2 = base('s2', ['a1', 'А'], ['s1'], { term: 3, after: ['g', 'p', 'z', 's1'], people: ['А', 'В', 'Х'] })
  const pass = base('p', ['a1', 'А'], ['g'], { ...both, heir: 'Х', people: ['А', 'Б', 'В', 'Г', 'Х'] })
  report.check('и не обгонит сроком через подставных', same(g, pass, known, s1, s2) === 'z')
  const heir = base('p', ['a1', 'А'], ['g'], { ...both, heir: 'Б' })
  const led = base('z', ['b1', 'Б'], ['p'], { lead: 'Б', term: 2, after: ['g', 'p'], helpers: [vera], joined })
  report.check('помощник, завёвший базу за прежнего ведущего, группу ему не вернёт', same(g, heir, led, base('c', ['v1', 'В'], ['p'], { helpers: [vera], after: ['g', 'p', 'z'] })) === 'z')
  const spite = base('p', ['a1', 'А'], ['g'], { helpers: [bob, vera], now: [{ identity: 'Г', id: 'г1' }], heir: 'Б', fired: [['В', 'в1']] })
  report.check('и назначать и снимать через прежнюю базу не может', rules.helpersOf(led, [g, spite, led]).map((one) => one.identity).join() === 'В' && rules.dutyOf(led, [g, spite, led], lost([g, spite, led]), 'Б') === null)

  const duty = (one, list, me) => {
    const it = rules.dutyOf(one, list, lost(list), me)
    return it === null ? null : [it.rekey ? 'ключ' : '', ...it.add.map((x) => '+' + x), ...it.appoint.map((x) => '^' + x.identity), ...it.dismiss.map((x) => '-' + x)].filter(Boolean).join(' ')
  }
  const left = base('p', ['a1', 'А'], ['g'], { ...both, people: ['А', 'Б', 'В'], outs: [{ identity: 'Г', id: 'w:3', reason: 'left' }] })
  report.check('участник ушёл: ключ меняет ведущий или помощник, но не участник', duty(left, [g, left], 'А') === 'ключ' && duty(left, [g, left], 'Б') === 'ключ' && duty(left, [g, left], 'Г') === null)
  const n = base('n', ['b1', 'Б'], ['p'], { helpers: [bob] })
  report.check('назначили в прежней базе, пока заводили новую: назначит ведущий, и только он', duty(n, [g, p, n], 'А') === '^В' && duty(n, [g, p, n], 'Б') === null)
  const n2 = base('n', ['v1', 'В'], ['p'], both)
  report.check('сняли — так же', duty(n2, [g, fired, n2], 'А') === '-Б' && duty(n2, [g, fired, n2], 'Б') === null && duty(n2, [g, fired, n2], 'В') === null)
  const own = { ...late, helpers: [vera], fired: [{ identity: 'Б', id: 'б1' }], people: p.people }
  own.origin = { ...late.origin, outs: [] }
  report.check('базу завёл тот, кого в ней же и сняли: голосует в ней он, поэтому её меняют', duty(own, [g, p, own], 'А') === 'ключ' && duty(after, [g, p, own, after], 'А') === null)
  report.check('кого исключил снятый, тот в группе остался', duty(fired, [g, fired, late], 'А') === null)
  const gone = { ...late, outs: [{ identity: 'В', id: 'v:9', reason: 'left' }] }
  report.check('а кто в его базе вышел сам, тот вышел', duty(fired, [g, fired, gone], 'А') === 'ключ')
  // Б исключил Г в базе p, а потом его в той же p сняли: тогда он был помощником, и исключение в силе.
  // Снятый в другой базе мог дописать в p и позже: такое исключение не в счёт
  const kick = (sacked) => base('p', ['a1', 'А'], ['g'], { ...both, now: [vera], fired: sacked, joined: [['b1', 'Б']], outs: [{ identity: 'Г', id: 'b1:5', reason: 'removed' }] })
  const q = base('q', ['a1', 'А'], ['p'], { helpers: [vera], after: ['g', 'p'] })
  report.check('исключение помощника, которого сняли в той же базе, в силе', duty(q, [g, kick([['Б', 'б1']]), q], 'А') === 'ключ')
  report.check('а снятого в другой базе — нет', duty(q, [g, kick([]), q], 'А') === null)
  // Исключённого база может снова числить своим, и с прежней ролью (late в core/groupbase.js)
  report.check('и того, кто вошёл в базу снова, когда его уже исключили, — тоже', duty(q, [g, { ...kick([['Б', 'б1']]), late: ['Б'] }, q], 'А') === null)
  const passed = base('p', ['a1', 'А'], ['g'], { ...both, heir: 'Г' })
  const it = rules.dutyOf(passed, [g, passed], lost([g, passed]), 'Б')
  report.check('группу передали, а нового ведущего нет на связи: базу заведёт помощник, но ведущим в ней будет тот', it.rekey && it.lead === 'Г' && rules.dutyOf(passed, [g, passed], lost([g, passed]), 'А') === null)

  const start = (one, list, lead, extra) => rules.helpedStart(one, list, lead, { inside: new Set(['А', 'Б', 'В', 'Г']), ...extra })
  report.check('группе без помощников о них не пишут ничего', start(g, [g], 'А') === null && start(g, [g], 'А', { upgrade: true }).term === 1)
  const took = start(p, [g, p], 'Б', { former: { identity: 'А', id: 'а1' } })
  report.check('стал ведущим сам: прежний — помощник, срок больше', took.term === 2 && took.helpers.map((x) => x.identity).sort().join() === 'А,В' && took.fired.length === 0)
  const without = start(p, [g, p], 'А', { inside: new Set(['А', 'В', 'Г']) })
  report.check('ушедший помощник в новую базу не попадает, и его назначение больше не действует', without.helpers.map((x) => x.identity).join() === 'В' && without.fired.map((x) => x.id).join() === 'б1')
}

// -------------------------------------------------------------------------
async function base(report) {
  report.step('2. Модель базы с помощниками: права')
  const root = h.tmpRoot('grouphelp-model')
  const encryptionKey = crypto.randomBytes(32)
  const people = {}
  for (const name of ['a', 'b', 'c', 'd', 'e']) people[name] = await h.newPerson()
  const id = (name) => chat.hex(people[name].identityPublicKey)
  const stamp = () => chat.hex(crypto.randomBytes(16))
  const open = []
  const start = async (name) => {
    const it = await model.openGroup(await h.makeStore(root, name), { key: open.length === 0 ? null : open[0].key, encryptionKey, ackInterval: 100 })
    for (const other of open) h.link(other, it)
    open.push(it)
    return it
  }
  // Завёл базу помощник Б, а ведёт группу А; помощники — Б и В
  const helped = { lead: id('a'), term: 1, helpers: [{ identity: id('b'), id: stamp() }, { identity: id('c'), id: stamp() }], fired: [] }
  const next = { group: chat.hex(crypto.randomBytes(32)), title: { name: 'Дача', ts: 1 }, people: ['a', 'c', 'd'].map(id), after: [], from: [], gone: [], outs: [], at: 1 }
  const b = await start('b')
  await b.append(model.ops.next(b, people.b.device, { ...next, helped }))
  const a = await start('a')
  const c = await start('c')
  const d = await start('d')
  await h.settle(open)
  for (const [it, name] of [[a, 'a'], [c, 'c'], [d, 'd']]) await model.join(it, people[name].device)
  await h.settle(open)
  const info = () => model.readGroup(a)
  const roles = async () => (await info()).people.map((one) => ['a', 'b', 'c', 'd', 'e'].find((name) => id(name) === one.key) + ':' + one.role).sort().join()
  report.check('завёл базу помощник, а ведёт группу тот, кто назван', (await roles()) === 'a:admin,b:helper,c:helper,d:member' && (await info()).admin === id('a'), await roles())
  report.check('голосует только устройство, создавшее базу', b.isIndexer && !a.isIndexer && !c.isIndexer)
  const first = await model.readStart(a)
  report.check('это видно и по первой записи', first.identity === id('b') && first.lead === id('a') && first.version === 2 && first.term === 1 && first.helpers.length === 2 && !first.newer)

  await c.append([model.ops.addMember(id('e'), 2), model.ops.title('Наша дача', 2)])
  await h.settle(open)
  report.check('помощник добавляет людей и меняет название', (await roles()).endsWith('d:member,e:member') && (await info()).title.name === 'Наша дача')
  await c.append([model.ops.remove(id('a'), 3), model.ops.remove(id('b'), 3), model.ops.helper(id('d'), stamp(), 3), model.ops.unhelper(id('b'), 3), model.ops.heir(id('c'), 3)])
  await d.append([model.ops.helper(id('d'), stamp(), 3), model.ops.addMember(id('b'), 3), model.ops.title('Огород', 3), model.ops.remove(id('e'), 3)])
  await h.settle(open)
  report.check(
    'ведущего и другого помощника он не исключит, помощников не назначит и не снимет, группу не передаст; участнику нельзя ничего',
    (await roles()) === 'a:admin,b:helper,c:helper,d:member,e:member' && (await info()).heir === null && (await info()).title.name === 'Наша дача',
    await roles()
  )
  await c.append(model.ops.remove(id('e'), 4))
  await h.settle(open)
  report.check('а обычного участника исключает', !(await roles()).includes('e:') && (await info()).outs.length === 1)

  const used = (await info()).helpers.find((one) => one.identity === id('c')).id
  await a.append([model.ops.unhelper(id('c'), 5), model.ops.helper(id('d'), stamp(), 5)])
  await h.settle(open)
  report.check('ведущий снимает одного и назначает другого', (await roles()) === 'a:admin,b:helper,c:member,d:helper' && (await info()).fired.map((one) => one.id).join() === used)
  await c.append(model.ops.remove(id('d'), 6))
  await a.append(model.ops.helper(id('c'), used, 6))
  await h.settle(open)
  report.check('снятый уже ничего не может, а прежний номер назначения не годится', (await roles()) === 'a:admin,b:helper,c:member,d:helper')
  await a.append(model.ops.helper(id('c'), stamp(), 7))
  await d.append(model.ops.leave(7))
  await h.settle(open)
  const last = await info()
  report.check('назначить можно снова; ушёл помощник — его назначение больше не действует', (await roles()) === 'a:admin,b:helper,c:helper' && last.fired.some((one) => one.identity === id('d')))
  const kinds = (await messages(b)).filter((m) => m.event).map((m) => m.event.kind)
  report.check('обо всём этом есть строки в переписке', kinds.sort().join() === 'added,helper,helper,left,removed,renamed,unhelper', kinds.join())

  const bad = async (text, fields) => {
    const it = await model.openGroup(await h.makeStore(root, 'bad' + open.length), { encryptionKey, ackInterval: 100 })
    open.push(it)
    await it.append(model.ops.next(it, people.b.device, { ...next, helped: { ...helped, ...fields } }))
    report.check(text, (await model.readGroup(it)).admin === null)
  }
  await bad('база, где ведущий — не участник, не годится', { lead: id('e') })
  await bad('и та, которую завёл не ведущий и не помощник', { helpers: [helped.helpers[1]] })

  const plain = await model.openGroup(await h.makeStore(root, 'plain'), { encryptionKey, ackInterval: 100 })
  open.push(plain)
  await plain.append(model.ops.create(plain, people.a.device, { title: 'Без помощников', at: 1 }))
  await plain.append([model.ops.addMember(id('b'), 2), model.ops.helper(id('b'), stamp(), 3)])
  const sign = await model.openGroup(await h.makeStore(root, 'sign'), { encryptionKey, ackInterval: 100 })
  open.push(sign)
  await sign.append(model.ops.notice(sign, people.a.device, { group: next.group, after: [first.key], at: 1 }))
  const shown = await model.readStart(sign)
  report.check('табличка для прежних сборок: номер вида новый, а группы в ней нет', shown.version === 2 && shown.notice === true && shown.group === next.group && (await model.readGroup(sign)).admin === null)

  const same = await model.readGroup(plain)
  report.check('в базе прежнего вида помощников не бывает: её читают и прежние сборки', same.helpers.length === 0 && same.people.every((one) => one.role !== 'helper') && (await model.readStart(plain)).version === 1)
  await h.cleanup(root, open)
}

// -------------------------------------------------------------------------
// Участник на сборке до 0.22.0. Саму прежнюю сборку здесь не запустить, поэтому остальные только считают Веру такой:
// это решает, какие ключи ей дают. Что прежняя сборка делает с табличкой, проверено с настоящей 0.21.0 вручную
async function outdated(report) {
  report.step('8. Участник, который ещё не обновился')
  const w = await world('outdated')
  const a = await w.start('alice')
  const b = await w.start('bob')
  let c = await w.start('vera')
  const vera = c.identity
  let old = true
  for (const app of [a, b]) {
    const { onmeet } = app.handover
    app.handover.onmeet = (link) => {
      if (old && link.identity === vera) link.bases = 1
      onmeet(link)
    }
  }
  // Прежние каналы уже открыты: Вера перезапускается и представляется заново
  await w.stop('vera')
  c = await w.start('vera')
  await h.until(() => [a, b].every((app) => app.handover.met().every((link) => link.identity !== vera || link.bases === 1)))
  for (const app of [a, b]) app.profiles.people.clear()
  const { id, at } = await found('Сад', [['Алиса', a], ['Боб', b], ['Вера', c]])
  const ready = async () => (await groupIn(a, 'Сад')).group.people.filter((one) => !one.ready).map((one) => one.name).join()
  report.check('Алиса видит, чей Kot о помощниках не знает', await until(async () => (await ready()) === 'Вера'), await ready())

  await a.groups.help(id, b.profile().address, true)
  await together([[a, id], [b, at['Боб']]])
  await b.send(at['Боб'], 'пока Вера не обновилась')
  const { notice } = core(a, id).now.origin
  const told = await until(() => core(c, at['Вера']).unfit.has(notice.key))
  report.check('вместо новой базы ей дали табличку', told && !core(c, at['Вера']).has(keyOf(a, id)) && !(await has(c, at['Вера'], 'пока Вера не обновилась')))
  report.check('табличку держит и Боб: Алисы может не быть в сети', await until(async () => {
    const log = b.store.get({ key: chat.unhex(notice.key) })
    await log.ready()
    const here = await log.has(0)
    await log.close()
    return here
  }))

  await w.stop('vera')
  old = false
  c = await w.start('vera')
  report.check('обновилась — и получила саму группу, вместе с написанным без неё', (await together([[a, id], [b, at['Боб']], [c, at['Вера']]])) && (await until(() => has(c, at['Вера'], 'пока Вера не обновилась'))))
  await c.send(at['Вера'], 'я обновилась')
  report.check('и пишет всем, а Боб для неё помощник', (await until(() => has(a, id, 'я обновилась'))) && (await helpers(c, 'Сад')) === 'Боб')
  report.check('Алиса знает, что обновились все', await until(async () => (await ready()) === ''), await ready())
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function life(report) {
  report.step('3. Помощник зовёт, исключает и меняет ключ без ведущего')
  const w = await world('life')
  const a = await w.start('alice')
  const b = await w.start('bob')
  const c = await w.start('vera')
  const d = await w.start('gena')
  const { id, at } = await found('Дача', [['Алиса', a], ['Боб', b], ['Вера', c]])
  await d.setName('Гена')
  await meet(b, d)
  report.check('пока помощников нет, база прежнего вида: в ней работают и сборки до 0.22.0', core(a, id).now.origin.version === 1)
  report.check('видно, чей Kot знает о помощниках', (await groupIn(a, 'Дача')).group.people.every((one) => one.ready))
  report.check('участник помощника не назначит', (await refused(() => b.groups.help(at['Боб'], c.profile().address, true))) !== null)
  const first = keyOf(a, id)
  await a.groups.help(id, b.profile().address, true)
  report.check('Алиса назначила Боба: группа перешла на базу с помощниками', keyOf(a, id) !== first && core(a, id).now.origin.version === 2 && (await together([[a, id], [b, at['Боб']], [c, at['Вера']]])))
  report.check('это видят все, а ведёт по-прежнему Алиса', (await until(async () => (await helpers(c, 'Дача')) === 'Боб')) && (await leader(c, 'Дача')) === 'Алиса')
  report.check('у Боба — права помощника', (await groupIn(b, 'Дача')).group.helping && !(await groupIn(b, 'Дача')).group.leading && !(await groupIn(c, 'Дача')).group.helping)
  const key = keyOf(a, id)

  await b.groups.invite(at['Боб'], [d.profile().address])
  const atD = await enter(d, 'Дача')
  report.check('Боб позвал Гену, с которым Алиса не знакома', await until(async () => (await members(a, 'Дача')) === 'Алиса,Боб,Вера,Гена'))
  await meet(a, d)
  await d.groups.leave(atD)
  await until(async () => (await members(a, 'Дача')) === 'Алиса,Боб,Вера' && core(a, id).duty === null && core(b, at['Боб']).duty === null)
  const again = keyOf(a, id)
  await Promise.all([a.groups.invite(id, [d.profile().address]), b.groups.invite(at['Боб'], [d.profile().address])])
  await until(async () => (await stateIn(d, 'Дача')) === 'invited')
  await d.groups.answer(atD, true)
  report.check('Гена вышел, и позвали его оба: вступил он с одного согласия', await until(async () => (await stateIn(d, 'Дача')) === 'ready' && (await members(a, 'Дача')) === 'Алиса,Боб,Вера,Гена'), await stateIn(d, 'Дача'))
  report.check('и в приглашённых не остался ни у кого', await until(async () => (await groupIn(a, 'Дача')).group.invites.length === 0 && (await groupIn(b, 'Дача')).group.invites.length === 0))
  await d.send(atD, 'я Гена')
  report.check('и Гена пишет всем', (await until(() => has(a, id, 'я Гена'))) && again !== key && keyOf(a, id) === again)
  await b.groups.rename(at['Боб'], 'Наша дача')
  report.check('Боб сменил название', await until(async () => (await groupIn(a, 'Наша дача')) !== null))
  const denied = [
    await refused(() => b.groups.remove(at['Боб'], a.profile().address)),
    await refused(() => b.groups.help(at['Боб'], c.profile().address, true)),
    await refused(() => b.groups.hand(at['Боб'], c.profile().address)),
    await refused(() => b.groups.takeover(at['Боб']))
  ]
  report.check('ведущего он не исключит, помощника не назначит, группу не передаст и не заберёт', denied.every((text) => text !== null), denied.join('; '))

  await b.groups.remove(at['Боб'], c.profile().address)
  report.check('Боб исключил Веру: ключ сменил он сам, а ведёт Алиса', core(b, at['Боб']).now.origin.identity === b.identity && core(b, at['Боб']).now.admin === a.identity)
  await b.send(at['Боб'], 'без Веры')
  report.check('остальные перешли на новый ключ', (await together([[a, id], [b, at['Боб']], [d, atD]])) && (await until(() => has(a, id, 'без Веры'))))
  report.check('Вера это знает и нового не прочтёт', (await until(async () => (await stateIn(c, 'Наша дача')) === 'removed')) && !(await reads(c, at['Вера'])).includes('без Веры'))
  await a.send(id, 'Алиса тут')
  report.check('✓✓ есть и в базе, которую завёл помощник', await until(async () => (await a.readFeed(id)).entries.find((m) => m.text === 'Алиса тут').fixed))

  await w.stop('alice')
  const before = keyOf(b, at['Боб'])
  await d.groups.leave(atD)
  report.check('Гена вышел, Алисы нет: ключ сменил Боб', await until(() => keyOf(b, at['Боб']) !== before && core(b, at['Боб']).duty === null))
  await b.send(at['Боб'], 'без Гены')
  await h.sleep(1000)
  report.check('Гена нового не прочтёт', !(await reads(d, atD)).includes('без Гены'))
  const a2 = await w.start('alice')
  report.check('Алиса вернулась и ведёт группу дальше', (await together([[a2, id], [b, at['Боб']]])) && (await until(() => has(a2, id, 'без Гены'))) && (await groupIn(a2, 'Наша дача')).group.leading)

  report.step('4. Помощника снимают')
  await b.groups.invite(at['Боб'], [d.profile().address])
  await until(async () => (await stateIn(d, 'Наша дача')) === 'invited')
  await a2.groups.help(id, b.profile().address, false)
  report.check('Алиса сняла Боба: он снова участник', (await until(async () => !(await groupIn(b, 'Наша дача')).group.helping)) && (await helpers(a2, 'Наша дача')) === '')
  report.check('базу, которую завёл он, Алиса сменила', (await until(() => core(a2, id).now.origin.identity === a2.identity)) && (await together([[a2, id], [b, at['Боб']]])))
  report.check('его приглашение больше не действует', (await until(async () => (await groupIn(b, 'Наша дача')).group.invites.length === 0)) && (await until(async () => (await stateIn(d, 'Наша дача')) !== 'invited')))
  report.check('и звать он больше не может', (await refused(() => b.groups.invite(at['Боб'], [d.profile().address]))) !== null)
  report.note((await events(a2, id)).join(' / '))
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
// Срок сокращён: «30 дней» здесь — шесть секунд, а «день» — пятая доля секунды
async function vacancy(report) {
  report.step('5. Ведущего давно не видно: группу ведёт помощник')
  const w = await world('vacancy', { leadAfter: 6000 })
  let a = await w.start('alice')
  const b = await w.start('bob')
  const c = await w.start('vera')
  const { id, at } = await found('Дом', [['Алиса', a], ['Боб', b], ['Вера', c]])
  await a.groups.help(id, b.profile().address, true)
  await together([[a, id], [b, at['Боб']], [c, at['Вера']]])
  await h.sleep(8000)
  report.check('пока Алиса на связи, предлагать нечего, сколько бы ни прошло', !(await groupIn(b, 'Дом')).group.vacant && (await refused(() => b.groups.takeover(at['Боб']))) !== null)
  await w.stop('alice')
  await h.sleep(2000)
  report.check('и сразу после её ухода — тоже', !(await groupIn(b, 'Дом')).group.vacant)
  report.check('срок вышел: Бобу предложено вести группу', await until(async () => (await groupIn(b, 'Дом')).group.vacant))
  report.check('а Вере — нет: она не помощник', !(await groupIn(c, 'Дом')).group.vacant && (await refused(() => c.groups.takeover(at['Вера']))) !== null)
  await b.groups.takeover(at['Боб'])
  report.check('теперь ведёт Боб, и Вера это видит', (await groupIn(b, 'Дом')).group.leading && (await until(async () => (await leader(c, 'Дом')) === 'Боб')) && (await together([[b, at['Боб']], [c, at['Вера']]])))
  report.check('Алиса стала помощником', (await helpers(c, 'Дом')) === 'Алиса')
  report.check('в переписке об этом сказано', (await events(c, at['Вера'])).pop() === 'Боб took Алиса', (await events(c, at['Вера'])).pop())
  a = await w.start('alice')
  report.check('Алиса вернулась: она помощник, группу ведёт Боб', (await together([[a, id], [b, at['Боб']], [c, at['Вера']]])) && (await groupIn(a, 'Дом')).group.helping && !(await groupIn(a, 'Дом')).group.leading)
  await b.groups.hand(at['Боб'], a.profile().address)
  report.check('Боб вернул ей группу и сам снова помощник', (await until(async () => (await groupIn(a, 'Дом')).group.leading && (await helpers(a, 'Дом')) === 'Боб')) && (await together([[a, id], [b, at['Боб']], [c, at['Вера']]])), await helpers(a, 'Дом'))

  report.step('6. Ведущий выходит, а помощник не в сети')
  await w.stop('bob', 'vera')
  report.check('группа перейдёт к помощнику, хотя на связи никого', await until(async () => (await groupIn(a, 'Дом')).group.successor === b.profile().address))
  await a.groups.leave(id, b.profile().address)
  report.check('Алиса вышла сразу', (await stateIn(a, 'Дом')) === 'left')
  const c2 = await w.start('vera')
  const b2 = await w.start('bob')
  report.check('Боб появился и ведёт группу', await until(async () => (await groupIn(b2, 'Дом')).group.leading && (await leader(c2, 'Дом')) === 'Боб'))
  await b2.send(at['Боб'], 'без Алисы')
  report.check('Алиса нового не прочтёт', (await until(() => has(c2, at['Вера'], 'без Алисы'))) && !(await reads(a, id)).includes('без Алисы'))
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function apart(report) {
  report.step('7. Решили врозь, не видя друг друга')
  const w = await world('apart')
  let a = await w.start('alice')
  let b = await w.start('bob')
  let c = await w.start('vera')
  let d = await w.start('gena')
  const { id, at } = await found('Клуб', [['Алиса', a], ['Боб', b], ['Вера', c], ['Гена', d]])
  await a.groups.help(id, b.profile().address, true)
  await together([[a, id], [b, at['Боб']], [c, at['Вера']], [d, at['Гена']]])

  // Ведущий исключает одного, помощник — другого
  await w.stop('bob', 'vera', 'gena')
  await a.groups.remove(id, c.profile().address)
  await a.send(id, 'от Алисы')
  await w.stop('alice')
  b = await w.start('bob')
  await b.groups.remove(at['Боб'], d.profile().address)
  await b.send(at['Боб'], 'от Боба')
  a = await w.start('alice')
  report.check('Алиса исключила Веру, Боб — Гену: в итоге нет обоих', (await together([[a, id], [b, at['Боб']]])) && (await until(async () => (await members(a, 'Клуб')) === 'Алиса,Боб' && (await members(b, 'Клуб')) === 'Алиса,Боб')), await members(a, 'Клуб'))
  report.check('и ни одно сообщение не потерялось', await until(async () => (await has(a, id, 'от Боба')) && (await has(b, at['Боб'], 'от Алисы'))))
  report.check('ведёт Алиса, Боб — помощник', (await groupIn(a, 'Клуб')).group.leading && (await groupIn(b, 'Клуб')).group.helping)

  await a.groups.invite(id, [c.profile().address, d.profile().address])
  c = await w.start('vera')
  d = await w.start('gena')
  for (const [app, name] of [[c, 'Вера'], [d, 'Гена']]) {
    await until(async () => (await stateIn(app, 'Клуб')) === 'invited')
    await app.groups.answer(at[name], true)
    await until(async () => (await stateIn(app, 'Клуб')) === 'ready')
  }
  report.check(
    'исключённых позвали снова, пока они были не в сети: приглашение дошло, и они вернулись',
    (await together([[a, id], [b, at['Боб']], [c, at['Вера']], [d, at['Гена']]])) && (await members(a, 'Клуб')) === 'Алиса,Боб,Вера,Гена'
  )

  // Ведущий снимает помощника, а тот, ещё не зная об этом, исключает человека
  await w.stop('bob', 'vera', 'gena')
  await a.groups.help(id, b.profile().address, false)
  await w.stop('alice')
  b = await w.start('bob')
  await b.groups.remove(at['Боб'], d.profile().address)
  await b.send(at['Боб'], 'сняли?')
  a = await w.start('alice')
  c = await w.start('vera')
  d = await w.start('gena')
  report.check('Алиса сняла Боба раньше, чем он исключил Гену: все сошлись на одной базе', await together([[a, id], [b, at['Боб']], [c, at['Вера']]]))
  report.check('Боб больше не помощник, ведёт Алиса', !(await groupIn(b, 'Клуб')).group.helping && (await leader(c, 'Клуб')) === 'Алиса' && (await helpers(c, 'Клуб')) === '')
  report.check('состав у всех один и тот же', await until(async () => (await members(a, 'Клуб')) === (await members(b, 'Клуб')) && (await members(a, 'Клуб')) === (await members(c, 'Клуб'))), await members(a, 'Клуб'))
  report.check('написанное Бобом осталось', await until(() => has(a, id, 'сняли?')))
  // Записи сделаны одновременно, и какая из них окажется раньше, решает порядок базы. Он у всех один: Гена либо
  // исключён у всех, либо остался у всех
  const stays = (await members(a, 'Клуб')).includes('Гена')
  report.check('и сам Гена знает о себе то же самое', await until(async () => (await stateIn(d, 'Клуб')) === (stays ? 'ready' : 'removed')), stays ? 'остался' : 'исключён')
  if (stays) await d.send(at['Гена'], 'я ещё здесь')
  if (stays) report.check('и пишет дальше', await until(() => has(a, id, 'я ещё здесь')))
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

module.exports = async function groupHelpCheck(report) {
  judge(report)
  await base(report)
  await life(report)
  await vacancy(report)
  await apart(report)
  await outdated(report)
}
