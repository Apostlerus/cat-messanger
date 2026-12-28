// Проверка «Подделки по сети».
//
// Ядра приложения (core/messenger.js) в одном процессе, соединённые через Hyperswarm с местными узлами DHT. Один из
// участников — переделанный Kot: он пишет в свои журналы и говорит по каналам то, чего обычный Kot не делает. Каждая
// часть — одна атака, найденная при проверке безопасности 0.24.2. Здесь проверяется, что она не удаётся:
//   1. чат, который завела Мэллори, не выдаётся за чат с Верой;
//   2. база Мэллори не вливается в настоящий чат Боба с Верой;
//   3. записи Боба из одного чата не переносятся в другой с тем же ключом шифрования;
//   4. исключённый прежний ведущий не добавляет в группу своего человека через старую базу;
//   5. прежний ведущий, оставшийся участником, не забирает группу у нынешнего;
//   6. посторонний на общей теме выпусков не узнаёт, кто с кем переписывается;
//   7. посторонний на теме чата, который повторяет открытые ему каналы, тоже ничего не узнаёт;
//   8–9. устройство, которое подключило уже отозванное, не читает новую переписку и не уводит собеседника в свою базу.
const b4a = require('b4a')
const crypto = require('hypercore-crypto')
const c = require('compact-encoding')
const Hyperswarm = require('hyperswarm')
const Protomux = require('protomux')
const chat = require('../core/chat')
const model = require('../core/groupbase')
const rules = require('../core/groupline')
const base = require('../core/base')
const identity = require('../core/identity')
const { encodeInvite } = require('../core/codec')
const h = require('./helpers')

const until = (condition, timeout = 40000) => h.until(condition, timeout)
const chatWith = async (app, other) => (await app.listChats()).find((c) => c.peer === other.profile().address) || null
const groupIn = async (app, title) => (await app.listChats()).find((c) => c.group !== null && c.group.title === title) || null
const people = async (app, title) => {
  const group = await groupIn(app, title)
  return group === null ? [] : group.group.people.filter((p) => p.member).map((p) => p.address)
}
const texts = async (app, id) => (await app.readFeed(id)).entries.filter((m) => m.event === null).map((m) => m.text)
// Всё, что лежит в базах чата, в том числе то, чего лента не показывает
async function stored(app, id) {
  const out = []
  for (const part of app.chats.get(id).parts.values()) for (const m of await chat.messages(part.base)) out.push(m.text)
  return out
}

async function meet(a, b) {
  const { id, invite } = await a.createChat(b.profile().address)
  const there = (await b.acceptInvite(invite)).id
  await until(async () => ((await chatWith(b, a)) || {}).state === 'ready' && (await chatWith(a, b)).peerJoined)
  return [id, there]
}

async function enter(app, title) {
  await until(async () => ((await groupIn(app, title)) || {}).state === 'invited')
  const { id } = await groupIn(app, title)
  await app.groups.answer(id, true)
  await until(async () => ((await groupIn(app, title)) || {}).state === 'ready')
  return id
}

// Двое, у кого ключ личности меньше, и кто больше: при равных правах выигрывает меньший
async function ordered(w, one, two) {
  const x = await w.start(one)
  const y = await w.start(two)
  return x.identity < y.identity ? [x, y] : [y, x]
}

// -------------------------------------------------------------------------
async function impersonate(report) {
  report.step('1. Мэллори заводит чат с Бобом и вписывает в участники Веру, с которой Боб уже знаком')
  const w = await h.world('attacks-name')
  const b = await w.start('bob')
  const [m, v] = await ordered(w, 'm', 'v')
  const [real] = await meet(b, v)
  const { id, invite } = await m.createChat(b.profile().address)
  await m.chats.get(id).now.base.append(chat.ops.addMember(b4a.from(v.identity, 'hex')))
  await h.sleep(500)
  await b.acceptInvite(invite)
  await until(async () => (await b.listChats()).length === 2 && (await b.listChats()).every((c) => c.state === 'ready'))
  await m.send(id, 'Привет, это Вера')
  let fake = null
  await until(async () => {
    for (const c of await b.listChats()) if ((await texts(b, c.id)).includes('Привет, это Вера')) fake = c
    return fake !== null
  })
  report.check('собеседник в этом чате у Боба — Мэллори, а не Вера', fake !== null && fake.peer === m.profile().address)
  report.check('чат с Верой у Боба по-прежнему один, настоящий', (await b.listChats()).filter((c) => c.peer === v.profile().address).map((c) => c.id).join() === real)
  report.check('«написать Вере» открывает настоящий чат', (await b.createChat(v.profile().address)).id === real)
  await w.end()
}

// -------------------------------------------------------------------------
async function merge(report) {
  report.step('2. Первая запись чата Мэллори говорит, что он продолжает настоящий чат Боба с Верой')
  const w = await h.world('attacks-merge')
  const b = await w.start('bob')
  const [m, v] = await ordered(w, 'm', 'v')
  const [, real] = await meet(v, b)
  await b.send(real, 'до подделки')
  const realKey = [...b.chats.get(real).parts.keys()][0]
  const init = chat.ops.init
  chat.ops.init = (one, device) => chat.ops.next(one, device, { after: [realKey], from: [], gone: [], at: Date.now() })
  let made
  try {
    made = await m.createChat(b.profile().address)
  } finally {
    chat.ops.init = init
  }
  await m.chats.get(made.id).now.base.append(chat.ops.addMember(b4a.from(v.identity, 'hex')))
  await h.sleep(500)
  await b.acceptInvite(made.invite)
  const forged = [...m.chats.get(made.id).parts.keys()][0]
  await until(async () => (await b.listChats()).length === 2, 20000)
  await h.sleep(3000)
  report.check('база Мэллори в настоящий чат не вошла', !b.chats.get(real).parts.has(forged) && b.chats.get(real).now.key === realKey)
  await b.send(real, 'Вера, это секрет')
  await until(async () => (await texts(v, (await chatWith(v, b)).id)).includes('Вера, это секрет'))
  await h.sleep(2000)
  report.check('написанное Вере Мэллори не читает', !(await stored(m, made.id)).includes('Вера, это секрет'))
  report.check('и прежней переписки не видит', !(await stored(m, made.id)).includes('до подделки'))
  await w.end()
}

// -------------------------------------------------------------------------
async function replay(report) {
  report.step('3. Мэллори заводит второй чат с тем же ключом шифрования и подсказывает туда журнал Боба')
  const root = h.tmpRoot('attacks-replay')
  const [M, B, V] = [await h.newPerson(), await h.newPerson(), await h.newPerson()]
  const encryptionKey = crypto.randomBytes(32)
  const sm = await h.makeStore(root, 'm')
  const sb = await h.makeStore(root, 'b')
  const sv = await h.makeStore(root, 'v')
  h.link(sm, sb)
  h.link(sm, sv)
  const one = await chat.openChat(sm.namespace('one'), { encryptionKey, ackInterval: 100 })
  await one.append([chat.ops.init(one, M.device), chat.ops.addMember(B.identityPublicKey)])
  const atB = await chat.openChat(sb.namespace('one'), { key: one.key, encryptionKey, ackInterval: 100 })
  await h.until(async () => {
    await atB.update()
    return (await chat.members(atB)).length === 2
  })
  await chat.join(atB, B.device)
  const wake = () => one.hintWakeup([{ key: atB.local.key, length: atB.local.length }])
  await h.until(async () => {
    wake()
    await one.update()
    await atB.update()
    return atB.writable && (await chat.devices(one)).length === 2
  })
  await atB.append(chat.ops.msg('Вера мне надоела', 1))
  await h.until(async () => {
    wake()
    await one.update()
    return (await chat.messages(one)).length === 1
  })
  const log = { key: atB.local.key, length: atB.local.length }
  const two = await chat.openChat(sm.namespace('two'), { encryptionKey, ackInterval: 100 })
  await two.append([chat.ops.init(two, M.device), chat.ops.addMember(B.identityPublicKey), chat.ops.addMember(V.identityPublicKey)])
  const atV = await chat.openChat(sv.namespace('two'), { key: two.key, encryptionKey, ackInterval: 100 })
  two.hintWakeup([log])
  atV.hintWakeup([log])
  let seen = []
  for (let i = 0; i < 10 && seen.length === 0; i++) {
    await h.sleep(1000)
    await atV.update().catch(() => {})
    seen = await chat.messages(atV)
  }
  report.check('слова Боба из чата с Мэллори в её чате с Верой не появляются', seen.length === 0 && (await chat.devices(atV)).length === 1, JSON.stringify(seen.map((m) => m.text)))
  await h.cleanup(root, [atV, two, atB, one, sm, sb, sv])
}

// -------------------------------------------------------------------------
async function intruder(report) {
  report.step('4. Алиса передала группу Бобу, её исключили, а она пишет в старую базу группы')
  const w = await h.world('attacks-intruder', { rekeyWait: 1000 })
  const [a, b, c] = [await w.start('a'), await w.start('b'), await w.start('c')]
  await meet(a, b)
  await meet(a, c)
  const { id } = await a.groups.create('Дача', [b.profile().address, c.profile().address])
  const atB = await enter(b, 'Дача')
  const atC = await enter(c, 'Дача')
  await until(async () => (await people(a, 'Дача')).length === 3)
  await a.groups.hand(id, b.profile().address)
  await until(() => b.chats.get(atB).now.admin === b.identity && b.chats.get(atB).duty === null)
  const group = a.chats.get(id)
  const old = { key: group.gid, encryptionKey: group.parts.get(group.gid).encryptionKey }
  await b.groups.remove(atB, a.profile().address)
  await until(() => !b.chats.get(atB).now.people.some((p) => p.key === a.identity) && b.chats.get(atB).duty === null)
  await b.send(atB, 'Алису исключили, секрет')
  await until(async () => (await texts(c, atC)).includes('Алису исключили, секрет'))
  await h.sleep(2000)
  report.check('исключённая новой переписки не видит', !(await stored(a, id)).includes('Алису исключили, секрет'))

  const x = await w.start('x')
  await group.parts.get(group.gid).base.append(model.ops.addMember(x.identity, Date.now(), true))
  const added = await until(() => b.chats.get(atB).now.people.some((p) => p.key === x.identity), 15000)
  report.check('Боб постороннего в нынешнюю базу не добавил', !added)
  // Посторонний со старым ключом, который ему дала Алиса
  const record = { gid: old.key, id: '00112233aabbccdd', createdAt: Date.now(), encryptionKey: null, state: 'yes', stamp: 'a'.repeat(32), at: Date.now(), stamps: [], by: a.identity, title: 'Дача', clear: null, invites: {} }
  await x.groups._locked(() => x.groups._change(record, {}))
  await x.groups._receive(x.groups.get(old.key), [old], { by: a.identity })
  await b.send(atB, 'ещё секрет')
  const reads = await until(async () => (await texts(x, record.id).catch(() => [])).some((t) => /секрет/.test(t)), 15000)
  report.check('посторонний со старым ключом не читает ни прежний секрет, ни новый', !reads)
  report.check('состав группы у Боба и Веры прежний', (await people(b, 'Дача')).length === 2 && (await people(c, 'Дача')).length === 2)
  await w.end()
}

// -------------------------------------------------------------------------
async function seize(report) {
  report.step('5. Алиса передала группу Бобу и осталась участницей, а потом заводит базу «в продолжение» своей')
  const w = await h.world('attacks-seize', { rekeyWait: 1000 })
  const [a, b, c] = [await w.start('a'), await w.start('b'), await w.start('c')]
  await meet(a, b)
  await meet(a, c)
  const { id } = await a.groups.create('Дача', [b.profile().address, c.profile().address])
  const atB = await enter(b, 'Дача')
  const atC = await enter(c, 'Дача')
  await until(async () => (await people(a, 'Дача')).length === 3)
  await a.groups.hand(id, b.profile().address)
  const settled = () => [[a, id], [b, atB], [c, atC]].every(([app, at]) => app.chats.get(at).now.admin === b.identity && app.chats.get(at).duty === null && app.chats.get(at).now.base.writable)
  await until(settled)
  report.check('ведёт группу Боб', c.chats.get(atC).now.admin === b.identity)
  const group = a.chats.get(id)
  const mine = new Set(group.parts.values())
  const latest = rules.latest
  // Переделанный Kot: новая база продолжает ту, которую вела она сама, и исключает Боба
  rules.latest = (list) => (list.length > 0 && list.every((p) => mine.has(p)) ? list.filter((p) => p.key === group.gid) : latest(list))
  Object.defineProperty(group, 'duty', { configurable: true, get: () => ({ rekey: true, lead: a.identity, add: [], outs: [{ id: 'f'.repeat(64) + ':1', identity: b.identity, here: true }] }), set() {} })
  try {
    await group._locked(() => group._rekey()).catch(() => {})
  } finally {
    rules.latest = latest
    Object.defineProperty(group, 'duty', { configurable: true, writable: true, value: null })
  }
  await group.refresh()
  group.review()
  const won = await until(() => c.chats.get(atC).now.admin === a.identity, 15000)
  report.check('для Веры группу по-прежнему ведёт Боб, и он в составе', !won && c.chats.get(atC).now.admin === b.identity && c.chats.get(atC).now.people.some((p) => p.key === b.identity))
  await w.end()
}

// -------------------------------------------------------------------------
async function topics(report) {
  report.step('6. Посторонний объявил себя на общей теме выпусков Kot')
  const key = crypto.keyPair().publicKey
  const w = await h.world('attacks-topics', { update: { key: b4a.toString(key, 'hex'), version: '0.1.0', root: h.tmpRoot('attacks-app'), electron: '45.8.2' } })
  const spy = new Hyperswarm({ bootstrap: w.bootstrap })
  const seen = new Map()
  spy.on('connection', (connection, info) => {
    connection.on('error', () => {})
    const list = new Set()
    seen.set(b4a.toString(info.publicKey, 'hex'), list)
    const mux = Protomux.from(connection)
    for (const protocol of ['hypercore/alpha', 'wakeup']) mux.pair({ protocol, id: null }, (id) => list.add(b4a.toString(id, 'hex')))
  })
  await spy.join(crypto.discoveryKey(key), { server: true, client: false }).flushed()
  const [a, b] = [await w.start('a'), await w.start('b')]
  const [id] = await meet(a, b)
  await until(() => seen.size >= 2, 30000)
  await h.sleep(3000)
  const topic = b4a.toString(a.chats.get(id).now.base.discoveryKey, 'hex')
  const all = [...seen.values()].flatMap((list) => [...list])
  const releases = new Set([...a.updates.shared, ...b.updates.shared].map((core) => b4a.toString(core.discoveryKey, 'hex')))
  report.check('к постороннему подключились оба', seen.size >= 2)
  report.check('темы их чата он не видит', !all.includes(topic))
  report.check('ничего, кроме журналов выпусков, ему не назвали', all.every((one) => releases.has(one)), all.length + ' каналов')
  await spy.destroy()
  await w.end()
}

// Тему чата видят узлы DHT. Посторонний объявляет себя на ней и подключается к участникам чата. Каналы kot/chats
// и kot/devices Kot открывает первым, называя их имена; посторонний называет те же имена в ответ. До 0.24.2 этого
// хватало, чтобы Kot счёл его знакомым и назвал ему все свои журналы
async function echo(report) {
  report.step('7. Посторонний объявил себя на теме чата и повторяет каналы, которые ему открывают')
  const w = await h.world('attacks-echo')
  const [a, b] = [await w.start('a'), await w.start('b')]
  const [id] = await meet(a, b)
  const spy = new Hyperswarm({ bootstrap: w.bootstrap })
  const named = [] // журналы, которые ему назвали
  const echoed = [] // каналы, которые он повторил
  spy.on('connection', (connection) => {
    connection.on('error', () => {})
    const mux = Protomux.from(connection)
    for (const protocol of ['hypercore/alpha', 'wakeup']) mux.pair({ protocol, id: null }, () => named.push(protocol))
    for (const protocol of ['kot/chats', 'kot/devices']) {
      mux.pair({ protocol, id: null }, (id) => {
        const channel = mux.createChannel({ protocol, id, messages: [{ encoding: c.string, onmessage() {} }] })
        if (channel === null) return
        channel.open()
        echoed.push(protocol)
      })
    }
  })
  await spy.join(a.chats.get(id).now.base.discoveryKey, { server: true, client: true }).flushed()
  await until(() => echoed.length > 0, 30000)
  await h.sleep(3000)
  report.check('к нему подключились и открыли каналы чатов, а он их повторил', echoed.length > 0, echoed.length + ' каналов')
  report.check('журналов ему так и не назвали', named.length === 0, named.join(', '))
  await spy.destroy()
  await w.end()
}

// -------------------------------------------------------------------------
// Вор: устройство a2 Алисы отозвали, а переделанный Kot на нём подключает новое устройство t. Справка о времени
// ничего не знает, поэтому t выглядит устройством Алисы и входит в прежнюю базу чата: её ключ у a2 был
async function thief(w, a2) {
  const pending = identity.createPairing()
  const { key, encryptionKey } = a2.keyring.record
  w.secrets.t = identity.finishPairing(pending, identity.attestPairing(a2.device, identity.pairingRequest(pending), { key: b4a.from(key, 'hex'), encryptionKey: b4a.from(encryptionKey, 'hex'), renewed: a2.snapshot.version !== 1 }))
  const t = await w.start('t')
  // Переделанный Kot своего отзыва не замечает, когда ему это выгодно. Пока устройство Алисы в сети, вор только
  // читает: войди он в чат при нём, оно бы его сразу отозвало (core/conversation.js, _revoke)
  let hiding = false
  Object.defineProperty(t, 'revoked', { get: () => (hiding ? 'done' : null), set() {} })
  t.hide = (on) => {
    hiding = on
  }
  return t
}

// Своя «следующая» база вора с ключом меньше нынешней: обычно её выбрали бы. Ключи случайные: чаще хватает нескольких
// попыток, но если нынешний сам очень мал, их нужны сотни
async function forgedNext(t, old, smaller, peer) {
  for (let i = 0; i < 4000; i++) {
    const encryptionKey = crypto.randomBytes(32)
    const next = await chat.openChat(t.store.namespace('forge-' + i), { encryptionKey, ackInterval: 100, wakeup: t.wakeup })
    if (b4a.toString(next.key, 'hex') > smaller) {
      await next.close()
      continue
    }
    await next.append([chat.ops.next(next, t.device, { after: [old], from: [{ key: old, count: 1 }], gone: [], at: Date.now() }), chat.ops.addMember(peer.identityPublicKey)])
    t.swarm.join(next.discoveryKey, { server: true, client: true })
    return { key: b4a.toString(next.key, 'hex'), encryptionKey: b4a.toString(encryptionKey, 'hex') }
  }
  throw new Error('не вышло завести базу с меньшим ключом')
}

async function late(report, { bobAway }) {
  report.step(
    bobAway
      ? '9. То же, но Боб узнаёт об отзыве от самого вора: нового ключа от Алисы у него ещё нет'
      : '8. Отозванное устройство Алисы подключает новое, оно входит в прежнюю базу чата и заводит свою «следующую»'
  )
  const w = await h.world(bobAway ? 'attacks-late-away' : 'attacks-late', { rekeyWait: 3000 })
  const a1 = await w.start('a1')
  let b = await w.start('b1')
  const [id, atB] = await meet(a1, b)
  const a2 = await w.pair('a2', a1)
  await until(async () => ((await chatWith(a2, b)) || {}).state === 'ready')
  const id2 = (await chatWith(a2, b)).id
  await a1.send(id, 'до отзыва')
  await until(async () => (await texts(b, atB)).includes('до отзыва') && (await texts(a2, id2)).includes('до отзыва'))
  const old = a2.chats.get(id2).now
  const O = { key: old.base.key, encryptionKey: b4a.from(old.encryptionKey, 'hex') }
  const oldKey = b4a.toString(O.key, 'hex')
  if (bobAway) await w.stop('b1')
  await a1.revokeDevice(a2.profile().device)
  await until(() => a1.chats.get(id).now.key !== oldKey)
  await until(() => a2.profile().revoked !== null)
  if (!bobAway) await until(() => b.chats.get(atB).now.key === a1.chats.get(id).now.key && b.chats.get(atB).now.base.writable)
  const honest = a1.chats.get(id).now.key

  const t = await thief(w, a2)
  await w.stop('a2')
  const tid = (await t.acceptInvite(encodeInvite(O))).id
  t.hide(true)
  const tPart = () => (t.chats.has(tid) ? t.chats.get(tid).parts.get(oldKey) : undefined)
  // Прежнюю базу вор читает, пока устройство Алисы в сети: так у него оказывается и запись об отзыве
  const revokedSeen = await until(async () => tPart() !== undefined && (await base.devices(tPart().base)).some((d) => d.device === a2.profile().device && d.revoked))
  report.check('у вора есть прежняя база с записью об отзыве', revokedSeen)
  await w.stop('a1')
  t.hide(false)
  if (!tPart().base.writable) await base.join(tPart().base, t.device)
  report.check('вор вошёл в прежнюю базу, пока Алисы нет', await until(() => tPart().base.writable, 30000))
  await tPart().base.append(chat.ops.msg('от вора после отзыва', Date.now()))
  if (bobAway) b = await w.start('b1')
  const bc = b.chats.get(atB)
  await until(() => bc.parts.get(oldKey).devices.some((d) => d.device === t.profile().device), 30000)
  await until(() => bc.intruders.has(t.profile().device), 10000)
  report.check('Боб видит вора в прежней базе и считает его чужаком', bc.intruders.has(t.profile().device) && bc.lost.has(t.profile().device))
  if (bobAway) {
    const moved = await until(() => bc.now.key !== oldKey && bc.now.base.writable, 30000)
    report.check('Боб сам сменил ключ: прежний знает вор', moved)
  }
  const fake = await forgedNext(t, oldKey, bc.now.key, b)
  const links = w.links(t, b, oldKey)
  report.check('вор говорит с Бобом напрямую и называет ему свою базу', links.length > 0)
  for (const link of links) link.say({ type: 'keys', bases: [fake] })
  await h.sleep(5000)
  report.check('база вора нынешней у Боба не стала', bc.now.key !== fake.key)
  report.check('запись вора у Боба не видна', !(await texts(b, atB)).includes('от вора после отзыва'))
  await b.send(atB, 'секрет для Алисы')
  await h.sleep(5000)
  report.check('вор секрета не прочёл', !(await stored(t, tid)).includes('секрет для Алисы'))
  const back = await w.start('a1')
  report.check('Алиса вернулась и секрет получила', await until(async () => (await texts(back, id)).includes('секрет для Алисы'), 40000))
  report.check('Боб и Алиса пишут в одну базу', await until(() => back.chats.get(id).now.key === bc.now.key, 30000), bobAway ? '' : honest.slice(0, 8))
  report.check('вор так и не прочёл', !(await stored(t, tid)).includes('секрет для Алисы'))
  await w.end()
}

module.exports = async function attacksCheck(report) {
  await impersonate(report)
  await merge(report)
  await replay(report)
  await intruder(report)
  await seize(report)
  await topics(report)
  await echo(report)
  await late(report, { bobAway: false })
  await late(report, { bobAway: true })
}
