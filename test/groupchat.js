// Проверка «Групповой чат».
//
// Первая часть — правила без сети (core/groupline.js) и модель базы (core/groupbase.js). Остальное — ядра
// приложения через Hyperswarm: Алиса ведёт группу, остальных она зовёт по чатам на двоих. Проверяется, что
// в группу попадают только согласившиеся, что после ухода нового не прочесть, что группа живёт и без админа
// и что все приходят к одной и той же базе. «Не на связи» здесь значит «выключено».
const crypto = require('hypercore-crypto')
const model = require('../core/groupbase')
const rules = require('../core/groupline')
const { newer } = require('../core/groups')
const { createSecret, openSecret } = require('../core/identity')
const chat = require('../core/chat')
const { messages } = chat
const h = require('./helpers')

const WAIT = 40000
const until = (fn) => h.until(fn, WAIT)
const world = (name, opts) => h.world('groupchat-' + name, { rekeyWait: 3000, ...opts })

const groupIn = async (app, title) => (await app.listChats()).find((c) => c.group !== null && c.group.title === title) || null
const stateIn = async (app, title) => ((await groupIn(app, title)) || {}).state
const nameOf = (people, address) => (people.find((one) => one.address === address) || { name: '?' }).name
// Лента группы словами: сообщения с именем автора и события
async function feed(app, id) {
  const info = (await app.listChats()).find((c) => c.id === id)
  const name = (address) => nameOf(info.group.people, address)
  return (await app.readFeed(id)).entries.map((m) => {
    if (m.event === null) return name(m.author) + ': ' + m.text
    const { kind, who, title } = m.event
    return '[' + [name(m.author), kind, who === null ? title : name(who)].filter(Boolean).join(' ') + ']'
  })
}
const texts = async (app, id) => (await app.readFeed(id)).entries.filter((m) => m.event === null).map((m) => m.text)
const has = async (app, id, text) => (await texts(app, id)).includes(text)
const ticks = async (app, id, text) => ((await app.readFeed(id)).entries.find((m) => m.text === text) || {}).fixed
const core = (app, id) => app.chats.get(id)
const keyOf = (app, id) => core(app, id).now.key
const members = async (app, title) => {
  const info = await groupIn(app, title)
  return info === null ? '' : info.group.people.filter((one) => one.member).map((one) => one.name).sort().join()
}
const refused = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return err.message
  }
}
// Всё, что устройство может прочесть в группе, из всех баз, ключи которых у него есть, мимо ленты
async function reads(app, id) {
  const out = []
  for (const { base } of core(app, id).parts.values()) for (const m of await messages(base)) out.push(m.text)
  return out
}
// Пришли ли все к одной базе и принято ли в ней каждое устройство
const together = (list) =>
  until(() => list.every(([app, id]) => keyOf(app, id) === keyOf(...list[0]) && core(app, id).now.base.writable && !core(app, id).moving && core(app, id).duty === null))

// Знакомит двоих: чат на двоих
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
// Ждёт приглашения, соглашается и ждёт, пока вступит. Возвращает id группы у позванного
async function enter(b, title) {
  if (!(await until(async () => (await stateIn(b, title)) === 'invited'))) throw new Error('приглашение в группу «' + title + '» не дошло')
  const { id } = await groupIn(b, title)
  await b.groups.answer(id, true)
  if (!(await until(async () => (await stateIn(b, title)) === 'ready'))) throw new Error('в группу «' + title + '» не впустили: ' + (await stateIn(b, title)))
  return id
}

// -------------------------------------------------------------------------
function judge(report) {
  report.step('1. Правила: кому верить, какая база нынешняя, когда менять ключ')
  const gid = 'g'
  const base = (key, by, from, fields = {}) => ({
    key,
    origin: {
      identity: by[1],
      device: by[0],
      chain: fields.chain || [by[0]],
      group: gid,
      version: 1,
      lead: by[1],
      term: 0,
      helpers: [],
      after: fields.after || from,
      from: from.map((k) => ({ key: k, count: 0 })),
      gone: fields.known || [],
      outs: fields.counted || []
    },
    admin: by[1],
    heir: fields.heir || null,
    people: (fields.people || ['А', 'Б', 'В']).map((name) => ({ key: name })),
    late: fields.late || [],
    outs: fields.outs || [],
    gone: fields.gone || [],
    helpers: [],
    fired: fields.fired || [],
    devices: [by, ...(fields.joined || [])].map(([key, identity]) => ({ key, identity, device: key, revoked: false })),
    adders: new Map(fields.adders || [])
  })
  const lost = (list, me = 'А', own = new Map()) => rules.lostIn(list, me, own)
  const now = (list, me, own) => rules.current(list, lost(list, me, own)).key
  const g = base('g', ['a1', 'А'], [])
  const n1 = base('n1', ['a1', 'А'], ['g'])
  report.check('первую базу узнают по имени группы, следующую — по тому, что её завёл админ', rules.authorized(g, [], gid) && rules.authorized(n1, [g], gid))
  report.check('база участника, который группу не вёл, не годится', !rules.authorized(base('x', ['b1', 'Б'], ['g']), [g], gid))
  report.check('и база, прежней для которой здесь нет, тоже', !rules.authorized(n1, [], gid))
  const passed = base('g', ['a1', 'А'], [], { heir: 'Б' })
  const b1 = base('z', ['b1', 'Б'], ['g'])
  report.check('кому группу передали, тот базу завести может', rules.authorized(b1, [passed], gid) && now([passed, b1]) === 'z')
  const rival = base('a', ['a2', 'А'], ['g'])
  report.check('его база главнее базы прежнего админа, чей бы ключ ни был меньше', now([passed, b1, rival]) === 'z' && now([rival, b1, passed]) === 'z')
  report.check('прежний админ следующую базу уже не заведёт', !rules.authorized(base('y', ['a1', 'А'], ['z']), [passed, b1], gid))
  const robbed = base('g', ['a1', 'А'], [], { gone: [{ identity: 'А', device: 'a2', keep: [] }] })
  report.check('база, которую завело отозванное устройство админа, не годится', !rules.authorized(base('y', ['a2', 'А'], ['g']), [robbed], gid))
  report.check('и та, что завело подключённое им', !rules.authorized(base('y', ['t', 'А'], ['g'], { chain: ['a2', 't'] }), [robbed], gid))
  report.check('сменили с двух устройств админа разом: верна та, у которой ключ меньше', now([g, base('y', ['a2', 'А'], ['g']), n1]) === 'n1')
  report.check('а если одно из них отозвано, верна другая', now([g, base('m', ['a2', 'А'], ['g']), n1], 'А', new Map([['a2', []]])) === 'n1')

  const duty = (list, me, own) => {
    const gone = lost(list, me, own)
    const it = rules.dutyOf(rules.current(list, gone), list, gone, me)
    return it === null ? null : (it.rekey ? 'ключ' : '') + (it.add.length > 0 ? '+' + it.add.join() : '')
  }
  const out = (identity, id) => ({ identity, id, reason: 'left' })
  report.check('всё в порядке — менять нечего', duty([g], 'А') === null)
  const without = base('g', ['a1', 'А'], [], { people: ['А', 'Б'], outs: [out('В', 'w:3')] })
  report.check('участник ушёл — ключ меняет админ, и только он', duty([without], 'А') === 'ключ' && duty([without], 'Б') === null)
  const counted = [{ id: 'w:3', identity: 'В', logs: {} }]
  report.check('после смены — уже нечего', duty([without, base('n1', ['a1', 'А'], ['g'], { people: ['А', 'Б'], counted })], 'А') === null)
  report.check('ушёл в прежней базе, пока ключ меняли по другой причине: ещё одна смена', duty([without, n1], 'А') === 'ключ')
  report.check('вернулся в следующую базу: прежний уход не в счёт', duty([without, base('n1', ['a1', 'А'], ['g'], { counted })], 'А') === null)
  const risen = base('g', ['a1', 'А'], [], { people: ['А', 'Б'], outs: [out('В', 'w:3')], late: ['В'] })
  const told = base('n1', ['a1', 'А'], ['g'], { people: ['А', 'Б'], counted })
  report.check('прежняя база числит ушедшего своим: ключ новой он мог узнать, и его меняют ещё раз', duty([risen, told], 'А') === 'ключ')
  report.check('но только раз', duty([risen, told, base('n2', ['a1', 'А'], ['n1'], { people: ['А', 'Б'], counted })], 'А') === null)
  report.check('а если он вернулся, менять нечего', duty([risen, base('n1', ['a1', 'А'], ['g'], { counted })], 'А') === null)
  const guest = { people: ['А', 'Б', 'Г'], outs: [out('В', 'w:3')], fired: [{ identity: 'В', id: 'h' }], adders: [['Г', 'В']] }
  const told2 = base('n2', ['a1', 'А'], ['n1'], { people: ['А', 'Б'], counted })
  report.check('кого добавил помощник, пока им был, того добавят и в следующую', duty([base('g', ['a1', 'А'], [], guest), told, told2], 'А') === '+Г')
  report.check('а кого он добавил, войдя снова после исключения, — нет', duty([base('g', ['a1', 'А'], [], { ...guest, late: ['В'] }), told, told2], 'А') === null)
  const dropped = base('g', ['a1', 'А'], [], { gone: [{ identity: 'Б', device: 'b2', keep: [] }] })
  report.check('участник отозвал устройство — тоже смена', duty([dropped], 'А') === 'ключ')
  report.check('админ отозвал своё — тоже', duty([g], 'А', new Map([['a2', []]])) === 'ключ')
  const added = base('g', ['a1', 'А'], [], { people: ['А', 'Б', 'В', 'Г'], adders: [['Г', 'А']] })
  report.check('добавили в прежнюю базу, пока заводили новую: человека добавят и в неё', duty([added, n1], 'А') === '+Г')
  const bob = { id: 'a:5', identity: 'Б', logs: {} }
  const noV = base('n1', ['a1', 'А'], ['g'], { people: ['А', 'Б'], counted })
  const noB = base('n2', ['a2', 'А'], ['g'], { people: ['А', 'В'], counted: [bob] })
  report.check('исключили врозь двоих, а сами записи ещё не дошли: никого не вернут, уберут обоих', duty([g, noV, noB], 'А') === 'ключ' && rules.dutyOf(noV, [g, noV, noB], lost([g]), 'А').add.length === 0)
  const back = base('n2', ['a2', 'А'], ['g'], { people: ['А', 'Б', 'В'], counted, adders: [['В', 'А']] })
  report.check('а кого после ухода позвали снова, того добавят', duty([g, noV, back], 'А') === '+В')
  report.check('группу передали — базу заводит наследник, а прежний админ уже нет', duty([passed], 'Б') === 'ключ' && duty([passed], 'А') === null)
  report.check('передали с одного устройства, а ключ в это время сменило другое: наследник тот же', duty([passed, n1], 'Б') === 'ключ')

  const heavy = base('n1', ['a1', 'А'], ['g'], {
    counted: [{ id: 'w:3', identity: 'В', logs: { log: 7 } }],
    known: [{ identity: 'Б', device: 'b2', keep: [], logs: { log2: 4 } }]
  })
  const cut = rules.cutsOf([g, heavy], lost([g, heavy]))
  report.check('записи ушедшего и отозванного считаются до смены ключа', cut.get('log') === 7 && cut.get('log2') === 4)

  // Прежний ведущий (с 0.24.2): в базу, которую вёл, он вправе писать и дальше, и переделанная сборка так и сделает.
  // А вёл группу, Б её получил, В — участник, Х — человек, которого А заводит сам
  const all = ['g', 'p', 'z', 'q']
  const everyOrder = (list) => (list.length < 2 ? [list] : list.flatMap((one, i) => everyOrder([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [one, ...rest])))
  const agreed = (list, me) => [...new Set(everyOrder(list).map((it) => rules.current(it, lost(it, me), me).key))].join()
  const z = base('z', ['b1', 'Б'], ['g'], { joined: [['v1', 'В']] })
  const again = base('a', ['a1', 'А'], ['g'], { after: all })
  report.check('передал группу — новую базу из прежней уже не заведёт, даже сославшись на все', rules.authorized(again, [passed], gid) && agreed([passed, z, again], 'В') === 'z')
  const p = base('p', ['a1', 'А'], ['g'], { heir: 'Б' })
  const z2 = base('z', ['b1', 'Б'], ['p'], { after: ['g', 'p'], joined: [['v1', 'В']] })
  report.check('и из ещё более ранней — тоже', agreed([g, p, z2, again], 'В') === 'z')
  const puppet = { people: ['А', 'В', 'Х'], joined: [['a1', 'А'], ['x2', 'Х']] }
  const twice = base('g', ['a1', 'А'], [], { heir: 'Х' })
  report.check('и второй раз не передаст: из прежней базы', agreed([twice, p, z2, base('a', ['x1', 'Х'], ['g'], { after: all, ...puppet })], 'В') === 'z')
  const q = base('q', ['a1', 'А'], ['g'], { heir: 'Х' })
  report.check('и через базу, которую завёл потом', agreed([passed, z, q, base('a', ['x1', 'Х'], ['q'], { after: all, ...puppet })], 'В') === 'z')
  report.check('а если передали врозь два его устройства, верна та передача, за которой пошли люди', ['Б', 'В', 'Х'].every((me) => agreed([twice, p, base('z', ['b1', 'Б'], ['p'], { after: ['g', 'p'], people: ['А', 'Б', 'В', 'Х'], joined: [['v1', 'В']] }), base('a', ['x1', 'Х'], ['g'], { people: ['А', 'Б', 'В', 'Х'] })], me) === 'z'))
  const four = ['А', 'Б', 'В', 'Х']
  const split = [twice, p, base('z', ['b1', 'Б'], ['p'], { after: ['g', 'p'], people: ['А', 'Б', 'В', 'Х'] }), base('a', ['x1', 'Х'], ['g'], { people: ['А', 'Б', 'В', 'Х'] })]
  const picks = ['Б', 'В', 'Х'].map((me) => agreed(split, me))
  report.check('передали врозь, и в каждую базу вошёл только наследник: все, и оба наследника, выбирают одну', new Set(picks).size === 1 && !picks[0].includes(','), picks.join(' / '))
  report.check('передали с одного устройства, ключ сменило другое: в новой базе названа и та, где записана передача', rules.sources(n1, [passed, n1], 'Б', 'Б').map((one) => one.key).join() === 'n1,g')

  const passedWith = (fields) => base('g', ['a1', 'А'], [], { heir: 'Б', ...fields })
  report.check('добавить человека через прежнюю базу он не может', duty([passedWith({ people: four, adders: [['Х', 'А']] }), z], 'Б') === null)
  report.check('и записать это молча — тоже', duty([passedWith({ people: four, adders: [['Х', null]] }), z], 'Б') === null)
  const late = { identity: 'В', id: 'a1:9' }
  report.check('и исключить — тоже, а уйти самому можно откуда угодно', duty([passedWith({ outs: [{ ...late, reason: 'removed' }] }), z], 'Б') === null && duty([passedWith({ outs: [{ ...late, reason: 'left' }] }), z], 'Б') === 'ключ')
  const slander = base('a', ['a1', 'А'], ['g'], { after: all, known: [{ identity: 'Б', device: 'b1', keep: [] }], gone: [{ identity: 'Б', device: 'b1', keep: [] }] })
  report.check('и объявить чужое устройство отозванным', !rules.distrusted(lost([passed, z, slander], 'В'), 'Б', ['b1']))
  const gone = base('n1', ['a1', 'А'], ['g'], { people: ['А', 'Б'], counted: [{ id: 'v1:3', identity: 'В', logs: { v1: 2 } }] })
  const old = base('g', ['a1', 'А'], [], { joined: [['v1', 'В'], ['v2', 'В'], ['b1', 'Б']] })
  const fresh = rules.cutsOf([old, gone], lost([old, gone]), 'А')
  report.check('ушедший вошёл в прежнюю базу с нового устройства: написанное оттуда не в счёт', fresh.get('v1') === 2 && fresh.get('v2') === 0 && !fresh.has('b1'))

  const choice = (state, at, stamp = 's') => ({ state, at, stamp })
  report.check('о приглашении верно то, что решено, даже если вопрос другое устройство увидело позже', newer(choice('yes', 1), choice('asked', 5)) && !newer(choice('asked', 5), choice('yes', 1)))
  report.check('новое приглашение важнее прежнего решения', newer(choice('asked', 9, 'r'), choice('left', 5)) && !newer(choice('left', 5), choice('asked', 9, 'r')))
}

// Человека исключили, а его устройство тогда было не на связи и вошло в базу позже: { raw, read, writes }.
//   raw      числит ли его участником сама база
//   read     кем его считает тот, кто её читает (readGroup): 'member' — участником, 'late' — ушедшим и вошедшим снова
// Hyperbee порой снова находит удалённую запись, если спросить её по ключу. Нужно для этого вот что: записывая ключ,
// таблица разрезала узел, а сам он оказался посередине; справа от него потом прибавилась ещё одна запись. Личность
// исключённого поэтому последняя по порядку, а перед ним в базе восемь разных ключей
async function late(root) {
  const id = (one) => chat.hex(one.identityPublicKey)
  const people = [await h.newPerson(), await h.newPerson(), await h.newPerson()].sort((a, b) => (id(a) < id(b) ? -1 : 1))
  const encryptionKey = crypto.randomBytes(32)
  const open = []
  for (const name of ['lead', 'friend', 'late']) {
    open.push(await model.openGroup(await h.makeStore(root, name), { key: open.length === 0 ? null : open[0].key, encryptionKey, ackInterval: 100 }))
    if (open.length > 1) continue
    const start = { group: chat.hex(crypto.randomBytes(32)), title: { name: 'Дача', ts: 1 }, people: [id(people[1])], after: [], from: [], gone: [], outs: [], at: 1 }
    await open[0].append(model.ops.next(open[0], people[0].device, start))
  }
  const [lead, friend, late] = open
  h.link(lead, friend)
  await h.settle([lead, friend])
  await model.join(friend, people[1].device)
  await h.settle([lead, friend])
  await lead.append(chat.ops.msg('без него'))
  await lead.append(model.ops.addMember(id(people[2]), 2))
  const unlink = h.link(lead, late)
  await h.settle(open)
  unlink()
  await model.join(late, people[2].device)
  await lead.append(model.ops.remove(id(people[2]), 3))
  await h.settle([lead, friend])
  h.link(lead, late)
  await h.settle(open)
  const out = { raw: [], read: [], writes: late.writable }
  for (const it of open) {
    const { people: inside, outs, late: back } = await model.readGroup(it)
    out.raw.push((await chat.members(it)).some((one) => one.key === id(people[2])))
    out.read.push(inside.some((one) => one.key === id(people[2])) || outs.length !== 1 ? 'member' : back.join() === id(people[2]) ? 'late' : '')
  }
  await h.cleanup(root, open)
  return out
}

// -------------------------------------------------------------------------
async function base(report) {
  report.step('2. Модель базы: права, вход и голоса')
  const root = h.tmpRoot('groupchat-model')
  const encryptionKey = crypto.randomBytes(32)
  const people = {}
  for (const name of ['a', 'b', 'c', 'd']) people[name] = await h.newPerson()
  const id = (name) => chat.hex(people[name].identityPublicKey)
  const open = []
  const start = async (name) => {
    const store = await h.makeStore(root, name)
    const it = await model.openGroup(store, { key: open.length === 0 ? null : open[0].key, encryptionKey, ackInterval: 100 })
    for (const other of open) h.link(other, it)
    open.push(it)
    return it
  }
  const a = await start('a')
  await a.append(model.ops.create(a, people.a.device, { title: 'Дача', at: 1 }))
  await a.append([model.ops.addMember(id('b'), 2), model.ops.addMember(id('c'), 3)])
  const b = await start('b')
  const c = await start('c')
  const d = await start('d')
  await h.settle(open)
  for (const [it, name] of [[b, 'b'], [c, 'c'], [d, 'd']]) await model.join(it, people[name].device)
  await h.settle(open)
  const info = () => model.readGroup(a)
  report.check('позванные вошли, посторонний с ключом — нет', (await info()).devices.length === 3 && b.writable && c.writable && !d.writable)
  report.check('голосует только устройство, создавшее базу', a.isIndexer && !b.isIndexer && !c.isIndexer)
  const first = await model.readStart(a)
  report.check('имя группы — ключ её первой базы', first.group === chat.hex(a.key) && first.identity === id('a') && !first.newer)

  await b.append([model.ops.addMember(id('d'), 4), model.ops.remove(id('c'), 4), model.ops.title('Не дача', 4), model.ops.heir(id('b'), 4)])
  await a.append(model.ops.leave(4))
  await h.settle(open)
  const same = await info()
  report.check('участник не добавляет, не исключает, не переименовывает и группу не забирает', same.people.length === 3 && same.title.name === 'Дача' && same.heir === null)
  report.check('а админ не выходит, пока группу не передал', same.people.some((one) => one.key === id('a') && one.role === 'admin'))

  const second = h.secondDevice(people.b.device)
  const b2 = await start('b2')
  await h.settle(open)
  await model.join(b2, second)
  await h.settle(open)
  report.check('второе устройство участника вошло', b2.writable)
  await c.append(model.ops.gone(chat.hex(second.keyPair.publicKey), []))
  await h.settle(open)
  report.check('отозвать чужое устройство нельзя', b2.writable)
  await b.append(model.ops.gone(chat.hex(second.keyPair.publicKey), []))
  await h.settle(open)
  await b2.append(chat.ops.msg('я ещё здесь')).catch(() => {})
  await h.settle(open)
  report.check('своё — можно, и писать оно больше не может', !b2.writable && !(await messages(a)).some((m) => m.text === 'я ещё здесь'))

  await c.append(chat.ops.msg('от В'))
  await h.settle(open)
  await a.append(model.ops.remove(id('c'), 5))
  await h.settle(open)
  const gone = await info()
  report.check('исключённый — не участник и писать не может', !c.writable && !gone.people.some((one) => one.key === id('c')) && gone.outs.length === 1 && gone.outs[0].reason === 'removed')
  report.check('сообщения исключённого остались', (await messages(b)).some((m) => m.text === 'от В'))

  await a.append(model.ops.heir(id('b'), 7))
  await h.settle(open)
  await a.append(model.ops.leave(9))
  await b.append(chat.ops.msg('после ухода админа'))
  await h.settle(open)
  const last = await info()
  report.check('передав группу, админ выходит', last.heir === id('b') && !last.people.some((one) => one.key === id('a')))
  const kinds = (await messages(b)).filter((m) => m.event).map((m) => m.event.kind)
  report.check('обо всём этом есть строки в переписке', kinds.join() === 'created,added,added,removed,heir,left', kinds.join())

  const many = await model.openGroup(await h.makeStore(root, 'many'), { encryptionKey, ackInterval: 100 })
  await many.append(model.ops.create(many, people.a.device, { title: 'Много', at: 1 }))
  for (let i = 0; i < model.MAX_PEOPLE + 3; i++) await many.append(model.ops.addMember(chat.hex(crypto.randomBytes(32)), 2))
  report.check('больше ' + model.MAX_PEOPLE + ' человек база не принимает', (await model.readGroup(many)).people.length === model.MAX_PEOPLE)

  const future = await model.openGroup(await h.makeStore(root, 'future'), { encryptionKey, ackInterval: 100 })
  await future.append({ ...model.ops.create(future, people.a.device, { title: 'Будущее', at: 1 }), version: model.VERSION + 1 })
  report.check('базу более новой сборки эта не применяет, но узнаёт', (await model.readStart(future)).newer && (await model.readGroup(future)).admin === null)
  await h.cleanup(root, [many, future, ...open])

  const back = await late(h.tmpRoot('groupchat-late'))
  // Эта проверка держит ошибку библиотеки, а не нашу: пока ошибка на месте, вид базы у всех сборок одинаков. Не прошла —
  // значит, Hyperbee обновили и у новой сборки вид базы разойдётся с прежними. Сначала прочитайте docs/decisions.md,
  // «Исключённый из группы мог получить её новый ключ»
  report.check('исключённый вошёл с устройства, которого не было на связи: таблица под базой ведёт себя как прежде', back.raw.every((x) => x) && back.writes, JSON.stringify(back))
  report.check('но участником его никто не считает, а ведущий знает, что ключ пора сменить ещё раз', back.read.every((x) => x === 'late'), JSON.stringify(back))
}

// -------------------------------------------------------------------------
async function life(report) {
  report.step('3. Группу создают, зовут, вступают и переписываются')
  const w = await world('life')
  const a = await w.start('alice')
  const b = await w.start('bob')
  const c = await w.start('vera')
  for (const [app, name] of [[a, 'Алиса'], [b, 'Боб'], [c, 'Вера']]) await app.setName(name)
  const ab = await meet(a, b)
  await meet(a, c)
  report.check('без названия и без знакомства группа не создаётся', (await refused(async () => a.groups.create('  ', []))) !== null && (await refused(async () => b.groups.create('Дача', [c.profile().address]))) !== null)
  const { id } = await a.groups.create('Дача', [b.profile().address, c.profile().address])
  await a.send(id, 'пока одна')
  report.check('создатель пишет сразу; ✓✓ пока нет: сообщения нет ни у кого', (await stateIn(a, 'Дача')) === 'ready' && (await ticks(a, id, 'пока одна')) === false)

  await until(async () => (await stateIn(b, 'Дача')) === 'invited' && (await stateIn(c, 'Дача')) === 'invited')
  const asked = await groupIn(b, 'Дача')
  report.check('позванный видит, кто и куда зовёт', asked.group.by.address === a.profile().address && asked.group.by.name === 'Алиса')
  report.check('а переписки и людей не видит', asked.group.people.length === 0 && b.chats.get(asked.id) === undefined && (await b.readFeed(asked.id)).size === 0)
  report.check('и группа его не видит', (await members(a, 'Дача')) === 'Алиса' && (await groupIn(a, 'Дача')).group.invites.length === 2)
  report.check('писать в группу, пока не вступил, нельзя', (await refused(() => b.send(asked.id, 'рано'))) !== null)

  const atB = await enter(b, 'Дача')
  report.check('Боб вступил', (await until(async () => (await members(a, 'Дача')) === 'Алиса,Боб')) && atB === asked.id)
  report.check('прежнюю переписку новичок видит', await until(() => has(b, atB, 'пока одна')))
  report.check('и непрочитанной она не считается', (await groupIn(b, 'Дача')).unread === 0)
  report.check('сообщение дошло — у автора ✓✓', await until(() => ticks(a, id, 'пока одна')))
  await b.send(atB, 'привет всем')
  report.check('сообщение Боба дошло до Алисы', await until(() => has(a, id, 'привет всем')))

  const atC = (await groupIn(c, 'Дача')).id
  await c.groups.answer(atC, false)
  report.check('Вера отказалась: группы в её списке нет', (await groupIn(c, 'Дача')) === null)
  report.check('и админ это видит', await until(async () => ((await groupIn(a, 'Дача')).group.invites[0] || {}).state === 'no'))
  await a.groups.invite(id, [c.profile().address])
  const c2 = await enter(c, 'Дача')
  report.check('позвали снова, и она согласилась', (await until(async () => (await members(a, 'Дача')) === 'Алиса,Боб,Вера')) && (await groupIn(a, 'Дача')).group.invites.length === 0)
  await c.send(c2, 'я Вера')
  await b.send(atB, 'я Боб')
  report.check('Боб и Вера не знакомы, но пишут друг другу', await until(async () => (await has(b, atB, 'я Вера')) && (await has(c, c2, 'я Боб'))))
  report.check('и видят имена друг друга', await until(async () => (await members(b, 'Дача')) === 'Алиса,Боб,Вера' && (await members(c, 'Дача')) === 'Алиса,Боб,Вера'))
  await a.groups.rename(id, 'Дача и сад')
  report.check('новое название видят все', await until(async () => (await groupIn(b, 'Дача и сад')) !== null && (await groupIn(c, 'Дача и сад')) !== null))
  const denied = [
    await refused(() => b.groups.rename(atB, 'Огород')),
    await refused(() => b.groups.remove(atB, c.profile().address)),
    await refused(() => b.groups.invite(atB, [a.profile().address])),
    await refused(() => b.groups.hand(atB, c.profile().address))
  ]
  report.check('участнику нельзя ни переименовать, ни исключить, ни позвать, ни передать группу', denied.every((text) => text !== null), denied.join('; '))
  await a.send(ab, 'только тебе')
  const there = (await b.listChats()).find((one) => one.peer === a.profile().address).id
  report.check('чат на двоих рядом с группой работает как прежде', await until(() => has(b, there, 'только тебе')))
  const closed = [await refused(async () => a.calls.start(id)), await refused(async () => a.rekeyChat(id)), await refused(async () => a.getInvite(id))]
  report.check('звонить в группу, менять ей ключ кнопкой и звать в неё ссылкой нельзя', closed.every((text) => text !== null), closed.join('; '))

  report.step('4. Группа живёт и без админа; перезапуск')
  await w.stop('alice')
  await b.send(atB, 'Алисы нет')
  report.check('сообщение доходит, и ✓✓ есть: оно у Веры', (await until(() => has(c, c2, 'Алисы нет'))) && (await until(() => ticks(b, atB, 'Алисы нет'))))
  await w.stop('bob')
  const back = await w.start('alice')
  report.check('Боб ушёл, а его сообщение Алиса получила от Веры', await until(() => has(back, id, 'Алисы нет')))
  const again = await w.start('bob')
  report.check('после перезапуска группа на месте, с людьми и отметками', (await until(async () => (await stateIn(again, 'Дача и сад')) === 'ready')) && (await members(again, 'Дача и сад')) === 'Алиса,Боб,Вера' && (await ticks(again, atB, 'Алисы нет')) === true)
  report.note((await feed(again, atB)).join(' / '))
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function leaving(report) {
  report.step('5. Исключили, вышел, вернулся')
  const w = await world('leaving')
  // Личность Алисы — последняя по порядку: в конце её исключат из базы, где это важно (late)
  const secrets = []
  for (let i = 0; i < 4; i++) secrets.push(await createSecret())
  const order = (secret) => chat.hex(openSecret(secret).identityPublicKey)
  secrets.sort((x, y) => (order(x) < order(y) ? -1 : 1))
  for (const name of ['bob', 'vera', 'gena', 'alice']) w.secrets[name] = secrets.shift()
  const a = await w.start('alice')
  let b = await w.start('bob')
  const c = await w.start('vera')
  let d = await w.start('gena')
  for (const [app, name] of [[a, 'Алиса'], [b, 'Боб'], [c, 'Вера'], [d, 'Гена']]) await app.setName(name)
  for (const app of [b, c, d]) await meet(a, app)
  const { id } = await a.groups.create('Дом', [b, c, d].map((app) => app.profile().address))
  const atB = await enter(b, 'Дом')
  const atC = await enter(c, 'Дом')
  const atD = await enter(d, 'Дом')
  await together([[a, id], [b, atB], [c, atC], [d, atD]])
  await a.send(id, 'все тут')
  await until(async () => (await has(b, atB, 'все тут')) && (await has(c, atC, 'все тут')) && (await has(d, atD, 'все тут')))
  await w.stop('gena')

  const first = keyOf(a, id)
  // Окно спрашивает список чатов когда угодно, в том числе пока ключ меняется: новая база уже открыта,
  // а её состав ещё не прочитан
  let removing = true
  const asked = []
  const removal = a.groups.remove(id, b.profile().address).finally(() => (removing = false))
  while (removing) asked.push(await a.listChats().then(() => true, (err) => err.message))
  await removal
  report.check('пока ключ меняется, список чатов читается', asked.every((x) => x === true), asked.find((x) => x !== true) || 'спрошено ' + asked.length + ' раз')
  report.check('исключили — ключ сменился сразу', keyOf(a, id) !== first)
  await a.send(id, 'без Боба')
  report.check('остальные перешли на новый', (await together([[a, id], [c, atC]])) && (await until(() => has(c, atC, 'без Боба'))))
  report.check('Боб знает, что его исключили, а прежняя переписка у него осталась', (await until(async () => (await stateIn(b, 'Дом')) === 'removed')) && (await has(b, atB, 'все тут')))
  report.check('нового он не прочтёт', !(await reads(b, atB)).includes('без Боба'))
  report.check('и писать не может', (await refused(() => b.send(atB, 'эй'))) === 'Вас исключили из этой группы')

  await w.stop('alice')
  d = await w.start('gena')
  report.check('Гена был не в сети: новый ключ ему отдала Вера, а не админ', (await until(() => has(d, atD, 'без Боба'))) && keyOf(d, atD) === keyOf(c, atC))

  await c.groups.leave(atC)
  report.check('Вера вышла: переписка осталась, писать нельзя', (await stateIn(c, 'Дом')) === 'left' && (await has(c, atC, 'без Боба')) && (await refused(() => c.send(atC, 'эй'))) === 'Вы вышли из этой группы')
  await until(async () => (await members(d, 'Дом')) === 'Алиса,Гена')
  const a2 = await w.start('alice')
  report.check('админ вернулся, и ключ сменился сам', await until(() => core(a2, id).now !== null && core(a2, id).now.key !== keyOf(c, atC) && core(a2, id).duty === null))
  await a2.send(id, 'без Веры')
  report.check('Гена читает, Вера и Боб — нет', (await until(() => has(d, atD, 'без Веры'))) && !(await reads(c, atC)).includes('без Веры') && !(await reads(b, atB)).includes('без Веры'))

  await a2.groups.invite(id, [b.profile().address])
  await until(async () => (await stateIn(b, 'Дом')) === 'invited')
  report.check('Боба позвали снова: это та же группа в списке', (await b.listChats()).filter((one) => one.group !== null).length === 1)
  await b.groups.answer(atB, true)
  report.check('он вернулся и видит написанное без него', (await until(async () => (await stateIn(b, 'Дом')) === 'ready')) && (await until(async () => (await has(b, atB, 'без Боба')) && (await has(b, atB, 'без Веры')))))
  await b.send(atB, 'я снова тут')
  report.check('и пишет', await until(async () => (await has(a2, id, 'я снова тут')) && (await has(d, atD, 'я снова тут'))))
  await w.stop('bob')
  b = await w.start('bob')
  report.check('после перезапуска тоже', (await until(async () => (await stateIn(b, 'Дом')) === 'ready')) && (await together([[a2, id], [b, atB], [d, atD]])))
  report.note((await feed(b, atB)).join(' / '))

  report.step('6. Группу передают')
  await a2.groups.hand(id, d.profile().address)
  report.check('новую базу завёл Гена', (await until(() => core(d, atD).now.admin === d.identity)) && (await together([[a2, id], [b, atB], [d, atD]])))
  const led = async (app) => ((await groupIn(app, 'Дом')).group.people.find((one) => one.admin) || {}).name
  report.check('ведёт группу он, и это видят все', (await groupIn(d, 'Дом')).group.leading && !(await groupIn(a2, 'Дом')).group.leading && (await led(b)) === 'Гена')
  report.check('прежний админ состав уже не меняет', (await refused(() => a2.groups.remove(id, b.profile().address))) !== null)
  const key = keyOf(d, atD)
  await a2.groups.leave(id)
  report.check('и может выйти: ключ меняет Гена', (await until(() => keyOf(d, atD) !== key)) && (await together([[b, atB], [d, atD]])))
  await d.send(atD, 'без Алисы')
  report.check('Алиса нового не прочтёт', (await until(() => has(b, atB, 'без Алисы'))) && !(await reads(a2, id)).includes('без Алисы'))

  await d.groups.invite(atD, [a2.profile().address])
  await until(async () => (await stateIn(a2, 'Дом')) === 'invited')
  await a2.groups.answer(id, true)
  await until(async () => (await stateIn(a2, 'Дом')) === 'ready' && (await has(a2, id, 'без Алисы')))
  // Кому и что отдадут, видно по списку ключей: спрашиваем его в ту минуту, когда новая база уже заведена
  const { changed } = d.groups
  const early = []
  d.groups.changed = function (...args) {
    const { attached } = core(d, atD)
    early.push(core(d, atD).keys(model.VERSION).some((one) => one.key === attached[attached.length - 1].key))
    return changed.apply(this, args)
  }
  await d.groups.remove(atD, a2.profile().address)
  d.groups.changed = changed
  const removed = await until(async () => (await stateIn(a2, 'Дом')) === 'removed')
  report.check('вышла, вернулась и исключена: Алиса видит, что её исключили, а не прежний свой выход', removed && (await refused(() => a2.send(id, 'эй'))) === 'Вас исключили из этой группы', await stateIn(a2, 'Дом'))
  report.check('ключ новой базы никому не отдают, пока не решено, кто в ней есть', early.length > 0 && !early.includes(true), JSON.stringify(early))
  await d.send(atD, 'снова без Алисы')
  await until(() => has(b, atB, 'снова без Алисы'))
  report.check('ключа новой базы у неё нет', !core(a2, id).parts.has(keyOf(d, atD)) && !(await reads(a2, id)).includes('снова без Алисы'))

  // Позвали опять и исключили сразу: она согласилась, а ключей ещё не получила — Гена обновляет ленту
  const { feed: slow } = core(d, atD)
  const update = slow.update
  let held = false
  slow.update = async function (...args) {
    if (!held && core(d, atD).isMember(a2.identity)) {
      held = true
      await until(() => !core(d, atD).isMember(a2.identity))
    }
    return update.apply(this, args)
  }
  await d.groups.invite(atD, [a2.profile().address])
  await until(async () => (await stateIn(a2, 'Дом')) === 'invited')
  await a2.groups.answer(id, true)
  await until(() => held)
  await d.groups.remove(atD, a2.profile().address)
  report.check('исключили раньше, чем она получила ключи: группу она не ждёт', await until(async () => (await stateIn(a2, 'Дом')) === 'removed'), await stateIn(a2, 'Дом'))
  // Повтор ответа, если он будет, — через секунду (_answered в core/groups.js)
  await h.sleep(2000)
  report.check('и согласие её не вернуло', (await members(d, 'Дом')) === 'Боб,Гена' && (await stateIn(a2, 'Дом')) === 'removed', (await members(d, 'Дом')) + ', ' + (await stateIn(a2, 'Дом')))
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
// С 0.16.0 тот, кто ведёт группу, выходит и сам: группа переходит к участнику на связи, а если никого нет —
// к первому, кто появится (core/groups.js, leave и depart)
async function departing(report) {
  report.step('6а. Ведущий выходит сам')
  const w = await world('departing')
  const a = await w.start('alice')
  let b = await w.start('bob')
  let c = await w.start('vera')
  for (const [app, name] of [[a, 'Алиса'], [b, 'Боб'], [c, 'Вера']]) await app.setName(name)
  for (const app of [b, c]) await meet(a, app)
  const { id } = await a.groups.create('Сад', [b, c].map((app) => app.profile().address))
  const atB = await enter(b, 'Сад')
  const atC = await enter(c, 'Сад')
  await together([[a, id], [b, atB], [c, atC]])
  const successor = async (app) => (await groupIn(app, 'Сад')).group.successor
  report.check(
    'ведущему видно, к кому перейдёт группа: к участнику на связи',
    await until(async () => [b, c].map((app) => app.profile().address).includes(await successor(a)))
  )
  await w.stop('vera')
  report.check('Вера ушла из сети — группа перейдёт к Бобу', await until(async () => (await successor(a)) === b.profile().address))
  await a.groups.leave(id, b.profile().address)
  report.check('Алиса вышла', (await stateIn(a, 'Сад')) === 'left')
  // Кто ведёт, ядро узнаёт на миг раньше, чем забывает, что группу передают
  report.check('группу ведёт Боб: новую базу завёл он', await until(async () => core(b, atB).now.admin === b.identity && (await groupIn(b, 'Сад')).group.leading))
  c = await w.start('vera')
  report.check('Вера вернулась и видит, что ведёт Боб', await until(async () => core(c, atC).now.admin === b.identity && (await together([[b, atB], [c, atC]]))))

  await w.stop('vera')
  await until(async () => (await successor(b)) === null)
  await b.groups.leave(atB)
  report.check('на связи никого: Боб не вышел, а ждёт, кому передать группу', (await groupIn(b, 'Сад')).group.leaving && (await stateIn(b, 'Сад')) === 'ready' && (await groupIn(b, 'Сад')).group.leading)
  await b.groups.stay(atB)
  report.check('передумал — ждать перестал', !(await groupIn(b, 'Сад')).group.leaving)
  await b.groups.leave(atB)
  await w.stop('bob')
  b = await w.start('bob')
  report.check('ожидание переживает перезапуск', await until(async () => ((await groupIn(b, 'Сад')) || { group: {} }).group.leaving === true))
  c = await w.start('vera')
  report.check('Вера появилась в сети — группа перешла к ней, Боб вышел', await until(async () => core(c, atC).now.admin === c.identity && (await stateIn(b, 'Сад')) === 'left'))
  report.check('ждать больше нечего', !(await groupIn(b, 'Сад')).group.leaving && (await groupIn(c, 'Сад')).group.leading)
  await c.send(atC, 'без Боба')
  report.check('Боб нового не прочтёт', (await until(() => has(c, atC, 'без Боба'))) && !(await reads(b, atB)).includes('без Боба'))
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function devices(report) {
  report.step('7. Несколько своих устройств')
  const w = await world('devices')
  const a1 = await w.start('a1')
  const b1 = await w.start('b1')
  await a1.setName('Алиса')
  await b1.setName('Боб')
  await meet(a1, b1)
  const { id } = await a1.groups.create('Семья', [b1.profile().address])
  const atB = await enter(b1, 'Семья')
  await b1.send(atB, 'раз')
  const b2 = await w.pair('b2', b1)
  report.check('группа пришла на второе устройство Боба', await until(async () => (await stateIn(b2, 'Семья')) === 'ready'), await stateIn(b2, 'Семья'))
  const atB2 = (await groupIn(b2, 'Семья')).id
  report.check('вместе с перепиской', await until(() => has(b2, atB2, 'раз')))
  await b2.send(atB2, 'со второго')
  report.check('писать с него можно, ✓✓ есть', (await until(() => has(a1, id, 'со второго'))) && (await until(() => ticks(b2, atB2, 'со второго'))))
  const a2 = await w.pair('a2', a1)
  report.check('и на второе устройство админа', await until(async () => (await stateIn(a2, 'Семья')) === 'ready' && (await groupIn(a2, 'Семья')).group.leading))
  const atA2 = (await groupIn(a2, 'Семья')).id

  report.step('8. Отзыв устройства в группе')
  const before = keyOf(a1, id)
  await b1.revokeDevice(b2.profile().device)
  report.check('Боб отозвал своё: ключ группы сменил админ', (await until(() => keyOf(a1, id) !== before)) && (await together([[a1, id], [a2, atA2], [b1, atB]])))
  await a1.send(id, 'без b2')
  report.check('отозванное нового не прочтёт', (await until(() => has(b1, atB, 'без b2'))) && !(await reads(b2, atB2)).includes('без b2'))
  const own = async () => {
    const card = (await b1.listDevices()).devices.find((one) => one.device === b2.profile().device)
    return ((card.chats.find((one) => one.group) || {}).state)
  }
  report.check('в «Моих устройствах» оно отозвано и в группе', await until(async () => (await own()) === 'revoked'), await own())

  // Отзывают устройство, которое завело нынешнюю базу и одно в ней голосует
  const creator = core(a1, id).now.origin.device === a1.profile().device ? a1 : a2
  const other = creator === a1 ? a2 : a1
  const there = creator === a1 ? id : atA2
  const here = creator === a1 ? atA2 : id
  const key = keyOf(other, here)
  await other.revokeDevice(creator.profile().device)
  report.check('админ отозвал то, что завело базу: новую завело другое', (await until(() => keyOf(other, here) !== key)) && (await together([[other, here], [b1, atB]])) && core(other, here).now.origin.device === other.profile().device)
  await b1.send(atB, 'новый порядок')
  report.check('сообщения доходят, отозванное не читает', (await until(() => ticks(b1, atB, 'новый порядок'))) && !(await reads(creator, there)).includes('новый порядок'))

  report.step('9. Решение с одного устройства видно на другом')
  const b3 = await w.pair('b3', b1)
  await until(async () => (await stateIn(b3, 'Семья')) === 'ready')
  const atB3 = (await groupIn(b3, 'Семья')).id
  await other.groups.create('Работа', [b1.profile().address])
  report.check('приглашение видят оба', await until(async () => (await stateIn(b1, 'Работа')) === 'invited' && (await stateIn(b3, 'Работа')) === 'invited'))
  await b3.groups.answer((await groupIn(b3, 'Работа')).id, true)
  report.check('согласились на одном — вступили оба', await until(async () => (await stateIn(b1, 'Работа')) === 'ready' && (await stateIn(b3, 'Работа')) === 'ready'))
  await b1.groups.leave(atB)
  report.check('вышел на одном — вышел и на другом', await until(async () => (await stateIn(b3, 'Семья')) === 'left'), await stateIn(b3, 'Семья'))
  report.check('прежняя переписка на обоих осталась', (await has(b3, atB3, 'новый порядок')) && (await has(b1, atB, 'новый порядок')))
  await until(async () => (await members(other, 'Семья')) === 'Алиса' && core(other, here).duty === null)
  await other.groups.leave(here)
  report.check('админ остался один — вышел сам, передавать некому', (await stateIn(other, 'Семья')) === 'left' && (await has(other, here, 'новый порядок')) && (await refused(() => other.send(here, 'эй'))) === 'Вы вышли из этой группы')
  const { id: empty } = await other.groups.create('Пустая', [b1.profile().address])
  await until(async () => (await stateIn(b1, 'Пустая')) === 'invited')
  await other.groups.leave(empty)
  report.check('вышел, не дождавшись ответа, — приглашение пропало', (await until(async () => (await groupIn(b1, 'Пустая')) === null)) && (await stateIn(other, 'Пустая')) === 'left')
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function apart(report) {
  report.step('10. Приглашение отозвали; админ меняет состав с двух устройств врозь')
  const w = await world('apart')
  let a1 = await w.start('a1')
  let b = await w.start('b')
  let c = await w.start('c')
  for (const [app, name] of [[a1, 'Алиса'], [b, 'Боб'], [c, 'Вера']]) await app.setName(name)
  await meet(a1, b)
  await meet(a1, c)
  const { id } = await a1.groups.create('Дом', [b.profile().address, c.profile().address])
  const atC = await enter(c, 'Дом')
  await until(async () => (await stateIn(b, 'Дом')) === 'invited')
  await a1.groups.uninvite(id, b.profile().address)
  report.check('отозванное приглашение у Боба пропало', await until(async () => (await groupIn(b, 'Дом')) === null))
  await a1.groups.invite(id, [b.profile().address])
  const atB = await enter(b, 'Дом')
  let a2 = await w.pair('a2', a1)
  await until(async () => (await stateIn(a2, 'Дом')) === 'ready')
  const atA2 = (await groupIn(a2, 'Дом')).id
  await until(async () => (await a2.listChats()).filter((one) => one.group === null && one.state === 'ready').length === 2)
  await together([[a1, id], [a2, atA2], [b, atB], [c, atC]])

  await w.stop('a2', 'b', 'c')
  await a1.groups.remove(id, b.profile().address)
  await a1.send(id, 'с первого')
  await w.stop('a1')
  a2 = await w.start('a2')
  await a2.groups.remove(atA2, c.profile().address)
  await a2.send(atA2, 'со второго')
  a1 = await w.start('a1')
  report.check('с одного исключили Боба, с другого Веру: в итоге нет обоих', (await together([[a1, id], [a2, atA2]])) && (await until(async () => (await members(a1, 'Дом')) === 'Алиса' && (await members(a2, 'Дом')) === 'Алиса')), (await members(a1, 'Дом')) + ' и ' + (await members(a2, 'Дом')))
  report.check('и ни одно сообщение не потерялось', await until(async () => (await has(a1, id, 'со второго')) && (await has(a2, atA2, 'с первого'))))
  b = await w.start('b')
  c = await w.start('c')
  report.check('оба узнали, что их исключили', await until(async () => (await stateIn(b, 'Дом')) === 'removed' && (await stateIn(c, 'Дом')) === 'removed'), (await stateIn(b, 'Дом')) + ' и ' + (await stateIn(c, 'Дом')))
  await a1.send(id, 'для своих')
  await until(() => has(a2, atA2, 'для своих'))
  report.check('нового не прочтёт ни один', !(await reads(b, atB)).includes('для своих') && !(await reads(c, atC)).includes('для своих'))

  report.step('11. Выдуманная база')
  await a1.groups.invite(id, [b.profile().address])
  await until(async () => (await stateIn(b, 'Дом')) === 'invited')
  await b.groups.answer(atB, true)
  await until(async () => (await stateIn(b, 'Дом')) === 'ready')
  await together([[a1, id], [a2, atA2], [b, atB]])
  const key = keyOf(a1, id)
  // Своя сборка участника могла бы завести базу от имени группы: остальные обязаны её отвергнуть
  const evil = core(b, atB)
  const forged = { key: chat.hex(crypto.randomBytes(32)), encryptionKey: chat.hex(crypto.randomBytes(32)) }
  for (const link of b.handover.met()) if (link.key === evil.gid) link.say({ type: 'keys', bases: [...evil.keys(2), forged] })
  await h.sleep(3000)
  report.check('базу, которую выдумал участник, остальные не приняли', keyOf(a1, id) === key && keyOf(a2, atA2) === key)
  const started = Date.now()
  await a1.send(id, 'всё по-прежнему')
  report.check('и писать это не мешает', await until(() => has(a2, atA2, 'всё по-прежнему')), Date.now() - started + ' мс')
  await w.end()
}

module.exports = async function groupchatCheck(report) {
  judge(report)
  await base(report)
  await life(report)
  await leaving(report)
  await departing(report)
  await devices(report)
  await apart(report)
}
