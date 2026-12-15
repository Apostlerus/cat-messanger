// Проверка «Звонок из группы: сигнализация».
//
// Ядра приложения в одном процессе, соединяются через Hyperswarm с местными узлами DHT. Алиса ведёт группу «Дача»:
// в ней Борис, Вера, Глеб и Ольга, у которой сборка до 0.9.0. Звонок начинает любой участник, держит его тот,
// кто начал, а уходя, передаёт дальше. Звука здесь нет: его сводит окно, и проверяет его selftest.
const crypto = require('hypercore-crypto')
const h = require('./helpers')
const { stronger } = require('../core/room')
const { encodeAddress } = require('../core/codec')

// Пределы ожидания для проверки: секунды вместо минуты
const RING_TIME = 5000
const ALONE_TIME = 3000
const MOVE_WAIT = 4000
const RESCUE_WAIT = 1500
const WAIT = 40000

module.exports = async function roomCheck(report) {
  const w = await h.world('room', { rekeyWait: 3000, call: { ringTime: RING_TIME, ringGrace: 1500, aloneTime: ALONE_TIME, moveWait: MOVE_WAIT, rescueWait: RESCUE_WAIT } })
  const until = (fn, timeout = WAIT) => h.until(fn, timeout)

  // Ядро вместе с записью того, что оно сообщило бы окну и что пришло ему по каналам звонка
  const start = async (name) => {
    const app = await w.start(name)
    app.seen = []
    app.signals = []
    app.heard = []
    app.on('call', (call) => app.seen.push(call))
    app.on('signal', (message) => app.signals.push(message))
    const receive = app.calls._receive
    app.calls._receive = function (link, text) {
      app.heard.push({ from: link.device, text, ...JSON.parse(text) })
      return receive.call(this, link, text)
    }
    // Ольга на сборке 0.8: каналов звонка по группе не открывает и о звонках из группы не говорит
    if (name === 'o') {
      const bases = app.calls._bases
      app.calls._bases = (chat) => (chat.group ? [] : bases.call(app.calls, chat))
    } else {
      const meet = app.handover.onmeet
      app.handover.onmeet = (link) => {
        if (old !== null && link.identity === old) link.rooms = false
        return meet(link)
      }
    }
    return app
  }
  let old = null
  const last = (app) => (app.seen.length === 0 ? null : app.seen[app.seen.length - 1])
  const at = (app) => {
    const call = app.calls.state()
    if (call !== null) return call.stage
    const seen = last(app)
    return seen === null ? 'тихо' : seen.stage + (seen.reason === null ? '' : ':' + seen.reason)
  }
  const wait = (app, what, timeout = 20000) => until(() => at(app) === what, timeout)
  const forget = (...apps) => {
    for (const app of apps) {
      app.seen = []
      app.signals = []
      app.heard = []
    }
  }
  const refusal = async (action) => {
    try {
      await action()
      return ''
    } catch (err) {
      return err.message
    }
  }
  const address = (app) => app.profile().address
  const groupIn = async (app, title) => (await app.listChats()).find((c) => c.group !== null && c.group.title === title) || null
  const stateIn = async (app, title) => ((await groupIn(app, title)) || {}).state
  // Кто в звонке, как это видит app: «имя:состояние», у выбывших через косую черту причина; держащий — со звёздочкой.
  // По алфавиту: в каком порядке держащий завёл ветки, зависит от порядка людей в базе группы
  const who = (app) => {
    const call = app.calls.state()
    if (call === null || call.group === null) return 'нет группы'
    const names = call.group.members.map((one) => (one.me ? 'я' : one.name || 'без имени') + (one.n === 0 ? '*' : '') + ':' + one.stage + (one.reason === null ? '' : '/' + one.reason))
    return names.sort().join(' ')
  }
  const sees = (app, what, timeout = 20000) => until(() => who(app) === what.split(' ').sort().join(' '), timeout)
  const member = (app, name) => app.calls.state().group.members.find((one) => one.name === name)
  const going = (app) => app.calls.underway()
  const holds = (app) => app.calls.state() !== null && app.calls.state().group !== null && app.calls.state().group.host
  const roomLinks = (app, other) => [...app.calls.links].filter((link) => link.room !== null && link.device === other.deviceKey && app.calls._allowed(link))

  // Знакомит двоих: чат на двоих
  const meet = async (one, two) => {
    const { id, invite } = await one.createChat(address(two))
    await two.acceptInvite(invite)
    await until(async () => {
      const mine = (await one.listChats()).find((c) => c.id === id)
      const theirs = (await two.listChats()).find((c) => c.peer === address(one))
      return mine.peerJoined && theirs !== undefined && theirs.state === 'ready' && theirs.peerJoined
    })
  }
  // Ждёт приглашения, соглашается и ждёт, пока вступит. Возвращает id группы у позванного
  const enter = async (app, title) => {
    if (!(await until(async () => (await stateIn(app, title)) === 'invited'))) throw new Error('приглашение в группу «' + title + '» не дошло')
    const { id } = await groupIn(app, title)
    await app.groups.answer(id, true)
    if (!(await until(async () => (await stateIn(app, title)) === 'ready'))) throw new Error('в группу «' + title + '» не впустили')
    return id
  }

  const a = await start('a')
  let b = await start('b')
  const c = await start('c')
  let d = await start('d')
  const o = await start('o')
  old = o.identity
  await a.setName('Алиса')
  await b.setName('Борис')
  await c.setName('Вера')
  await d.setName('Глеб')
  await o.setName('Ольга')
  for (const other of [b, c, d, o]) await meet(a, other)
  await a.renameContact(address(c), 'Верунчик с работы')
  const { id: gA } = await a.groups.create('Дача', [b, c, d, o].map(address))
  const g = new Map([[a, gA]])
  for (const app of [b, c, d, o]) g.set(app, await enter(app, 'Дача'))
  const everyone = [a, b, c, d]
  // Все пятеро в группе знают друг друга, а каналы звонка по группе открыты у тех, кто на 0.9
  await until(() => everyone.every((one) => everyone.every((two) => one === two || roomLinks(one, two).length > 0)), 60000)
  const room = (app, ...people) => app.calls.callRoom(g.get(app), people.map(address))

  // ---------------------------------------------------------------
  report.step('1. Кого можно позвать')
  const reach = async () => {
    const list = await a.calls.roomReach(gA)
    return new Map(list.map((one) => [one.address, one.state]))
  }
  await until(async () => (await reach()).get(address(o)) === 'outdated', 20000)
  const seen = await reach()
  report.check('видно, кто на связи, и у кого сборка без звонков из группы', [b, c, d].every((app) => seen.get(address(app)) === 'online') && seen.get(address(o)) === 'outdated', [...seen.values()].join(', '))
  const stranger = encodeAddress(crypto.randomBytes(32))
  report.check('себя и чужого не позвать', /вы сами/.test(await refusal(() => room(a, a))) && /в группе нет/.test(await refusal(() => a.calls.callRoom(gA, [stranger]))))
  report.check('без людей звонка нет', /кого позвать/.test(await refusal(() => room(a))))
  report.check('звонить из чата на двоих этим путём нельзя', /не группа/.test(await refusal(() => a.calls.callRoom([...a.chats.values()].find((chat) => !chat.group).id, [address(b)]))))

  // ---------------------------------------------------------------
  report.step('2. Звонок из группы: позвали двоих, остальные видят, что он идёт')
  forget(a, b, c, d, o)
  let call = room(a, b, c, o)
  report.check('у позванных звонит, и это звонок в их группе', (await wait(b, 'incoming')) && (await wait(c, 'incoming')) && b.calls.state().chatId === g.get(b) && b.calls.state().group.room === true)
  report.check('у остальных не звонит, но в группе видно, что звонок идёт', (await until(() => going(d).length === 1, 10000)) && going(d)[0].chatId === g.get(d) && going(d)[0].quiet === true && d.seen.length === 0)
  report.check('сборке без звонков из группы не звонят: держащий видит, что ей нужно обновиться', await until(() => (member(a, 'Ольга') || {}).reason === 'outdated', 10000), who(a))
  b.calls.accept(call.id)
  report.check('ответил один: разговор начался', (await wait(a, 'active')) && at(b) === 'active')
  c.calls.accept(call.id)
  report.check('все видят друг друга по именам, держащий — Алиса', (await sees(a, 'я*:active Борис:active Вера:active Ольга:ended/outdated')) && (await sees(b, 'Алиса*:active я:active Вера:active')), who(a) + ' / ' + who(b))
  report.check('кого не звали, держащий в списке не видит', !who(a).includes('Глеб'))
  const told = b.heard.filter((m) => m.from === a.deviceKey).map((m) => m.text).join('\n')
  report.check('подпись, которую Алиса дала Вере, никому не ушла', told.includes('Вера') && !told.includes('Верунчик'))
  report.check('Ольге не пришло ничего', o.seen.length === 0 && o.heard.length === 0)

  // ---------------------------------------------------------------
  report.step('3. Вошёл сам, по полосе в группе')
  d.calls.join(going(d)[0].call)
  report.check('Глеб вошёл без звонка', await sees(a, 'я*:active Борис:active Вера:active Глеб:active Ольга:ended/outdated'), who(a))
  report.check('позвать в звонок может только держащий', /Сначала завершите/.test(await refusal(() => room(b, d))))
  forget(a, b, c, d)
  a.calls.signal(call.id, { to: 'Глебу' }, member(a, 'Глеб').n)
  d.calls.signal(call.id, { from: 'Глеб' })
  report.check('сообщения окон ходят', await until(() => d.signals.some((one) => one.data.to === 'Глебу') && a.signals.some((one) => one.data.from === 'Глеб'), 10000))

  // ---------------------------------------------------------------
  report.step('4. Держащий ушёл: звонок перешёл к тому, кто вошёл первым')
  forget(a, b, c, d)
  let started = Date.now()
  a.calls.end(call.id)
  report.check('у ушедшей звонок окончен', at(a) === 'ended:hangup')
  report.check('звонок держит Борис, номер прежний', await until(() => holds(b) && b.calls.state().id === call.id, 10000), at(b))
  report.check('Вера и Глеб перешли к нему, ничего не нажимая', await sees(b, 'я*:active Вера:active Глеб:active Алиса:ended/hangup'), who(b))
  const handoff = Date.now() - started
  report.check('за ' + handoff + ' мс', handoff < 3000)
  report.check('у Веры держащий — Борис', await sees(c, 'Борис*:active я:active Глеб:active'), who(c))
  report.check('окна ни у кого не видели конца звонка', [b, c, d].every((app) => app.seen.every((one) => one.stage !== 'ended')))
  report.check('ушедшей можно вернуться, но напоминать не надо', (await until(() => going(a).length === 1, 10000)) && going(a)[0].quiet === true && going(a)[0].call === call.id)
  forget(b, c)
  c.calls.signal(call.id, { from: 'Вера' })
  report.check('сообщения окон идут к новому держащему', await until(() => b.signals.some((one) => one.data.from === 'Вера' && one.member === member(b, 'Вера').n), 10000))
  a.calls.join(call.id)
  report.check('ушедшая вернулась', await sees(b, 'я*:active Вера:active Глеб:active Алиса:active'), who(b))

  // ---------------------------------------------------------------
  report.step('5. Держащий пропал без слова')
  forget(a, c, d)
  await b.swarm.destroy() // приложение пропало, ничего не сказав
  await w.stop('b')
  started = Date.now()
  // Окна участников заметили, что звук с держащим оборвался
  for (const app of [a, c, d]) app.calls.end(call.id, 'lost')
  report.check('звонок взяла на себя Вера: из оставшихся она вошла первой', await until(() => holds(c) && c.calls.state().id === call.id, 15000), at(c))
  report.check('Глеб и Алиса перешли к ней', await sees(c, 'я*:active Глеб:active Алиса:active Борис:ended/lost', 15000), who(c))
  const rescue = Date.now() - started
  report.check('через ' + rescue + ' мс после того, как окна заметили обрыв (ждём ответа ' + RESCUE_WAIT + ' мс)', rescue < RESCUE_WAIT + 3000)
  report.check('держащий один', [a, c, d].filter(holds).length === 1)
  const gB = g.get(b)
  b = await start('b')
  g.set(b, gB)
  report.check('пропавший открыл приложение снова: в группе видно, что звонок идёт', await until(() => going(b).length === 1 && going(b)[0].call === call.id, WAIT))

  // ---------------------------------------------------------------
  report.step('6. Исключённый выпадает из звонка')
  forget(a, c, d)
  await a.groups.remove(gA, address(d))
  report.check('у Глеба звонок окончен', await until(() => at(d).startsWith('ended'), WAIT), at(d))
  report.check('держащий его больше не видит', await sees(c, 'я*:active Алиса:active Борис:ended/lost', WAIT), who(c))
  report.check('вернуться ему некуда', (await until(() => going(d).length === 0, 10000)) && /окончен|исключили/.test(await refusal(() => d.calls.join(call.id))))

  // ---------------------------------------------------------------
  report.step('7. Последний ушёл: звонок окончен')
  forget(a, b, c)
  a.calls.end(call.id)
  report.check('остались двое, один ушёл — звонок окончен', (await wait(c, 'ended:hangup')) && at(a) === 'ended:hangup')
  report.check('полос нигде нет', await until(() => [a, b, c].every((app) => going(app).length === 0), 10000))

  // ---------------------------------------------------------------
  report.step('8. Двое начали разом: звонок один')
  report.check('правило одно у всех: людный звонок сильнее, потом меньший номер, позднейший держащий, меньший ключ', [
    stronger({ lone: false, id: 'ff', term: 0, holder: 'b' }, { lone: true, id: '00', term: 0, holder: 'a' }),
    stronger({ lone: true, id: '00', term: 0, holder: 'b' }, { lone: true, id: '01', term: 0, holder: 'a' }),
    stronger({ lone: false, id: '00', term: 2, holder: 'b' }, { lone: false, id: '00', term: 1, holder: 'a' }),
    stronger({ lone: false, id: '00', term: 1, holder: 'a' }, { lone: false, id: '00', term: 1, holder: 'b' })
  ].every(Boolean))
  const outcomes = []
  for (let i = 0; i < 3; i++) {
    forget(a, b, c)
    const [one, two] = await Promise.all([refusal(() => room(b, a, c)), refusal(() => room(c, a, b))])
    // Кому звонят, отвечают; в конце все трое в одном звонке
    const together = () => {
      const states = [a, b, c].map((app) => app.calls.state())
      if (states.some((state) => state === null)) return false
      for (const state of states.filter((one) => one.stage === 'incoming')) refusal(() => [a, b, c][states.indexOf(state)].calls.accept(state.id))
      return states.every((state) => state.stage === 'active' && state.id === states[0].id) && [a, b, c].filter(holds).length === 1
    }
    const ok = await until(together, 20000)
    const host = [a, b, c].find(holds)
    outcomes.push(ok && one === '' && two === '' && host !== undefined && who(host).split(' ').filter((one) => one.endsWith(':active')).length === 3)
    if (!outcomes[i]) report.note('отказы: «' + one + '» «' + two + '»')
    if (!outcomes[i]) report.note('разом, попытка ' + (i + 1) + ': ' + [a, b, c].map((app) => at(app) + ' ' + who(app)).join(' | '))
    if (host !== undefined) {
      for (const app of [a, b, c]) if (app !== host) app.calls.end(app.calls.state().id)
      await until(() => host.calls.state() === null, 10000)
    }
    await until(() => [a, b, c].every((app) => app.calls.state() === null && going(app).length === 0), 10000)
  }
  report.check('3 раза из 3: один держащий, все трое в одном звонке', outcomes.every(Boolean), outcomes.map((ok) => (ok ? 'да' : 'нет')).join(', '))

  // ---------------------------------------------------------------
  report.step('9. Начали звонок, а в группе он уже идёт')
  forget(a, b, c)
  call = room(a, b)
  await wait(b, 'incoming')
  b.calls.accept(call.id)
  // Борис вошёл первым: звонок перейдёт к нему
  await until(() => (member(a, 'Борис') || {}).stage === 'active', 10000)
  await until(() => going(c).length === 1, 10000)
  const joined = room(c, b)
  report.check('вместо второго звонка — вход в этот', joined.id === call.id && (await sees(a, 'я*:active Борис:active Вера:active')), who(a))
  a.calls.end(call.id)
  report.check('передан и тут', await until(() => holds(b) && b.calls.state().id === call.id, 10000), at(b) + ' ' + who(b) + ' | ' + at(c) + ' ' + who(c))
  b.calls.end(call.id)
  report.check('и кончился, когда остался один', await wait(c, 'ended:hangup'))

  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}
