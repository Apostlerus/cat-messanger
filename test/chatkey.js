// Проверка «Смена ключа чата».
//
// Ключ чата меняется сам при отзыве устройства и по кнопке «Сменить ключ»: у чата появляется новая база с новым
// ключом (core/conversation.js), а в окне это по-прежнему один чат. Проверяется, что новое читают только те,
// кому положено, что ни одно сообщение не теряется, в каком бы порядке устройства ни встречались, и что все
// приходят к одной и той же базе.
//
// Первая часть — правила без сети (core/lineage.js). Остальное — ядра приложения через Hyperswarm: у Алисы
// несколько устройств (a1, a2, …), у Боба тоже (b1, b2). «Не было в сети» здесь значит «выключено».
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const chat = require('../core/chat')
const account = require('../core/account')
const { nudge } = require('../core/base')
const lineage = require('../core/lineage')
const { encodeInvite } = require('../core/codec')
const h = require('./helpers')

const WAIT = 40000

// Своей смены ключа устройства, которые не отзывали, ждут недолго: иначе проверка длилась бы минуты
const world = (name, opts) => h.world('chatkey-' + name, { rekeyWait: 3000, ...opts })

const part = (app, id) => app.chats.get(id).now
const keyOf = (app, id) => part(app, id).key
const bases = (app, id) => app.chats.get(id).attached.length
const texts = async (app, id) => (await app.readFeed(id)).entries.map((m) => (m.mine ? 'я: ' : 'он: ') + m.text)
const said = async (app, id) => (await app.readFeed(id)).entries.map((m) => m.text).join('|')
const chatWith = async (app, other) => (await app.listChats()).find((c) => c.peer === other.profile().address) || null
const stateIn = async (app, device, id) => ((await app.listDevices()).devices.find((d) => d.device === device).chats.find((c) => c.id === id) || {}).state
const until = (fn) => h.until(fn, WAIT)
const refused = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return err.message
  }
}
// Всё, что устройство может прочесть в этом чате, из всех баз, ключи которых у него есть, мимо ленты
async function reads(app, id) {
  const out = []
  for (const { base } of app.chats.get(id).parts.values()) for (const m of await chat.messages(base)) out.push(m.text)
  return out
}
// Пришли ли все к одной базе, и принято ли в ней каждое устройство
const together = (list) => until(() => list.every(([app, id]) => keyOf(app, id) === keyOf(...list[0]) && part(app, id).base.writable && !app.chats.get(id).moving))

// Знакомит двоих: один создаёт чат, другой принимает приглашение. Возвращает [id у первого, id у второго]
async function meet(a, b) {
  const { id, invite } = await a.createChat(b.profile().address)
  const there = (await b.acceptInvite(invite)).id
  await until(async () => ((await chatWith(b, a)) || {}).state === 'ready' && (await chatWith(a, b)).peerJoined)
  return [id, there]
}
// Чат этого же человека на другом его устройстве: ждёт, пока он придёт и устройство в него войдёт
async function same(app, peer) {
  await until(async () => ((await chatWith(app, peer)) || {}).state === 'ready')
  return (await chatWith(app, peer)).id
}

// -------------------------------------------------------------------------
function rules(report) {
  report.step('1. Правила: какая база нынешняя, кто отозван, кому отдать ключ')
  const me = 'я'
  const him = 'он'
  // База для правил: с чего началась и кто в ней. devices: [устройство, личность, отозвано]
  const base = (key, by, after, { from = after.slice(-1), gone = [], devices = [], chain = by && [by[0]] } = {}) => ({
    key,
    origin: by === null ? null : { device: by[0], identity: by[1], chain, after, from: from.map((k) => ({ key: k, count: 0 })), gone },
    devices: devices.map(([device, identity, revoked = false]) => ({ device, identity, revoked }))
  })
  const all = [['a1', me], ['a2', me], ['b1', him]]
  const gone = (device, identity, logs = {}) => ({ device, identity, logs })
  const name = (list, own = new Set()) => lineage.current(list, lineage.revokedIn(list, own)).key
  const k1 = base('k1', ['a1', me], [], { devices: all })

  const k2 = base('k2', ['a1', me], ['k1'], { devices: [['a1', me]] })
  const k3 = base('k3', ['b1', him], ['k1', 'k2'], { devices: [['b1', him]] })
  report.check('из цепочки баз нынешняя — последняя, в каком бы порядке о них ни узнали', name([k1, k2, k3]) === 'k3' && name([k3, k1, k2]) === 'k3' && name([k2, k1]) === 'k2')
  report.check('база, промежуточной для которой здесь нет, всё равно последняя', name([k1, k3]) === 'k3')

  const x = base('x', ['a1', me], ['k1'], { devices: [['a1', me]] })
  const y = base('y', ['b1', him], ['k1'], { devices: [['b1', him]] })
  report.check('сменили оба разом: верна та, у которой ключ меньше', name([k1, y, x]) === 'x' && name([x, k1, y]) === 'x')
  const z = base('z', ['a1', me], ['k1', 'x', 'y'], { from: ['x', 'y'], devices: [['a1', me]] })
  report.check('следующая смена сводит обе', name([y, x, z, k1]) === 'z')

  const w = base('a', ['a2', me], ['k1'], { devices: [['a2', me]] })
  report.check('базе отозванного не достаётся, даже если её ключ меньше', name([k1, w, x]) === 'a' && name([k1, w, x], new Set(['a2'])) === 'x')
  const told = base('x', ['a1', me], ['k1'], { gone: [gone('a2', me)], devices: [['a1', me]] })
  report.check('собеседнику об отзыве хватает слов самого владельца в новой базе', name([k1, w, told]) === 'x')
  const lie = base('a', ['a2', me], ['k1'], { gone: [gone('a1', me), gone('b1', him)], devices: [['a2', me]] })
  const seen = [k1, lie, told]
  report.check(
    'о чужих устройствах отозванного не слушают, а о своих слушают, только пока не знают, что оно отозвано',
    !lineage.revokedIn(seen).has('b1') && lineage.revokedIn([base('k1', ['a1', me], [], { devices: [['a1', me], ['a2', me, true], ['b1', him]] }), lie]).has('a1') === false
  )
  const thief = base('a', ['t', me], ['k1'], { chain: ['a2', 't'], devices: [['t', me]] })
  report.check('базе устройства, которое подключило отозванное, тоже', name([k1, thief, x], new Set(['a2'])) === 'x')
  const kept = base('k1', ['a1', me], [], { devices: [...all, ['t', me]] })
  report.check('а если это устройство в чате уже приняли и не отзывали, верят', name([kept, thief, x], new Set(['a2'])) === 'a')

  // Кто знает ключ
  const leak = (list, known = {}) => [...lineage.leakedTo(lineage.current(list, new Set(['a2'])), list, { me, gone: new Set(['a2']), known: (key) => known[key] || [] })].join()
  report.check('ключ знает отозванное, если оно принято в базу или читало прежнюю личную', leak([k1]) === 'a2' && leak([base('k1', ['a1', me], [])], { k1: ['a2'] }) === 'a2')
  report.check('после смены на своём устройстве — уже нет', leak([k1, x]) === '')
  report.check('собеседник сменил ключ, не зная об отзыве: отозванное могло его получить', leak([k1, y]) === 'a2')
  const aware = base('y', ['b1', him], ['k1'], { gone: [gone('a2', me)], devices: [['b1', him]] })
  report.check('а если знал — не могло', leak([k1, aware]) === '')

  // Кому отдают
  const peer = { identity: him, device: 'b1', chain: ['b1'] }
  const own = { identity: me, device: 'a3', chain: ['a1', 'a3'] }
  const give = (b, list, who, off = []) => lineage.entitled(b, list, who, lineage.revokedIn(list, new Set(off)))
  report.check('ключ отдают устройству собеседника, принятому в прежней базе', give(x, [k1, x], peer))
  report.check('и тому, что принято в следующей: ему нужна прежняя переписка', give(k1, [base('k1', ['a1', me], [], { devices: [['a1', me]] }), base('x', ['a1', me], ['k1'], { devices: [['a1', me], ['b1', him]] })], peer))
  report.check('отозванному не отдают', !give(x, [k1, x], peer, ['b1']))
  report.check('незнакомому, хотя бы и с верной справкой, тоже', !give(x, [k1, x], { identity: him, device: 'b9', chain: ['b9'] }))
  report.check('базу, созданную самим собеседником, другим его устройствам не отдают: это его дело', !give(y, [k1, y], { identity: him, device: 'b2', chain: ['b1', 'b2'] }) && !give(x, [k1, x], own))
  const cuts = lineage.cutsOf([k1, base('x', ['a1', me], ['k1'], { gone: [gone('a2', me, { log: 7 }), gone('b1', him, { his: 1 })], devices: [['a1', me]] })], new Set(['a2']))
  report.check('записи отозванного считаются до смены ключа, а чужое так не обрезать', cuts.get('log') === 7 && !cuts.has('his'))

  // Вор: у Алисы (он) отозвали a2, а a2 успело подключить устройство t. Смотрим глазами Боба (я).
  // Устройство в базе: [устройство, личность, место записи в виде, отозвано]
  const at = (key, by, after, devices) => ({
    key,
    origin: by === null ? null : { device: by, identity: him, chain: [by], after, from: after.map((k) => ({ key: k, count: 0 })), gone: [] },
    devices: devices.map(([device, identity, seq, revoked = false]) => ({ device, identity, seq, revoked, key: 'log-' + device }))
  })
  const chains = { a1: ['a1'], a2: ['a1', 'a2'], t: ['a1', 'a2', 't'], t2: ['a1', 'a2', 't', 't2'], b1: ['b1'], l: ['a1', 'a2', 'l'] }
  const chainOf = (d) => (d.device in chains ? chains[d.device] : null)
  const sift = (list) => [...lineage.sift(list, chainOf, me)].sort().join()
  const before = at('k1', 'a1', [], [['a1', him, 1], ['b1', me, 2], ['t', him, 5], ['a2', him, 10, true]])
  report.check('устройство, которое отозванное подключило до отзыва, в чате своё: окно до отзыва неизбежно', sift([before]) === '' && lineage.accepted(before, 't'))
  const after = at('k1', 'a1', [], [['a1', him, 1], ['b1', me, 2], ['a2', him, 10, true], ['t', him, 12]])
  report.check('а вошедшее после отзыва — чужак: его вход не в счёт', sift([after]) === 't' && !lineage.accepted(after, 't'))
  const two = at('k1', 'a1', [], [['a1', him, 1], ['b1', me, 2], ['a2', him, 10, true], ['t', him, 12], ['t2', him, 13]])
  report.check('и то, что подключил уже чужак', sift([two]) === 't,t2')
  const theirs = at('x', 't', ['k1'], [['t', him, 1], ['t2', him, 2], ['b1', me, 3]])
  report.check('база, которую завёл чужак, за него не ручается, и двое чужаков друг за друга тоже', sift([after, theirs]) === 't,t2' && !lineage.accepted(theirs, 't2'))
  const intruders = lineage.sift([after, theirs], chainOf, me)
  report.check('такая база нынешней не становится, хотя продолжает настоящую', lineage.current([after, theirs], lineage.revokedIn([after, theirs], new Set(), intruders), intruders).key === 'k1')
  report.check('его записи не показываются вовсе', lineage.logsOf([after, theirs], intruders).has('log-t') && !lineage.cutsOf([after, theirs], new Set()).has('log-t'))
  const framed = at('k1', 'a1', [], [['a1', him, 15, true], ['b1', me, 2], ['a2', him, 10, true], ['t', him, 12]])
  lineage.sift([framed], chainOf, me)
  const framedOut = lineage.revokedIn([framed], new Set(), lineage.sift([framed], chainOf, me))
  report.check('отзыв, который мог записать чужак, не в силе, а тот, из-за которого он чужак, в силе', !framedOut.has('a1') && framedOut.has('a2') && framedOut.has('t'))
  const unknown = at('k1', 'a1', [], [['a1', him, 1], ['b1', me, 2], ['a2', him, 10, true], ['u', him, 12], ['v', him, 8]])
  report.check('через кого подключено, неизвестно: поздно всё, что вошло после любого отзыва того же человека', sift([unknown]) === 'u')
  const mine = at('k1', 'a1', [], [['a1', him, 1], ['b1', me, 2], ['a2', him, 10, true], ['b9', me, 12]])
  report.check('свои устройства так не судят: о них знает личная база', sift([mine]) === '')

  // Порядок есть только внутри базы. Старая база k0, в которую a2 не входило, но ключ которой знало
  const k0 = at('k0', 'a1', [], [['a1', him, 1], ['b1', me, 2], ['t', him, 20]])
  const k1b = at('k1', 'a1', ['k0'], [['a1', him, 1], ['b1', me, 2], ['a2', him, 10, true]])
  report.check('вход в старую базу, где отозванного не было, чужака не оправдывает', sift([k0, k1b]) === 't')
  const k0i = lineage.sift([k0, k1b], chainOf, me)
  const k0t = { ...at('kt', 't', ['k1'], [['t', him, 1], ['b1', me, 2]]) }
  report.check('и его база нынешней не становится', lineage.current([k0, k1b, k0t], lineage.revokedIn([k0, k1b, k0t], new Set(), k0i), k0i).key === 'k1')
  const k2g = at('k2', 'a1', ['k1'], [['a1', him, 1], ['b1', me, 2], ['l', him, 3]])
  k2g.origin.gone = [{ device: 'a2', identity: him, logs: {} }]
  report.check('а база, заведённая после отзыва и назвавшая его, за вход ручается: её ключ отозванному не давали', sift([k1b, k2g]) === '')
  const k2x = at('k2', 'a1', ['k1'], [['a1', him, 1], ['b1', me, 2], ['l', him, 3]])
  report.check('без отзыва в первой записи — нет', sift([k1b, k2x]) === 'l')
  const byThief = at('kt', 'a2', ['k1'], [['a2', him, 1], ['t', him, 2]])
  byThief.origin.chain = ['a1', 'a2']
  report.check('базу завело само отозванное, а отзыва в ней нет: за вход она не ручается', sift([k1b, byThief]) === 't')
  const k1before = at('k1', 'a1', ['k0'], [['a1', him, 1], ['b1', me, 2], ['a2', him, 5], ['t', him, 7], ['a2', him, 10, true]])
  report.check('устройство, подключённое до отзыва, своё, даже если вошло и в старую базу', sift([k0, k1before]) === '')
}

// -------------------------------------------------------------------------
async function manual(report) {
  report.step('2. Приглашение попало к постороннему, ключ меняют кнопкой')
  const w = await world('manual')
  const a = await w.start('a1')
  let b = await w.start('b1')
  const s = await w.start('s')
  await a.setName('Алиса')
  const { id, invite } = await a.createChat(b.profile().address)
  const atB = (await b.acceptInvite(invite)).id
  await until(async () => (await chatWith(a, b)).peerJoined && (await chatWith(b, a)).state === 'ready')
  await a.send(id, 'один')
  await b.send(atB, 'два')
  const picture = { bytes: png(), mime: 'image/png', width: 1, height: 1, text: 'картинка' }
  await a.sendPicture(id, picture)
  await until(async () => (await said(b, atB)).split('|').length === 3 && (await said(a, id)).split('|').length === 3)
  const atS = (await s.acceptInvite(invite)).id
  report.check('посторонний с приглашением читает переписку, хотя войти не может', await until(async () => (await reads(s, atS)).includes('два')) && (await s.listChats())[0].state === 'waiting')

  const was = keyOf(a, id)
  const oldInvite = await a.getInvite(id)
  const before = (await a.listChats())[0]
  await a.rekeyChat(id)
  const now = (await a.listChats())[0]
  report.check('ключ сменился, чат остался тем же и одним', keyOf(a, id) !== was && now.id === id && (await a.listChats()).length === 1 && now.size === before.size)
  report.check('время смены известно, приглашение новое', before.changedAt === null && Math.abs(now.changedAt - Date.now()) < 60000 && (await a.getInvite(id)) !== oldInvite)
  report.check('собеседник перешёл сам, ничего не нажимая', await together([[a, id], [b, atB]]), bases(b, atB) + ' базы')
  report.check('и о том, что он перешёл, известно', await until(async () => !(await chatWith(a, b)).peerBehind))

  await a.send(id, 'три')
  await b.send(atB, 'четыре')
  await a.sendPicture(id, { ...picture, text: 'вторая' })
  const whole = 'один|два|картинка|три|четыре|вторая'
  report.check('переписка одна, по порядку у обоих', await until(async () => (await said(a, id)) === whole && (await said(b, atB)) === whole), (await texts(b, atB)).join(' / '))
  const entries = (await b.readFeed(atB)).entries
  report.check('прежнее не стало историей, а новое — опоздавшим', entries.every((m) => !m.late && !m.history))
  const shown = await until(async () => (await b.readFeed(atB)).entries.filter((m) => m.image !== null).every((m) => m.image.state === 'ready'))
  const pictures = []
  for (const m of (await b.readFeed(atB)).entries) if (m.image !== null) pictures.push(await b.readPicture(atB, m.pos))
  report.check('картинки до и после смены у собеседника открываются', shown && pictures.length === 2 && pictures.every((p) => p !== null && b4a.equals(p.bytes, picture.bytes)))
  report.check('сообщения закрепляются', await until(async () => (await b.readFeed(atB)).entries.every((m) => m.fixed) && (await a.readFeed(id)).entries.every((m) => m.fixed)))
  report.check('имя собеседника на месте', (await chatWith(b, a)).peerName === 'Алиса')
  await a.setName('Алиса К.')
  report.check('и новое имя доходит', await until(async () => (await chatWith(b, a)).peerName === 'Алиса К.'))
  report.check('непрочитанные считаются через смену ключа', (await chatWith(b, a)).unread === 1 && (await chatWith(a, b)).unread === 0, (await chatWith(b, a)).unread + ' и ' + (await chatWith(a, b)).unread)
  await h.sleep(2000)
  const leaked = await reads(s, atS)
  report.check('посторонний нового не прочёл', !leaked.includes('три') && !leaked.includes('четыре'), leaked.join(' / '))

  await w.stop('b1')
  b = await w.start('b1')
  report.check('после перезапуска собеседника всё на месте, повторов нет', (await said(b, atB)) === whole && (await b.listChats()).length === 1 && bases(b, atB) === 2)
  await b.send(atB, 'пять')
  report.check('и он пишет под новым ключом', await until(async () => (await said(a, id)).endsWith('|пять')) && keyOf(b, atB) === keyOf(a, id))

  // Звонок после смены ключа
  const calls = []
  b.on('call', (call) => calls.push(call.stage))
  await until(() => [...a.calls.links].some((l) => l.device === b.deviceKey && l.key === keyOf(a, id)))
  a.calls.start(id)
  const rang = await until(() => calls.includes('incoming'))
  report.check('позвонить можно, звонок у собеседника один', rang && calls.filter((stage) => stage === 'incoming').length === 1)
  a.calls.end(a.calls.state().id)

  await b.rekeyChat(atB)
  await a.rekeyChat(id).catch(() => {})
  report.check('ключ меняли ещё: с обеих сторон, подряд', await together([[a, id], [b, atB]]), bases(a, id) + ' баз')
  await a.send(id, 'шесть')
  report.check('переписка цела', await until(async () => (await said(b, atB)) === whole + '|пять|шесть'))
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// Наименьшая картинка PNG
const png = () => b4a.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

// -------------------------------------------------------------------------
async function revocation(report) {
  report.step('3. Отзыв устройства, все в сети: ключ меняется сам')
  const w = await world('revoke')
  const a1 = await w.start('a1')
  const b = await w.start('b1')
  const [id, atB] = await meet(a1, b)
  const a2 = await w.pair('a2', a1)
  const a3 = await w.pair('a3', a1)
  const id2 = await same(a2, b)
  const id3 = await same(a3, b)
  const dev2 = a2.profile().device
  await a1.send(id, 'до отзыва')
  await until(async () => (await said(a2, id2)) === 'до отзыва' && (await said(a3, id3)) === 'до отзыва' && (await said(b, atB)) === 'до отзыва')
  const was = keyOf(a1, id)

  await a1.revokeDevice(dev2)
  report.check('ключ чата сменился без человека', await until(() => keyOf(a1, id) !== was))
  report.check('собеседник и третье устройство перешли', await together([[a1, id], [b, atB], [a3, id3]]))
  report.check('сменил одно устройство, а не каждое', bases(a1, id) === 2 && bases(a3, id3) === 2 && bases(b, atB) === 2)
  report.check('отзыв в этом чате в силе', await until(async () => (await stateIn(a1, dev2, id)) === 'revoked' && (await stateIn(a3, dev2, id3)) === 'revoked'))
  await b.send(atB, 'после отзыва')
  await a1.send(id, 'и от меня')
  await until(async () => (await said(a3, id3)).endsWith('и от меня') && (await said(b, atB)).endsWith('и от меня'))
  await h.sleep(2000)
  report.check('отозванное нового не прочло, хотя всё это время в сети', (await reads(a2, id2)).join('|') === 'до отзыва' && a2.chats.get(id2).parts.size === 1)
  report.check('оно знает, что отозвано', await until(() => a2.profile().revoked === 'done'))

  report.step('4. Отозванное пишет в прежнюю базу и само меняет ключ')
  // То, чего приложение не даёт: база прежняя, и запись в неё оно положить может
  const old = part(a2, id2)
  await old.base.append(chat.ops.msg('от вора')).catch(() => {})
  await h.sleep(3000)
  report.check('в ленты его запись не попала', !(await said(a1, id)).includes('вора') && !(await said(b, atB)).includes('вора'))
  // Новая база по всем правилам, созданная отозванным: вдруг собеседник ей поверит
  const { fake } = await forge(w, a2, old, b.identityPublicKey)
  const thief = w.links(a2, b, old.key)
  for (const link of thief) link.say({ type: 'keys', bases: [fake] })
  await h.sleep(4000)
  report.check('базу от отозванного собеседник не открыл', thief.length > 0 && !b.chats.get(atB).parts.has(fake.key) && keyOf(b, atB) === keyOf(a1, id))
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))

  report.step('5. Новое устройство после двух смен ключа')
  await a1.rekeyChat(id)
  await together([[a1, id], [b, atB], [a3, id3]])
  await b.send(atB, 'после второй смены')
  await until(async () => (await said(a1, id)).endsWith('второй смены'))
  const a4 = await w.pair('a4', a3)
  const id4 = await same(a4, b)
  const order = 'до отзыва|после отзыва|и от меня|после второй смены'
  report.check('переписка из всех баз у него одна и по порядку', await until(async () => (await said(a4, id4)) === order), await said(a4, id4))
  report.check('чат один, и вошло оно в нынешнюю базу', (await a4.listChats()).length === 1 && (await together([[a1, id], [a4, id4]])))
  const entries = (await a4.readFeed(id4)).entries
  report.check('прежнее для него — история, непрочитанным не числится', entries.every((m) => m.history) && (await chatWith(a4, b)).unread === 0)
  await b.send(atB, 'новому')
  report.check('а новое — нет', await until(async () => (await chatWith(a4, b)).unread === 1))
  await w.end()
}

// Новая база чата, как её сделало бы приложение, но от устройства app. people — кого вписать.
// Возвращает её ключи и держит её открытой в хранилище этого устройства, чтобы было у кого скачать
async function forge(w, app, old, peer, { after = [old.key], people = [peer] } = {}) {
  const encryptionKey = crypto.randomBytes(32)
  const base = await chat.openChat(app.store.namespace('forge-' + b4a.toString(encryptionKey, 'hex')), { encryptionKey, ackInterval: 100, wakeup: app.wakeup })
  const from = after.map((key) => ({ key, count: 1 }))
  await base.append([chat.ops.next(base, app.device, { after, from, gone: [], at: Date.now() }), ...people.map((p) => chat.ops.addMember(p))])
  return { base, fake: { key: b4a.toString(base.key, 'hex'), encryptionKey: b4a.toString(encryptionKey, 'hex') } }
}

// -------------------------------------------------------------------------
async function apart(report) {
  report.step('6. Собеседника и третьего устройства не было в сети, когда отозвали второе')
  const w = await world('apart')
  let a1 = await w.start('a1')
  let b = await w.start('b1')
  const [id, atB] = await meet(a1, b)
  const a2 = await w.pair('a2', a1)
  let a3 = await w.pair('a3', a1)
  const id2 = await same(a2, b)
  const id3 = await same(a3, b)
  const dev2 = a2.profile().device
  await a1.send(id, 'вместе')
  await until(async () => (await said(a3, id3)) === 'вместе' && (await said(b, atB)) === 'вместе' && (await said(a2, id2)) === 'вместе')
  await h.calmChat([[a1, id], [a2, id2], [a3, id3], [b, atB]])
  await w.stop('a3', 'b1')

  await a1.revokeDevice(dev2)
  await until(() => bases(a1, id) === 2)
  await a1.send(id, 'под новым')
  const alone = (await a1.readFeed(id)).entries
  report.check('своё сообщение уходит сразу, под новым ключом', alone.map((m) => m.text).join() === 'вместе,под новым' && bases(a1, id) === 2)
  report.check('отметки ✓✓ у него нет: собеседник нового ключа ещё не получил', alone[1].fixed === false && (await chatWith(a1, b)).peerBehind)
  report.check('и отзыв в чате ещё ждёт', (await stateIn(a1, dev2, id)) === 'revoking')

  // Боб вернулся, когда Алисы нет: о смене ключа он не знает и пишет по-старому
  await w.stop('a1')
  b = await w.start('b1')
  await b.send(atB, 'по-старому')
  report.check('до встречи он пишет прежним ключом, и отозванное это читает', await until(async () => (await reads(a2, id2)).includes('по-старому')))
  report.note('так и записано в границах: выключенному устройству новый ключ взять неоткуда')

  a1 = await w.start('a1')
  report.check('встретились: перешли, ничего не потеряно', (await together([[a1, id], [b, atB]])) && (await until(async () => (await said(a1, id)) === 'вместе|под новым|по-старому' && (await said(b, atB)).split('|').length === 3)), await said(b, atB))
  report.check('теперь отзыв в чате в силе, а ✓✓ стоит', await until(async () => (await stateIn(a1, dev2, id)) === 'revoked' && (await a1.readFeed(id)).entries.every((m) => m.fixed)))
  await b.send(atB, 'по-новому')
  await until(async () => (await said(a1, id)).endsWith('по-новому'))

  // Третье устройство возвращается, когда из своих в сети никого, один Боб
  await w.stop('a1')
  a3 = await w.start('a3')
  await h.sleep(4000)
  report.check('третье устройство без своих: новый ключ ему отдаст только своё, а Боб — нет', bases(a3, id3) === 1 && !(await said(a3, id3)).includes('по-новому'))
  a1 = await w.start('a1')
  report.check('встретило своё: перешло и всё прочло', (await together([[a1, id], [a3, id3], [b, atB]])) && (await until(async () => (await said(a3, id3)).split('|').length === 4)), await said(a3, id3))
  report.check('отозванное «под новым» и «по-новому» так и не прочло', !(await reads(a2, id2)).some((text) => /нов/.test(text)), (await reads(a2, id2)).join(' / '))
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function race(report) {
  report.step('7. Ключ сменили оба сразу, не видя друг друга')
  const w = await world('race')
  let a = await w.start('a1')
  let b = await w.start('b1')
  const [id, atB] = await meet(a, b)
  await a.send(id, 'ноль')
  await until(async () => (await said(b, atB)) === 'ноль')
  await h.calmChat([[a, id], [b, atB]])
  await w.stop('b1')
  await a.rekeyChat(id)
  await a.send(id, 'от Алисы')
  await w.stop('a1')
  b = await w.start('b1')
  await b.rekeyChat(atB)
  await b.send(atB, 'от Боба')
  const his = keyOf(b, atB)
  a = await w.start('a1')
  report.check('сошлись на одной базе', await together([[a, id], [b, atB]]), bases(a, id) + ' базы')
  const mine = [...a.chats.get(id).parts.keys()].filter((key) => key !== a.chats.get(id).record.key)
  report.check('это та, у которой ключ меньше', mine.length === 2 && mine.includes(his) && keyOf(a, id) === mine.sort()[0])
  report.check('сообщения из обеих баз есть у обоих', await until(async () => [await said(a, id), await said(b, atB)].every((t) => t.includes('от Алисы') && t.includes('от Боба') && t.startsWith('ноль'))))
  await a.rekeyChat(id)
  await together([[a, id], [b, atB]])
  await b.send(atB, 'дальше')
  report.check('следующая смена продолжает обе', (await until(async () => (await said(a, id)).endsWith('дальше'))) && part(b, atB).origin.from.length === 2)
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function unaware(report) {
  report.step('8. Собеседник сменил ключ, не зная, что у нас отозвано устройство')
  const w = await world('unaware')
  let a1 = await w.start('a1')
  let b = await w.start('b1')
  const [id, atB] = await meet(a1, b)
  const a2 = await w.pair('a2', a1)
  const id2 = await same(a2, b)
  const dev2 = a2.profile().device
  await a1.send(id, 'начало')
  await until(async () => (await said(a2, id2)) === 'начало' && (await said(b, atB)) === 'начало')
  await h.calmChat([[a1, id], [a2, id2], [b, atB]])
  await w.stop('b1', 'a2')
  await a1.revokeDevice(dev2)
  await until(() => bases(a1, id) === 2)
  await a1.send(id, 'тайна')
  await w.stop('a1')

  b = await w.start('b1')
  const thief = await w.start('a2')
  await b.rekeyChat(atB)
  report.check('отозванное ключ от него получило: оба об отзыве не знают', await until(() => thief.chats.get(id2).attached.length === 2 && part(thief, id2).base.writable))
  await b.send(atB, 'при воре')
  await until(async () => (await reads(thief, id2)).includes('при воре'))

  a1 = await w.start('a1')
  report.check('встретились: ключ сменился ещё раз, и уже без отозванного', await until(() => keyOf(a1, id) === keyOf(b, atB) && part(a1, id).origin.gone.some((d) => d.device === dev2) && part(b, atB).base.writable))
  await b.send(atB, 'без вора')
  await until(async () => (await said(a1, id)).endsWith('без вора'))
  await h.sleep(2000)
  const all = await said(a1, id)
  report.check('переписка цела у обоих', ['начало', 'тайна', 'при воре', 'без вора'].every((t) => all.includes(t)) && (await until(async () => (await said(b, atB)).split('|').length === 4)), all)
  const leaked = await reads(thief, id2)
  report.check('отозванное прочло только написанное до встречи', leaked.includes('при воре') && !leaked.includes('тайна') && !leaked.includes('без вора'), leaked.join(' / '))
  report.check('отзыв в силе', await until(async () => (await stateIn(a1, dev2, id)) === 'revoked'))
  await w.end()
}

// -------------------------------------------------------------------------
async function taken(report) {
  report.step('9. Отозванное успело сменить ключ и подключить своё устройство')
  const w = await world('taken')
  let a1 = await w.start('a1')
  let b = await w.start('b1')
  const [id, atB] = await meet(a1, b)
  let a2 = await w.pair('a2', a1)
  const id2 = await same(a2, b)
  const dev2 = a2.profile().device
  await a1.send(id, 'начало')
  await until(async () => (await said(a2, id2)) === 'начало' && (await said(b, atB)) === 'начало')
  await h.calmChat([[a1, id], [a2, id2], [b, atB]])
  await w.stop('a1')

  // Украденное устройство подключает ещё одно и меняет ключ вместе с Бобом. Первое об этом не знает
  // Ждать, пока его вход закрепят, нечего: для этого нужно первое
  w.secrets.t = h.pairWith(a2)
  const t = await w.start('t')
  const idT = await same(t, b)
  const devT = t.profile().device
  await a2.rekeyChat(id2)
  await together([[a2, id2], [t, idT], [b, atB]])
  await b.send(atB, 'вору')
  await until(async () => (await said(t, idT)).includes('вору'))
  await w.stop('a2', 't', 'b1')

  a1 = await w.start('a1')
  await a1.revokeDevice(dev2)
  await until(() => bases(a1, id) === 2)
  b = await w.start('b1')
  report.check('первое и Боб сошлись на базе первого, а не украденного', await until(() => keyOf(a1, id) === keyOf(b, atB) && part(b, atB).base.writable && part(a1, id).origin.device === a1.profile().device))
  report.check('написанное вору Боб и первое видят: ничего не потеряно', await until(async () => (await said(a1, id)).includes('вору') && (await said(b, atB)).includes('вору')), await said(a1, id))
  await b.send(atB, 'мимо вора')
  await until(async () => (await said(a1, id)).endsWith('мимо вора'))
  a2 = await w.start('a2')
  const t2 = await w.start('t')
  report.check('отозванное узнаёт, что отозвано', await until(() => a2.profile().revoked !== null))
  await h.sleep(4000)
  report.check('ни оно, ни подключённое им новый ключ не получили', !(await reads(a2, id2)).includes('мимо вора') && !(await reads(t2, idT)).includes('мимо вора') && keyOf(a1, id) === keyOf(b, atB))
  const list = (await a1.listDevices()).devices
  report.check('подключённое вором в своих не числится', !list.some((d) => d.device === devT), list.map((d) => d.name).join())
  await w.end()
}

// -------------------------------------------------------------------------
async function torn(report) {
  report.step('10. Новый ключ получен, а сама база ещё нет')
  const w = await world('torn')
  let a = await w.start('a1')
  let b = await w.start('b1')
  const [id, atB] = await meet(a, b)
  await a.send(id, 'раз')
  await until(async () => (await said(b, atB)) === 'раз')
  await h.calmChat([[a, id], [b, atB]])
  // Ключ пришёл, и связь пропала в тот же миг
  const encryptionKey = crypto.randomBytes(32)
  await w.stop('a1')
  const next = { key: b4a.toString(crypto.keyPair().publicKey, 'hex'), encryptionKey: b4a.toString(encryptionKey, 'hex') }
  await b.chats.get(atB).consider(next)
  report.check('чат виден и читается', (await said(b, atB)) === 'раз' && (await chatWith(b, a)).moving)
  const at = Date.now()
  const no = await refused(() => b.send(atB, 'в никуда'))
  report.check('отправка ждёт и объясняет, чего', /Ключ чата сменился/.test(no || '') && Date.now() - at < 12000, no || 'отправилось')
  report.check('прежним ключом ничего не ушло', !(await reads(b, atB)).includes('в никуда'))
  const again = await refused(() => b.rekeyChat(atB))
  report.check('сменить ключ ещё раз сейчас нельзя', /уже сменился/.test(again || ''), again || '')
  await w.stop('b1')
  b = await w.start('b1')
  report.check('после перезапуска ждёт по-прежнему', (await chatWith(b, a)).moving && (await said(b, atB)) === 'раз')
  a = await w.start('a1')
  await a.rekeyChat(id)
  report.check('пришла база, которой можно верить: переход закончился', (await together([[a, id], [b, atB]])) && !(await chatWith(b, a)).moving)
  await b.send(atB, 'два')
  report.check('и можно писать', await until(async () => (await said(a, id)) === 'раз|два'))
  await w.end()
}

// -------------------------------------------------------------------------
async function offers(report) {
  report.step('11. Предложенная база не та')
  const w = await world('offers')
  const a = await w.start('a1')
  const b = await w.start('b1')
  const [id, atB] = await meet(a, b)
  await a.send(id, 'раз')
  await until(async () => (await said(b, atB)) === 'раз')
  const was = keyOf(a, id)
  const links = w.links(b, a, was)
  const third = crypto.keyPair().publicKey

  const crowd = await forge(w, b, part(b, atB), a.identityPublicKey, { people: [a.identityPublicKey, third] })
  links[0].say({ type: 'keys', bases: [crowd.fake] })
  report.check('с третьим участником — отвергнута', await until(() => w.warnings.some((t) => t.includes('другие участники'))))
  const other = await forge(w, b, part(b, atB), a.identityPublicKey, { after: [b4a.toString(third, 'hex')] })
  links[0].say({ type: 'keys', bases: [other.fake] })
  report.check('которая продолжает не этот чат — тоже', await until(() => w.warnings.some((t) => t.includes('не продолжает'))))
  links[0].say({ type: 'keys', bases: [{ key: 'мусор', encryptionKey: 5 }, null, 7] })
  links[0].say({ type: 'keys', bases: 'мусор' })
  links[0].say({ type: 'чужое' })
  await h.sleep(1000)
  report.check('чат работает в прежней базе', keyOf(a, id) === was && bases(a, id) === 1 && !(await chatWith(a, b)).moving)
  await a.send(id, 'два')
  report.check('и сообщения идут', await until(async () => (await said(b, atB)) === 'раз|два'))
  await crowd.base.close()
  await other.base.close()
  await w.end()
}

// -------------------------------------------------------------------------
async function invites(report) {
  report.step('12. Приглашения и смена ключа')
  const w = await world('invites')
  const a = await w.start('a1')
  let b = await w.start('b1')
  const { id, invite } = await a.createChat(b.profile().address)
  await a.send(id, 'до входа')
  await a.rekeyChat(id)
  await a.send(id, 'после смены')
  const atB = (await b.acceptInvite(invite)).id
  report.check('ключ сменили до входа собеседника: по прежнему приглашению он попадает в чат', await together([[a, id], [b, atB]]))
  report.check('и видит всё, что ему писали', await until(async () => (await said(b, atB)) === 'до входа|после смены'), await said(b, atB))
  report.check('для вошедшего это история', (await b.readFeed(atB)).entries.every((m) => m.history) && (await chatWith(b, a)).unread === 2)

  const c = await w.start('c1')
  const second = await a.createChat(c.profile().address)
  await a.send(second.id, 'раз')
  await a.rekeyChat(second.id)
  await a.send(second.id, 'два')
  const atC = (await c.acceptInvite(await a.getInvite(second.id))).id
  report.check('по новому приглашению тоже, вместе с прежней перепиской', (await together([[a, second.id], [c, atC]])) && (await until(async () => (await said(c, atC)) === 'раз|два')), await said(c, atC))

  report.step('13. Новую базу приняли отдельным чатом: два чата сводятся в один')
  // Так получается у прежней сборки: о смене ключа она не знает и приглашение открывает как новый чат.
  // Здесь то же делает нынешняя, а приглашение приходит раньше, чем устройства встретятся
  await h.calmChat([[a, id], [b, atB]])
  await b.send(atB, 'от Боба')
  await until(async () => (await said(a, id)).endsWith('от Боба'))
  const a1 = a.chats.get(id)
  await w.stop('b1')
  await a.rekeyChat(id)
  await a.sendPicture(id, { bytes: png(), mime: 'image/png', width: 1, height: 1, text: 'снимок' })
  const fresh = encodeInvite({ key: a1.base.key, encryptionKey: b4a.from(a1.now.encryptionKey, 'hex') })
  // Ключ по каналу не отдаём: иначе Боб узнает базу раньше, чем примет приглашение
  const review = a1.review
  a1.review = () => {}
  b = await w.start('b1')
  const accepted = await b.acceptInvite(fresh)
  report.check('приглашение открылось отдельным чатом', accepted.id !== atB)
  report.check('чаты свелись в прежний', await until(async () => (await b.listChats()).length === 1 && (await b.listChats())[0].id === atB))
  a1.review = review
  // Переписка ещё сходится, и между двумя чтениями может прийти сообщение
  report.check('под прежним номером он тоже открывается', (await b.listChats())[0].formerly.includes(accepted.id) && (await until(async () => (await said(b, accepted.id)) === (await said(b, atB)))))
  report.check('переписка сложилась по порядку', await until(async () => (await said(b, atB)) === 'до входа|после смены|от Боба|снимок'), await said(b, atB))
  report.check('картинка открывается', await until(async () => {
    const last = (await b.readFeed(atB)).entries.pop()
    return last.image !== null && (await b.readPicture(atB, last.pos)) !== null
  }))
  await b.send(atB, 'дальше')
  report.check('и пишется дальше', await until(async () => (await said(a, id)).endsWith('дальше')))
  const size = (await said(b, atB)).split('|').length
  await w.stop('b1')
  b = await w.start('b1')
  report.check('после перезапуска чат один, повторов и потерь нет', (await b.listChats()).length === 1 && (await said(b, atB)).split('|').length === size && bases(b, atB) === 3)
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function before(report) {
  report.step('14. Отзыв, сделанный до того, как ключи научились менять')
  const w = await world('old')
  const a1 = await w.start('a1')
  const b = await w.start('b1')
  const [id, atB] = await meet(a1, b)
  const a2 = await w.pair('a2', a1)
  const id2 = await same(a2, b)
  const dev2 = a2.profile().device
  const was = keyOf(a1, id)
  const record = (await account.read(a1.account)).devices.find((d) => d.device === dev2)
  await a1.account.append(account.ops.revoke(b4a.from(record.key, 'hex')))
  await a1.reconcile()
  report.check('сменились ключи и личной базы, и чата', await until(() => a1.snapshot.version === account.RENEWED && keyOf(a1, id) !== was))
  await together([[a1, id], [b, atB]])
  await b.send(atB, 'после')
  await until(async () => (await said(a1, id)) === 'после')
  await h.sleep(2000)
  report.check('отозванное нового не читает', !(await reads(a2, id2)).includes('после'))
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function returned(report) {
  report.step('15. Одна база числится за двумя чатами: так выходит после возврата на прежнюю сборку')
  const w = await world('returned')
  const a = await w.start('a1')
  let b = await w.start('b1')
  const [id, atB] = await meet(a, b)
  await a.send(id, 'раз')
  await a.rekeyChat(id)
  await a.send(id, 'два')
  await until(async () => (await said(b, atB)) === 'раз|два')
  await b.send(atB, 'три')
  await until(async () => (await said(a, id)) === 'раз|два|три')
  // Прежняя сборка берёт базы чатов из личной базы и новую принимает за отдельный чат. Записи о смене ключа
  // (line/<id>) она не знает и не трогает
  const { key, encryptionKey } = part(b, atB)
  const twin = 'ffffffffffffffff'
  await b._put('chat/' + twin, { id: twin, key, encryptionKey, createdAt: Date.now(), adopted: true })
  await w.stop('b1')
  const started = w.start('b1')
  report.check('приложение открывается', await Promise.race([started.then(() => true), h.sleep(20000).then(() => false)]))
  b = await started
  report.check('чат один, переписка на месте, повторов нет', (await until(async () => (await b.listChats()).length === 1)) && (await said(b, atB)) === 'раз|два|три', await said(b, atB))
  await a.send(id, 'четыре')
  await b.send(atB, 'пять')
  report.check('переписка продолжается под нынешним ключом', (await until(async () => (await said(b, atB)).split('|').length === 5 && (await said(a, id)).split('|').length === 5)) && keyOf(a, id) === keyOf(b, atB))
  await w.stop('b1')
  b = await w.start('b1')
  report.check('после ещё одного запуска всё так же', (await b.listChats()).length === 1 && (await said(b, atB)).split('|').length === 5)
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function late(report) {
  report.step('16. Отозванное об отзыве не знает, пишет и первым встречает собеседника')
  // Голоса редкие, чтобы отзыв в прежней базе закрепиться не успел
  const opts = { ackInterval: 60000 }
  const w = await world('late', opts)
  let a1 = await w.start('a1')
  let b = await w.start('b1')
  const [id, atB] = await meet(a1, b)
  let a2 = await w.pair('a2', a1)
  const id2 = await same(a2, b)
  const dev2 = a2.profile().device
  await a1.send(id, 'вместе')
  await until(async () => (await said(b, atB)) === 'вместе' && (await said(a2, id2)) === 'вместе')
  await h.calmChat([[a1, id], [a2, id2], [b, atB]])
  await w.stop('a2', 'b1')
  await a1.revokeDevice(dev2)
  await until(() => bases(a1, id) === 2)
  b = await w.start('b1')
  await together([[a1, id], [b, atB]])
  // Выключаются сразу: закрепить отзыв в прежней базе они могли и не успеть
  await w.stop('a1', 'b1')

  a2 = await w.start('a2')
  await a2.send(id2, 'не зная')
  b = await w.start('b1')
  report.check('от собеседника оно узнало, что отозвано', await until(() => a2.chats.get(id2).revoked !== null))
  await h.until(async () => (await reads(b, atB)).includes('не зная'), 6000)
  report.note('в прежней базе его запись ' + ((await reads(b, atB)).includes('не зная') ? 'есть' : 'отвергнута') + '; у него самого: ' + JSON.stringify((await a2.readFeed(id2)).entries.map((m) => [m.text, m.fixed])))
  report.check('собеседник его сообщения не видит', (await said(b, atB)) === 'вместе', await said(b, atB))
  await w.stop('b1')
  b = await w.start('b1')
  await h.sleep(2000)
  report.check('и после перезапуска тоже', (await said(b, atB)) === 'вместе', await said(b, atB))
  a1 = await w.start('a1')
  await b.send(atB, 'дальше')
  report.check('у владельца его тоже нет', (await until(async () => (await said(a1, id)).endsWith('дальше'))) && (await said(a1, id)) === 'вместе|дальше', await said(a1, id))
  // Голоса пошли: прежняя база закрепляет всё, что в ней есть
  const kept = async () => (await a2.readFeed(id2)).entries.find((m) => m.text === 'не зная')
  for (let i = 0; i < 12; i++) {
    for (const app of [a1, b]) for (const { base } of app.chats.values().next().value.parts.values()) await nudge(base)
    await h.sleep(300)
  }
  const seen = await chat.messages(a2.chats.get(id2).now.base)
  report.note('прежняя база у него закрепила ' + a2.chats.get(id2).now.base.view.core.signedLength + ' из ' + a2.chats.get(id2).now.base.view.core.length + ', сообщений ' + seen.length)
  report.check('у самого отозванного сообщения нет или оно без ✓✓', ((await kept()) || { fixed: false }).fixed === false, JSON.stringify((await kept()) || null))
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

const steps = { rules, manual, revocation, apart, race, unaware, taken, torn, offers, invites, before, returned, late }

module.exports = async function chatkeyCheck(report) {
  for (const step of Object.values(steps)) await step(report)
}
module.exports.steps = steps
