// Проверка «Телефон: звонки» (phone/calls.js и phone/hub.js): что телефон включает, показывает и когда всё выключает.
//
// Ядра настоящие и соединяются через местные узлы DHT, а звук, камера и уведомления подставные (fakephone.js).
// Настоящий звук между телефоном и компьютером проверяет scripts/androidtest.js.
const fs = require('fs')
const createTestnet = require('hyperdht/testnet')
const h = require('./helpers')
const { phone } = require('./fakephone')

const TIMES = { connect: 4000, adrift: 1000, result: 1500 }

module.exports = async function phoneCallsCheck(report) {
  const root = h.tmpRoot('phonecalls')
  const testnet = await createTestnet(3)
  const ok = (reply) => {
    if (!reply.ok) throw new Error(reply.error)
    return reply.result
  }
  const people = {}
  const start = async (name) => {
    const dir = root + '/' + Object.keys(people).length
    fs.mkdirSync(dir, { recursive: true })
    const one = phone(dir, { bootstrap: testnet.bootstrap, callTimes: TIMES })
    await one.host.start()
    ok(await one.ask('setup', 'create'))
    ok(await one.ask('request', 'profile.rename', { name }))
    one.media = one.system.media
    one.address = ok(await one.ask('request', 'profile')).address
    one.name = name
    one.chats = {}
    people[name] = one
    return one
  }
  const press = async (one, method, params) => ok(await one.ask('call', method, params))
  const now = (one) => one.host.calls.state
  const wait = (test, timeout = 20000) => h.until(test, timeout)
  const listed = async (one) => ok(await one.ask('request', 'chats.list'))
  const befriend = async (one, two) => {
    const chat = ok(await one.ask('request', 'chats.create', { address: two.address }))
    ok(await two.ask('request', 'chats.join', { invite: ok(await one.ask('request', 'chats.invite', { id: chat.id })) }))
    const ready = async (x, y) => (await listed(x)).find((c) => c.peer === y.address && c.state === 'ready')
    await wait(async () => (await ready(one, two)) && (await ready(two, one)), 40000)
    one.chats[two.name] = (await ready(one, two)).id
    two.chats[one.name] = (await ready(two, one)).id
    const reach = async (x, y) => ok(await x.ask('request', 'call.reach')).some((c) => c.chatId === x.chats[y.name] && c.state === 'online')
    await wait(async () => (await reach(one, two)) && (await reach(two, one)), 40000)
  }
  // Всё выключено: микрофон, камера, соединения, уведомление
  const calm = (one) => !one.media.open && !one.media.camera && !one.media.hosting && one.media.lines.size === 0 && one.media.shown === null && one.media.stage === null
  const talking = (one) => now(one).line === 'talking'
  const stage = (one) => (one.media.shown === null ? null : one.media.shown.stage)

  const a = await start('Анна')
  const b = await start('Борис')
  const v = await start('Вера')
  await befriend(a, b)
  await befriend(a, v)

  report.step('1. Позвонили, ответили, поговорили')
  await press(a, 'start', { chatId: a.chats['Борис'], video: false })
  report.check('у собеседника звонит, и видно кто', (await wait(() => stage(b) === 'incoming')) && b.media.shown.title === 'Анна' && now(b).call.stage === 'incoming', JSON.stringify(b.media.shown))
  report.check('пока не ответили, микрофон у него не включается', !b.media.open)
  report.check('звонящий слышит гудки', await wait(() => stage(a) === 'ringing'))
  await press(b, 'accept', { video: false })
  report.check('ответили — звук идёт у обоих', (await wait(() => talking(a) && talking(b))) && a.media.open && b.media.open)
  report.check('и уведомление говорит о разговоре', (await wait(() => stage(a) === 'active' && stage(b) === 'active')) && a.media.shown.since !== null)
  report.check('во время разговора код Kot не закроет', a.host.calling() && b.host.calling())
  a.host.visible(false)
  await h.sleep(300)
  report.check('Kot свернули — разговор идёт', talking(a) && talking(b) && a.media.open)
  await press(a, 'mute')
  report.check('микрофон выключился и включился', a.media.muted && now(a).muted && ((await press(a, 'mute')), !a.media.muted))
  a.host.media({ press: 'mute' })
  report.check('то же кнопкой на экране поверх замка', (await wait(() => a.media.muted && a.media.shown.muted)) && ((a.host.media({ press: 'mute' })), !a.media.muted))
  a.host.media({ silent: true })
  const hushed = now(a).silent && !now(a).muted
  a.host.media({ silent: false })
  report.check('Android отдаёт из микрофона тишину — окно об этом знает', hushed && !now(a).silent)
  await press(a, 'route', { to: 'speaker' })
  report.check('звук переключили в динамик', await wait(() => now(a).route === 'speaker'))

  report.step('2. Видео посреди разговора')
  await press(a, 'camera')
  report.check('камеру включили — собеседник видит картинку', (await wait(() => now(b).picture)) && b.media.stage !== null && now(a).camera.on && !now(b).camera.on)
  await press(a, 'flip')
  report.check('камеру перевернули', await wait(() => now(a).camera.front === false))
  a.host.media({ camera: null })
  report.check('камеру отобрала другая программа — картинки нет, и это объяснено', (await wait(() => !now(b).picture)) && !now(a).camera.on && now(a).error !== null, now(a).error)
  b.media.blindfold = true
  await press(b, 'camera')
  report.check('камера не включилась — разговор идёт', now(b).error === 'Камера не включается' && !now(b).camera.on && !now(b).camera.opening && talking(b))
  b.media.blindfold = false
  await press(b, 'end')
  report.check('положили трубку — у обоих всё выключено', await wait(() => calm(a) && calm(b)), JSON.stringify([a.media, b.media]))
  report.check('у другого виден итог, потом экран свободен', now(a).call.reason === 'hangup' && now(a).lasted !== null && (await wait(() => now(a).call === null, 5000)))
  a.host.visible(true)

  report.step('3. Не поговорили')
  await press(a, 'start', { chatId: a.chats['Борис'], video: true })
  await wait(() => stage(b) === 'incoming')
  report.check('звонок с видео: камера включена у звонящего', a.media.camera && b.media.shown.video && !b.media.camera)
  b.host.media({ press: 'decline' })
  report.check('отказ кнопкой в уведомлении', (await wait(() => now(a).call !== null && now(a).call.reason === 'declined')) && now(b).call === null && (await wait(() => calm(a) && calm(b))))
  await wait(() => now(a).call === null, 5000)
  a.media.deaf = true
  await press(a, 'start', { chatId: a.chats['Борис'], video: false })
  await h.sleep(500)
  report.check('микрофон не разрешён — звонка нет, и сказано почему', now(a).error === 'Kot не разрешён микрофон' && now(a).call === null && now(b).call === null && !a.host.calling())
  a.media.deaf = false
  await press(a, 'dismiss')
  a.media.walled = true
  b.media.walled = true
  await press(a, 'start', { chatId: a.chats['Борис'], video: false })
  await wait(() => stage(b) === 'incoming')
  await press(b, 'accept', { video: false })
  report.check('прямого пути нет — звонок кончается сам', (await wait(() => now(a).call !== null && now(a).call.reason === 'failed')) && (await wait(() => calm(a) && calm(b))), JSON.stringify(now(a).call))
  a.media.walled = false
  b.media.walled = false
  await press(a, 'dismiss')
  await press(b, 'dismiss')
  await press(a, 'start', { chatId: a.chats['Борис'], video: false })
  await wait(() => stage(b) === 'incoming')
  await press(a, 'end')
  report.check('передумали — у собеседника пропущенный', (await wait(() => stage(b) === 'missed')) && b.media.shown.title === 'Анна' && now(a).call === null)
  await press(b, 'dismiss')
  report.check('закрыли — и уведомления о нём нет', await wait(() => calm(b)))

  report.step('4. Kot закрыт кодом')
  b.host.visible(true)
  ok(await b.ask('lock', 'set', { passcode: 'Кот-2026' }))
  ok(await b.ask('lock', 'lock'))
  await press(a, 'start', { chatId: a.chats['Борис'], video: false })
  report.check('звонит, но кто — не сказано', (await wait(() => stage(b) === 'incoming')) && b.media.shown.secret && b.media.shown.title === '', JSON.stringify(b.media.shown))
  b.host.media({ press: 'accept' })
  report.check('ответить, не введя кода, нельзя', (await b.ask('call', 'accept', { video: false })).ok === false && now(b).call.stage === 'incoming' && !now(b).opening)
  ok(await b.ask('lock', 'unlock', { passcode: 'Кот-2026' }))
  report.check('код ввели — видно кто, и ответить можно', await wait(() => b.media.shown.title === 'Анна'))
  await press(b, 'accept', { video: false })
  report.check('разговор идёт', await wait(() => talking(a) && talking(b)))

  report.step('5. Разговор вдвоём стал групповым')
  await press(a, 'camera')
  await wait(() => now(b).picture)
  const before = [...a.media.lines.keys()][0]
  await press(a, 'gather', { chats: [a.chats['Вера']] })
  await wait(() => stage(v) === 'incoming')
  await press(v, 'accept', { video: false })
  report.check('звук идёт у всех троих', await wait(() => talking(a) && talking(b) && talking(v) && Object.values(now(a).lines).filter((x) => x === 'talking').length === 2))
  report.check('голоса сводит тот, кто собрал, и прежнее соединение осталось', a.media.hosting && a.media.lines.size === 2 && a.media.lines.has(before) && a.media.lines.get(before).group && !b.media.hosting)
  const number = (one) => now(one).call.group.members.find(({ me }) => me).n
  const lineOf = (one) => [...a.host.calls.hub.spokes].find(([n]) => n === number(one))[1].line
  report.check('камеру собравшего видят оба', await wait(() => now(b).picture && now(v).picture && now(v).pictureFrom === 0), JSON.stringify([now(b).pictureFrom, now(v).pictureFrom]))
  await press(b, 'camera')
  await wait(() => now(a).picture)
  a.host.media({ speaking: [lineOf(b)], own: false })
  report.check('говорит участник с камерой — его и показывают', await wait(() => now(v).pictureFrom === number(b) && a.media.lines.get(lineOf(v)).from === lineOf(b)))
  report.check('а ему самому — не его же', now(b).pictureFrom === 0 && a.media.lines.get(lineOf(b)).from === 'own')
  report.check('кто говорит, видно всем', await wait(() => now(v).voices.speaking.join() === String(number(b))))
  await press(v, 'mute')
  report.check('и у кого выключен микрофон', await wait(() => now(b).voices.muted.includes(number(v)) && now(a).voices.muted.includes(number(v))))
  await press(b, 'end')
  report.check('один вышел — остальные говорят дальше', (await wait(() => a.media.lines.size === 1 && calm(b))) && talking(a) && talking(v))
  report.check('в звонок, из которого вышли, больше не зовут, но вернуться можно', (await wait(() => now(b).going.length === 1)) && now(b).offer === null)
  await press(b, 'join', now(b).going[0])
  report.check('вернулся', await wait(() => talking(b) && a.media.lines.size === 2))
  await press(a, 'remove', { member: number(v) })
  report.check('убрали из звонка — сказано об этом', await wait(() => now(v).call !== null && now(v).call.reason === 'removed'))
  await press(a, 'end')
  report.check('собравший ушёл — звонок кончился, всё выключено', await wait(() => calm(a) && calm(b) && calm(v)), JSON.stringify([a.media, b.media, v.media]))
  await press(v, 'dismiss')

  report.step('6. Звонок из группы')
  ok(await a.ask('request', 'groups.create', { title: 'Команда', people: [b.address, v.address] }))
  const group = async (one, state) => (await listed(one)).find((c) => c.group !== null && c.group.title === 'Команда' && c.state === state)
  for (const one of [b, v]) {
    await wait(() => group(one, 'invited'), 40000)
    ok(await one.ask('request', 'groups.answer', { id: (await group(one, 'invited')).id, yes: true }))
  }
  const rooms = new Map()
  for (const one of [a, b, v]) {
    await wait(() => group(one, 'ready'), 40000)
    rooms.set(one, (await group(one, 'ready')).id)
  }
  const near = async (one, count) => ok(await one.ask('request', 'call.roomReach', { id: rooms.get(one) })).filter((x) => x.state === 'online').length === count
  await wait(async () => (await near(a, 2)) && (await near(b, 2)) && (await near(v, 2)), 40000)
  await press(a, 'room', { chatId: rooms.get(a), people: [b.address] })
  report.check('позвали одного — у него звонит, и видно, из какой группы', (await wait(() => stage(b) === 'incoming' && b.media.shown.title === 'Команда')) && stage(v) === null, JSON.stringify(b.media.shown))
  await press(b, 'accept', { video: false })
  report.check('кого не звали, тому звонок виден в самой группе, а поверх всего не предлагается', (await wait(() => now(v).going.length === 1)) && now(v).going[0].chatId === rooms.get(v) && now(v).offer === null)
  await press(v, 'join', now(v).going[0])
  report.check('говорят трое', await wait(() => talking(b) && talking(v) && a.media.lines.size === 2 && Object.values(now(a).lines).every((x) => x === 'talking')))
  const { since } = now(b)
  await press(a, 'end')
  report.check('державший ушёл — звонок взял другой, и разговор идёт', (await wait(() => calm(a) && talking(b) && talking(v) && b.media.hosting !== v.media.hosting)) && b.media.lines.size === 1 && v.media.lines.size === 1, JSON.stringify([b.media, v.media]))
  report.check('время разговора то же, микрофон не выключался', now(b).since === since && b.media.open)
  await press(b, 'end')
  await press(v, 'end')
  report.check('разошлись — всё выключено', await wait(() => calm(b) && calm(v)), JSON.stringify([b.media, v.media]))

  for (const one of Object.values(people)) await one.host.close()
  await testnet.destroy()
}
