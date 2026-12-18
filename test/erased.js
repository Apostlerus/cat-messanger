// Проверка «Удаление группы» (core/erased.js, erase в core/groups.js).
//
// Ядра приложения через Hyperswarm: Алиса ведёт группу, Боб с двумя устройствами и Вера в ней состоят.
//
// Что проверяется: удалить можно только группу, из которой вышел или исключён; с диска пропадают лента, ключи и
// журналы, а чужой чат при этом не страдает; о выходе узнают и те, кого тогда не было в сети; группа удаляется на
// всех своих устройствах, и прежняя сборка её не возвращает; по новому приглашению группа появляется снова.
// «Не на связи» здесь значит «выключено».
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const { hex, unhex } = require('../core/chat')
const h = require('./helpers')

const WAIT = 40000
const until = (fn) => h.until(fn, WAIT)
const world = (name, opts) => h.world('erased-' + name, { rekeyWait: 3000, ...opts })

const address = (app) => app.profile().address
const groupIn = async (app, title) => (await app.listChats()).find((c) => c.group !== null && c.group.title === title) || null
const stateIn = async (app, title) => ((await groupIn(app, title)) || {}).state
const texts = async (app, id) => (await app.readFeed(id)).entries.filter((m) => m.event === null).map((m) => m.text)
const has = async (app, id, text) => (await texts(app, id)).includes(text)
const core = (app, id) => app.chats.get(id)
const peopleIn = (app, id) => core(app, id).now.people.length
const refused = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return err.message
  }
}
const png = (fill, size = 200 * 1024) => b4a.concat([b4a.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), b4a.alloc(size, fill)])
const picture = (fill, text) => ({ bytes: png(fill), mime: 'image/png', width: 10, height: 10, text })
// Пришла ли картинка с этой подписью
const shown = async (app, id, text) => {
  const entry = (await app.readFeed(id)).entries.find((m) => m.text === text && m.image !== null)
  return entry !== undefined && (await app.readPicture(id, entry.pos)) !== null
}

// Что из этих журналов ещё лежит в хранилище
async function kept(app, logs) {
  const here = new Set()
  for await (const discoveryKey of app.store.list()) here.add(hex(discoveryKey))
  return logs.filter((log) => here.has(log))
}
// Что осталось от чата в хранилище устройства
async function traces(app, id, gid) {
  const of = (prefix) => app.db.range({ gte: prefix, lt: prefix + '~' })
  const list = [...(await of('feed/' + id + '/')), ...(await of('line/' + id)), ...(await of('erased/' + gid))].map(({ key }) => key)
  const record = await app.db.get('group/' + gid)
  if (record !== null && record.encryptionKey !== null) list.push('ключ в записи о группе')
  return list
}
const plans = async (app, id) => {
  const { logs, files, named } = await app.erased.plan(core(app, id))
  return { logs, files, named, all: [...logs, ...files, ...named] }
}
const done = (app) => until(() => app.erased.list.size === 0)
// Журналы, которые не нужны ни одному чату и ни личной базе: после удаления группы таких быть не должно
async function orphans(app) {
  const known = new Set(await app.keyring.logs())
  for (const chat of app.chats.values()) {
    const { logs, files, named } = await chat.logs()
    for (const log of [...logs, ...files, ...named]) known.add(log)
  }
  const out = []
  for await (const discoveryKey of app.store.list()) if (!known.has(hex(discoveryKey))) out.push(hex(discoveryKey))
  return out
}

// Знакомит двоих: чат на двоих
async function meet(a, b) {
  const { id, invite } = await a.createChat(address(b))
  await b.acceptInvite(invite)
  await until(async () => {
    const mine = (await a.listChats()).find((c) => c.id === id)
    const theirs = (await b.listChats()).find((c) => c.peer === address(a))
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

module.exports = async function erasedCheck(report) {
  await online(report)
  await offline(report)
  await devices(report)
}

// -------------------------------------------------------------------------
async function online(report) {
  report.step('1. Вышел и удалил, остальные в сети')
  const w = await world('online')
  const a = await w.start('alice')
  let b = await w.start('bob')
  const c = await w.start('vera')
  for (const [app, name] of [[a, 'Алиса'], [b, 'Боб'], [c, 'Вера']]) await app.setName(name)
  const withBob = await meet(a, b)
  await meet(a, c)
  const bobsChat = (await b.listChats()).find((one) => one.peer === address(a)).id
  const { id } = await a.groups.create('Дом', [address(b), address(c)])
  let atB = await enter(b, 'Дом')
  const atC = await enter(c, 'Дом')
  const gid = core(a, id).gid
  await a.send(id, 'всем привет')
  await a.sendPicture(id, picture(1, 'от Алисы'))
  await b.sendPicture(atB, picture(2, 'от Боба'))
  await until(async () => (await shown(b, atB, 'от Алисы')) && (await shown(a, id, 'от Боба')) && (await shown(c, atC, 'от Боба')))
  await b.pinChat(atB, true)

  report.check('пока человек в группе, удалить её нельзя', (await refused(() => b.groups.erase(atB))) === 'Удалить можно только группу, из которой вы вышли')
  const saved = await b.saved.open()
  report.check('«Сохранённые» не удалить', /«Сохранённые» — не группа/.test(await refused(() => b.groups.erase(saved.id))))
  report.check('и чат на двоих тоже', (await refused(() => b.groups.erase(bobsChat))) === 'Такой группы нет')

  // Ключ группы меняется, и баз у неё становится две: стереть нужно обе
  await a.groups.remove(id, address(c))
  await until(() => core(b, atB).parts.size === 2 && core(b, atB).now.base.writable && !core(b, atB).moving)
  await b.send(atB, 'после смены ключа')
  await until(() => has(a, id, 'после смены ключа'))
  await b.groups.leave(atB)
  report.check('вышел — группа ещё в списке, и переписка цела', (await stateIn(b, 'Дом')) === 'left' && (await has(b, atB, 'всем привет')))

  const old = atB
  const plan = await plans(b, atB)
  report.check('до удаления журналы группы на диске: базы, свои и чужие картинки', plan.files.length > 0 && plan.named.length > 0 && (await kept(b, plan.all)).length >= plan.all.length - 1, plan.logs.length + ' + ' + plan.files.length + ' + ' + plan.named.length)
  // Алиса просит журнал как раз тогда, когда он стирается
  const { store } = b
  const purge = store._purgeCore
  const drop = store.storage.deleteCore
  let asked = 0
  let current = null
  store._purgeCore = function (discoveryKey, force) {
    current = discoveryKey
    return purge.call(this, discoveryKey, force)
  }
  store.storage.deleteCore = function (...args) {
    asked++
    store._attachMaybe(null, current).catch(() => {})
    return drop.apply(this, args)
  }
  await b.groups.erase(atB)
  report.check('удалил — группы в списке нет сразу', (await groupIn(b, 'Дом')) === null && !b.chats.has(old))
  report.check('картинки стёрты сразу, не дожидаясь остальных', (await kept(b, [...plan.files, ...plan.named])).length === 0)
  report.check('о выходе знают остальные: ждать больше нечего', (await done(b)) && (await until(() => peopleIn(a, id) === 1)))
  report.check('журналов группы на диске не осталось', (await kept(b, plan.all)).length === 0, (await kept(b, plan.all)).join())
  const stuck = plan.all.filter((log) => store.cores.map.has(log))
  report.check('журнал запросили посреди стирания — заново он не открылся', asked > 5 && stuck.length === 0, asked + ', ' + stuck.length)
  report.check('ленты, списка баз и ключа — тоже', (await traces(b, old, gid)).length === 0, (await traces(b, old, gid)).join())
  report.check('базы группы ни за кем не числятся', ![...b.owners.values()].some((owner) => owner.id === old))
  report.check('закрепление снято', b.pins.at('g' + gid) === null)
  report.check('второй раз удалять нечего', (await refused(() => b.groups.erase(old))) === 'Такой группы нет')
  report.check('у Алисы всё на месте, и картинка Боба тоже', (await has(a, id, 'после смены ключа')) && (await shown(a, id, 'от Боба')))
  await b.send(bobsChat, 'а чат на двоих работает')
  report.check('чат на двоих работает', await until(() => has(a, withBob, 'а чат на двоих работает')))
  report.check('место на диске освобождается само', await until(async () => (await b.db.get('loose')) === null))

  report.step('2. Исключили — и удалил')
  const veras = await plans(c, atC)
  report.check('Веру исключили', await until(async () => (await stateIn(c, 'Дом')) === 'removed'))
  await c.groups.erase(atC)
  report.check('она удалила группу: сообщать об этом некому, и всё стёрто сразу', (await groupIn(c, 'Дом')) === null && c.erased.list.size === 0 && (await kept(c, veras.all)).length === 0)

  report.step('3. Позвали снова')
  await a.groups.invite(id, [address(b), address(c)])
  atB = await enter(b, 'Дом')
  report.check('Боба позвали — группа появилась снова, это новый чат', atB !== old && core(b, atB).gid === gid)
  const again = await enter(c, 'Дом')
  report.check('и Веру', core(c, again).gid === gid)
  report.check('переписка пришла заново, с картинками', (await until(async () => (await has(b, atB, 'всем привет')) && (await has(b, atB, 'после смены ключа')))) && (await until(() => shown(b, atB, 'от Алисы'))))
  await b.send(atB, 'я вернулся')
  await a.send(id, 'с возвращением')
  report.check('писать и читать можно', (await until(async () => (await has(a, id, 'я вернулся')) && (await has(c, again, 'я вернулся')))) && (await until(() => has(b, atB, 'с возвращением'))))
  await w.stop('bob')
  b = await w.start('bob')
  await b.send(atB, 'и после перезапуска')
  report.check('после перезапуска тоже', (await stateIn(b, 'Дом')) === 'ready' && (await until(() => has(a, id, 'и после перезапуска'))))

  report.step('4. Журнал, названный в сообщении, может быть нужен другому чату')
  // Алиса шлёт «картинку», которая на самом деле — журнал Боба в их чате на двоих
  const victim = hex(core(b, bobsChat).base.local.key)
  await core(a, id).send('подмена', Date.now(), async () => ({ core: victim, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 100, mime: 'image/png', width: 1, height: 1 }))
  await until(() => has(b, atB, 'подмена'))
  const trap = hex(crypto.discoveryKey(unhex(victim)))
  report.check('журнал чата на двоих назван в группе', (await plans(b, atB)).named.includes(trap))
  await b.groups.leave(atB)
  await b.groups.erase(atB)
  await done(b)
  report.check('группу удалили — он цел', (await kept(b, [trap])).length === 1)
  await w.stop('bob')
  b = await w.start('bob')
  await b.send(bobsChat, 'чат на двоих цел')
  report.check('и чат на двоих работает, и после перезапуска', await until(() => has(a, withBob, 'чат на двоих цел')))

  // Kot закрывают как раз тогда, когда хранилище сжимается
  const compact = b.db.compact.bind(b.db)
  let squeezing = false
  b.db.compact = async () => {
    squeezing = true
    await compact()
    await h.sleep(500)
  }
  b.erased._squeeze()
  await until(() => squeezing)
  await w.stop('bob')
  b = await w.start('bob')
  await b.send(bobsChat, 'закрыли на середине')
  report.check('закрыли, пока освобождалось место: хранилище цело', await until(() => has(a, withBob, 'закрыли на середине')))

  report.step('5. Позвали раньше, чем удаление доведено до конца')
  await a.groups.invite(id, [address(b)])
  atB = await enter(b, 'Дом')
  b.erased._look = () => {} // как будто о том, что запись о выходе дошла, здесь ещё не узнали
  await b.groups.leave(atB)
  await b.groups.erase(atB)
  await until(() => peopleIn(a, id) === 2)
  await a.groups.invite(id, [address(b)])
  report.check('стирать ещё не кончили', b.erased.list.size === 1)
  atB = await enter(b, 'Дом')
  report.check('вступил снова: прежнее дочистили, новое не тронули', b.erased.list.size === 0 && (await until(() => has(b, atB, 'всем привет'))))
  await b.send(atB, 'в третий раз')
  report.check('и пишет', await until(() => has(a, id, 'в третий раз')))
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function offline(report) {
  report.step('6. Вышел и удалил, когда в сети никого не было')
  const w = await world('offline')
  let a = await w.start('alice')
  let b = await w.start('bob')
  for (const [app, name] of [[a, 'Алиса'], [b, 'Боб']]) await app.setName(name)
  await meet(a, b)
  const strays = []
  // Что лежало до группы. Среди этого бывают журналы, которых открытый чат не назовёт: прежний вид чата на двоих
  for await (const discoveryKey of b.store.list()) strays.push(hex(discoveryKey))
  const { id } = await a.groups.create('Сад', [address(b)])
  const atB = await enter(b, 'Сад')
  const gid = core(a, id).gid
  await b.sendPicture(atB, picture(3, 'снимок'))
  await until(() => shown(a, id, 'снимок'))
  await w.stop('alice')
  const plan = await plans(b, atB)
  await b.groups.leave(atB)
  await b.groups.erase(atB)
  await h.sleep(2500)
  report.check('группы в списке нет, картинки стёрты', (await groupIn(b, 'Сад')) === null && (await kept(b, plan.files)).length === 0)
  report.check('но запись о выходе ждёт, кому её отдать', b.erased.waiting.join() === gid && (await kept(b, plan.logs)).length > 0)
  await w.stop('bob')
  b = await w.start('bob')
  report.check('ждёт и после перезапуска, а в списке группы по-прежнему нет', b.erased.waiting.join() === gid && (await groupIn(b, 'Сад')) === null)
  a = await w.start('alice')
  report.check('Алиса появилась и узнала, что Боб вышел', await until(() => core(a, id).now !== null && peopleIn(a, id) === 1 && core(a, id).duty === null))
  report.check('теперь у Боба стёрто всё', (await done(b)) && (await kept(b, plan.all)).length === 0 && (await traces(b, atB, gid)).length === 0)
  const extra = (await orphans(b)).filter((log) => !strays.includes(log))
  report.check('ничейных журналов не осталось: группу открывали заново, и нашлись все', extra.length === 0, extra.join())
  await a.groups.invite(id, [address(b)])
  const back = await enter(b, 'Сад')
  await b.send(back, 'снова здесь')
  report.check('позвали снова — всё работает', (await until(() => shown(b, back, 'снимок'))) && (await until(() => has(a, id, 'снова здесь'))))

  report.step('7. Kot закрыли на середине удаления')
  const { id: other } = await b.groups.create('Одна', [])
  await b.sendPicture(other, picture(4, 'свой снимок'))
  const own = await plans(b, other)
  const ownGid = core(b, other).gid
  await b.groups.leave(other)
  b.erased._begin = async () => {} // план записан, а стереть не успели
  await b.groups.erase(other)
  report.check('план на диске, журналы ещё лежат', (await b.db.get('erased/' + ownGid)) !== null && (await kept(b, own.all)).length > 0)
  await w.stop('bob')
  b = await w.start('bob')
  report.check('следующий запуск довёл удаление до конца', (await done(b)) && (await kept(b, own.all)).length === 0 && (await traces(b, other, ownGid)).length === 0 && (await groupIn(b, 'Одна')) === null)
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

// -------------------------------------------------------------------------
async function devices(report) {
  report.step('8. Несколько своих устройств')
  const w = await world('devices')
  const a = await w.start('alice')
  const b1 = await w.start('b1')
  await a.setName('Алиса')
  await b1.setName('Боб')
  await meet(a, b1)
  const { id } = await a.groups.create('Семья', [address(b1)])
  const atB1 = await enter(b1, 'Семья')
  const gid = core(a, id).gid
  await a.send(id, 'раз')
  let b2 = await w.pair('b2', b1)
  await until(async () => (await stateIn(b2, 'Семья')) === 'ready')
  const atB2 = (await groupIn(b2, 'Семья')).id
  await until(() => has(b2, atB2, 'раз'))
  const plan1 = await plans(b1, atB1)
  const plan2 = await plans(b2, atB2)

  await b1.groups.leave(atB1)
  await until(async () => (await stateIn(b2, 'Семья')) === 'left')
  // Так о группе говорит сборка до 0.24.1: отметки об удалении в её записи нет, а ключи баз есть
  const { id: _, encryptionKey, ...old } = b2.groups.get(gid)
  const speech = { group: gid, ...old, bases: core(b2, atB2).keys(2) }
  await b1.groups.erase(atB1)
  report.check('удалил на одном — удалилась и на другом', await until(async () => (await groupIn(b1, 'Семья')) === null && (await groupIn(b2, 'Семья')) === null))
  report.check('стёрта на обоих', (await done(b1)) && (await done(b2)) && (await kept(b1, plan1.all)).length === 0 && (await kept(b2, plan2.all)).length === 0)
  await b1.groups._locked(() => b1.groups._merge(speech))
  await h.sleep(500)
  report.check('своё устройство с прежней сборкой группу не возвращает', (await groupIn(b1, 'Семья')) === null && b1.groups.get(gid).encryptionKey === null && (await b1.db.get('line/' + atB1)) === null)
  const b3 = await w.pair('b3', b1)
  await until(() => b3.groups.get(gid) !== null)
  report.check('новое своё устройство её не показывает', (await groupIn(b3, 'Семья')) === null)
  await w.stop('b3')

  report.step('9. Другое устройство было не в сети')
  await a.groups.invite(id, [address(b1)])
  const back = await enter(b1, 'Семья')
  report.check('позвали снова — группа есть на обоих', await until(async () => (await stateIn(b2, 'Семья')) === 'ready'))
  const back2 = (await groupIn(b2, 'Семья')).id
  await until(() => has(b2, back2, 'раз'))
  const plan3 = await plans(b2, back2)
  await w.stop('b2')
  await a.groups.remove(id, address(b1))
  await until(async () => (await stateIn(b1, 'Семья')) === 'removed')
  await b1.groups.erase(back)
  report.check('исключили и удалил, пока второе не в сети', (await groupIn(b1, 'Семья')) === null)
  b2 = await w.start('b2')
  report.check('второе встретилось с первым и удалило тоже', (await until(async () => (await groupIn(b2, 'Семья')) === null)) && (await done(b2)) && (await kept(b2, plan3.all)).length === 0)
  await h.sleep(1000)
  report.check('и первому не вернуло', (await groupIn(b1, 'Семья')) === null)
  await a.groups.invite(id, [address(b1)])
  report.check('приглашение после этого видят оба', await until(async () => (await stateIn(b1, 'Семья')) === 'invited' && (await stateIn(b2, 'Семья')) === 'invited'))
  await b2.groups.answer((await groupIn(b2, 'Семья')).id, true)
  report.check('и вступают оба', await until(async () => (await stateIn(b1, 'Семья')) === 'ready' && (await stateIn(b2, 'Семья')) === 'ready'))
  report.check('предупреждений не было', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}
