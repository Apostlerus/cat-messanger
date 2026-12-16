// Самопроверка, проход 5: звонок из группы. Вызывается из scripts/selftest.js; отдельно — npm run selftest -- room
//
// Четыре экземпляра: Анна ведёт группу «Дача», Борис, Вера и Глеб в ней. Каждый знаком только с Анной, чатов на двоих
// между остальными нет. Звонит Борис, хотя группу ведёт не он. Вместо микрофона у каждого свой тон: в звуке,
// который пришёл человеку, должны быть тоны всех остальных, а его собственного быть не должно. Правила передачи
// и слияния проверены в ядре (test/room.js), здесь — то, что видит, слышит и нажимает человек, и сколько длится
// пауза, когда звонок переходит к другому.
const { sleep } = require('../test/helpers')
const { voice, colorOf, waitColor } = require('./selftest-group')

const PEOPLE = [
  { id: 'r1', name: 'Анна', tone: 500 },
  { id: 'r2', name: 'Борис', tone: 870 },
  { id: 'r3', name: 'Вера', tone: 1330 },
  { id: 'r4', name: 'Глеб', tone: 1790 }
]
const NAMES = PEOPLE.map(({ id }) => id)
const GROUP = '[data-testid="chat-item"][data-group="true"]'

module.exports = async function roomPass({ report, launch, create, stop, spy, q, chatItem }) {
  const apps = {}
  const address = {}
  const toneOf = Object.fromEntries(PEOPLE.map(({ id, tone }) => [id, tone]))
  const open = async (id, first = false) => {
    const app = launch(id)
    const profile = first ? await create(app) : await app.ready
    address[id] = profile.address
    await app.waitFor(`!!${q('menu-button')}`, 'окно открыто')
    await app.eval(spy)
    await app.eval(voice(toneOf[id]))
    apps[id] = app
    return app
  }

  const members = (app) =>
    app.eval(`[...document.querySelectorAll('[data-testid="call-member"]')].map((el) => ({
      n: Number(el.dataset.n),
      title: el.querySelector('[data-testid="call-member-title"]').textContent,
      status: (el.querySelector('[data-testid="call-member-status"]') || {}).textContent || '',
      stage: el.dataset.stage,
      reason: el.dataset.reason,
      known: el.dataset.known === 'true'
    }))`)
  const line = (list) => list.map((one) => one.title + ': ' + (one.status || one.stage)).join('; ')
  const waitMembers = async (app, test, timeout = 20000) => {
    const started = Date.now()
    let last = []
    while (Date.now() - started < timeout) {
      last = await members(app)
      if (test(last)) return last
      await sleep(100)
    }
    return last
  }
  const here = (...titles) => (list) => list.filter((one) => one.stage === 'active').map((one) => one.title).sort().join() === [...titles].sort().join()
  const talking = (panel) => panel !== null && panel.stage === 'active' && panel.line === 'talking'
  const over = (reason) => (panel) => panel !== null && panel.stage === 'ended' && panel.reason === reason
  const brief = (panel) => (panel === null ? 'плашки нет' : [panel.title, panel.status, panel.error].filter(Boolean).join(' / '))
  const tones = async (app, all = Object.values(toneOf)) =>
    (await app.eval(`window.callSpy.tones(${JSON.stringify([...all].sort((x, y) => x - y))})`)).map((list) => list.join('+'))
  const others = (...ids) => ids.map((id) => toneOf[id]).sort((x, y) => x - y).join('+')
  // Ждёт, пока человек не услышит именно этих: звук идёт не сразу после того, как соединение встало
  // Слышит ли человек всех этих и только их, неважно, по одному соединению или по нескольким: у держащего их несколько
  const hearsAll = async (app, ids) => {
    const heard = (await tones(app)).flatMap((one) => (one === '' ? [] : one.split('+')))
    return [...new Set(heard)].sort((x, y) => x - y).join('+') === others(...ids) && heard.length === new Set(heard).size
  }
  // По каждому соединению отдельно; у держащего соединения встают в том порядке, в каком ответили, поэтому список
  // упорядочен
  const hears = async (app, want, timeout = 20000) => {
    const started = Date.now()
    let last = []
    while (Date.now() - started < timeout) {
      last = (await tones(app)).sort()
      if (last.join(' и ') === want) return last.join(' и ')
      await sleep(200)
    }
    return last.join(' и ')
  }
  const enterGroup = async (app) => {
    await app.waitFor(`(document.querySelector('${GROUP}') || { dataset: {} }).dataset.state === 'invited'`, 'приглашение в группу', 60000)
    await app.clickSel(GROUP)
    await app.click('group-invite-yes')
    await app.waitFor(`(document.querySelector('${GROUP}') || { dataset: {} }).dataset.state === 'ready'`, 'вход в группу', 60000)
  }
  // Люди в окне выбора, кого позвать
  const roomList = (app) =>
    app.eval(`[...document.querySelectorAll('[data-testid="room-person"]')].map((el) => ({
      address: el.dataset.address,
      state: el.dataset.state,
      checked: el.getAttribute('aria-checked') === 'true',
      text: el.textContent
    }))`)

  // ---------------------------------------------------------------
  report.step('30. Звонок из группы: позвонил не тот, кто её ведёт')
  for (const id of NAMES) await open(id, true)
  let [a, b, c, d] = NAMES.map((id) => apps[id])
  for (const { id, name } of PEOPLE) {
    await apps[id].menu('my-name-button')
    await apps[id].type('my-name-input', name)
    await apps[id].click('my-name-submit')
    await apps[id].waitFor(`!${q('dialog')}`, 'имя записано')
  }
  for (const id of ['r2', 'r3', 'r4']) {
    await a.menu('new-chat-button')
    await a.type('new-chat-address', address[id])
    await a.click('new-chat-submit')
    const invite = await a.text('invite-text')
    await a.click('dialog-close')
    await apps[id].menu('join-button')
    await apps[id].type('join-invite', invite)
    await apps[id].click('join-submit')
    await apps[id].waitFor(`(document.querySelector('${chatItem(address.r1)}') || { dataset: {} }).dataset.state === 'ready'`, 'вход в чат', 60000)
    await apps[id].waitFor(`!${q('dialog')}`, 'диалог закрыт')
  }
  await a.waitFor(`['Борис', 'Вера', 'Глеб'].every((name) => [...document.querySelectorAll('[data-testid="chat-item"]')].some((el) => el.dataset.title === name))`, 'имена дошли', 30000)
  await a.menu('new-group-button')
  await a.type('new-group-title', 'Дача')
  for (const id of ['r2', 'r3', 'r4']) {
    const chat = await a.waitFor(`(document.querySelector('${chatItem(address[id])}') || { dataset: {} }).dataset.chatId`, 'чат с ' + id)
    await a.clickSel(`[data-testid="group-candidate"][data-chat-id="${chat}"]`)
  }
  await a.click('new-group-submit')
  await a.waitFor(`(${q('chat-title')} || {}).textContent === 'Дача'`, 'группа открылась')
  report.check('пока в группе никого нет, звонить некому', await a.eval(`${q('call-button')}.disabled && !${q('video-call-button')}`))
  for (const app of [b, c, d]) await enterGroup(app)
  await a.waitFor(`(${q('chat-state')} || {}).textContent.startsWith('4 участника')`, 'в группе четверо', 60000)

  await b.waitFor(`!${q('call-button')}.disabled`, 'трубка у Бориса', 30000)
  report.check('в группе одна трубка: видеозвонка в группе нет', !(await b.has('video-call-button')))
  await b.click('call-button')
  const choice = await b.waitFor(`(() => { const all = [...document.querySelectorAll('[data-testid="room-person"]')]; return all.length === 3 && all.every((el) => el.dataset.state === 'online') })()`, 'участники в списке', 30000).catch(() => false)
  const listed = await roomList(b)
  report.check('в списке остальные трое, все на связи и отмечены сразу', choice && listed.every((one) => one.checked), listed.map((one) => one.text).join(' | '))
  await b.clickSel(`[data-testid="room-person"][data-address="${address.r4}"]`)
  report.check('Глеба сняли: позвоним двоим', (await b.text('room-submit')) === 'Позвонить (2)', await b.text('room-submit'))
  await b.shot('7-b-room-dialog')
  await b.click('room-submit')
  const asks = (panel) => panel !== null && panel.stage === 'incoming' && panel.title === 'Дача'
  const rings = [await a.waitPanel(asks), await c.waitPanel(asks)]
  report.check('у Анны и Веры звонит, и видно, что звонят из группы «Дача»', rings.every(asks), rings.map(brief).join('; '))
  await d.clickSel(GROUP)
  const notice = await d.waitFor(`(${q('going-notice')} || {}).textContent || ''`, 'полоса в группе', 20000).catch(() => '')
  report.check('у Глеба не звонит, а в группе полоса «Идёт звонок»', notice.startsWith('Идёт звонок') && (await d.panel()) === null, notice)
  await d.shot('7-d-room-going')
  await a.shot('7-a-room-incoming')

  // Звонок перейдёт к тому, кто вошёл раньше всех. Нажатые разом ответы доходят до держащего в любом порядке:
  // Вера отвечает, когда Анна уже разговаривает
  await a.click('call-accept')
  await a.waitPanel(talking)
  await c.click('call-accept')
  for (const app of [a, b, c]) await app.waitPanel(talking)
  const panelB = await b.panel()
  report.check('разговор начался; на плашке — название группы', talking(panelB) && panelB.title === 'Дача', brief(panelB))
  const listB = await waitMembers(b, here('Вы', 'Анна', 'Вера'))
  report.check('у Бориса в списке Анна и Вера по именам, хотя с Верой он не знаком', here('Вы', 'Анна', 'Вера')(listB) && listB.every((one) => one.known), line(listB))
  const atB = await hears(b, [others('r1'), others('r3')].sort().join(' и '))
  const atA = await hears(a, others('r2', 'r3'))
  report.check('Борис слышит каждого по отдельности, Анна — Бориса и Веру', atB === [others('r1'), others('r3')].sort().join(' и ') && atA === others('r2', 'r3'), atB + ' / ' + atA + ' Гц')
  report.check('уходя, звонок для всех не кончают', (await b.eval(`${q('call-end')}.getAttribute('aria-label') || ${q('call-end')}.title`)) === 'Выйти из звонка')

  // ---------------------------------------------------------------
  report.step('31. Глеб вошёл сам, по полосе')
  await d.click('going-join')
  const joined = talking(await d.waitPanel(talking))
  const atD = await hears(d, others('r1', 'r2', 'r3'))
  report.check('вошёл без звонка и слышит всех троих', joined && atD === others('r1', 'r2', 'r3'), atD + ' Гц')
  const heardD = await hears(a, others('r2', 'r3', 'r4'))
  report.check('и его слышат', heardD === others('r2', 'r3', 'r4'), heardD + ' Гц')
  await b.shot('7-b-room-talk')
  // Камера Веры — сплошной пурпурный: так видно, чью картинку показывают
  await c.eval('window.callSpy.paint = [200, 40, 200]')
  await c.click('call-camera')
  const veraSeen = [await waitColor(d, 'пурпурный'), await waitColor(a, 'пурпурный')]
  report.check('Вера включила камеру: её видят Глеб и Анна', veraSeen.join() === 'пурпурный,пурпурный', veraSeen.join(', '))

  // ---------------------------------------------------------------
  report.step('32. Борис ушёл: звонок перешёл к Анне, остальные ничего не нажимали')
  await c.eval(`(() => {
    // Самый долгий перерыв в звуке у Веры: замеряем, сколько длится переход. Звук пришёл — значит, у какого-то
    // соединения выросло число принятых кусков; у нового соединения счёт начинается заново
    const watch = (window.callGap = { seen: new Map(), at: 0, worst: 0, live: true })
    const look = async () => {
      let fresh = false
      for (const line of window.callSpy.lines.filter((one) => one.connectionState === 'connected')) {
        for (const item of (await line.getStats()).values()) {
          if (item.type !== 'inbound-rtp' || item.kind !== 'audio') continue
          if (item.packetsReceived > (watch.seen.get(line) || 0)) fresh = true
          watch.seen.set(line, item.packetsReceived)
        }
      }
      const now = performance.now()
      if (fresh) {
        if (watch.at !== 0) watch.worst = Math.max(watch.worst, now - watch.at)
        watch.at = now
      }
      if (watch.live) setTimeout(look, 20)
    }
    look()
    return true
  })()`)
  await sleep(500)
  let started = Date.now()
  await b.click('call-end')
  const left = await b.waitPanel(over('hangup'))
  report.check('у Бориса звонок окончен, и можно вернуться', over('hangup')(left) && (await b.waitFor(`!!${q('call-back')}`, 'кнопка вернуться').catch(() => false)), brief(left))
  const tookA = await waitMembers(a, here('Вы', 'Вера', 'Глеб'))
  const handed = Date.now() - started
  report.check('звонок держит Анна: у неё список, Вера и Глеб снова с ней', here('Вы', 'Вера', 'Глеб')(tookA), line(tookA))
  const atC2 = await hears(c, others('r1', 'r4'))
  const atD2 = await hears(d, others('r1', 'r3'))
  report.check('Вера и Глеб слышат Анну и друг друга', atC2 === others('r1', 'r4') && atD2 === others('r1', 'r3'), atC2 + ' / ' + atD2 + ' Гц')
  const gap = await c.eval('(window.callGap.live = false, window.callGap.worst)')
  report.check('переход: ' + handed + ' мс до списка у Анны, самый долгий перерыв в звуке у Веры ' + Math.round(gap) + ' мс', gap < 5000, Math.round(gap) + ' мс')
  report.check('у Веры звонок тот же: плашка не мигала и время не сбросилось', talking(await c.panel()) && /\d+:\d\d/.test((await c.panel()).status), brief(await c.panel()))
  const afterMove = await waitColor(d, 'пурпурный')
  report.check('камера Веры осталась включённой, и Глеб снова её видит — теперь через Анну', afterMove === 'пурпурный' && (await c.video()).live.length === 1 && !(await c.has('call-video-dropped')), afterMove)
  await a.shot('7-a-room-took')
  // Итог на плашке через четыре секунды уходит сам, полоса в группе остаётся, пока звонок идёт
  await b.waitFor(`!!${q('going-notice')}`, 'полоса у Бориса')
  await b.click('going-join')
  const backB = talking(await b.waitPanel(talking))
  const atB2 = await hears(b, others('r1', 'r3', 'r4'))
  report.check('Борис вернулся по полосе и слышит всех', backB && atB2 === others('r1', 'r3', 'r4'), atB2 + ' Гц')

  // ---------------------------------------------------------------
  report.step('33. У держащего упало приложение')
  started = Date.now()
  a.child.kill() // приложение пропало, ничего не сказав
  await a.exited
  const rest = [b, c, d]
  const ids = ['r2', 'r3', 'r4']
  // Окна заметили, что звук пропал
  const noticed = []
  // Каждый из троих снова слышит двух других
  const ok = rest.map(() => false)
  const deadline = Date.now() + 90000
  while (!ok.every(Boolean) && Date.now() < deadline) {
    for (const [i, app] of rest.entries()) {
      if (noticed[i] === undefined && ['lost', 'connecting'].includes(((await app.panel()) || {}).line)) noticed[i] = Date.now() - started
      if (!ok[i]) ok[i] = (await hearsAll(app, ids.filter((_, j) => j !== i))) ? Date.now() - started : false
    }
    await sleep(200)
  }
  const rescued = Math.max(...ok.map(Number))
  // Людей звать может только тот, кто держит звонок
  let holder = null
  for (const app of rest) if (await app.has('call-add')) holder = app
  const name = (app) => (app === null ? 'никто' : PEOPLE[NAMES.indexOf(ids[rest.indexOf(app)])].name)
  report.check('звонок взяла на себя Вера: Борис вернулся позже, а из оставшихся она вошла раньше всех', holder === c, name(holder))
  // У Веры камера, видео крупно, а список людей с причинами — на плашке
  await c.click('call-collapse')
  const gone = await waitMembers(c, (list) => (list.find((one) => one.title === 'Анна') || {}).stage === 'ended')
  report.check('у неё в списке Анна выбыла: связь оборвалась', here('Вы', 'Борис', 'Глеб')(gone) && /оборвалась|соединиться/.test((gone.find((one) => one.title === 'Анна') || {}).status || ''), line(gone))
  report.note('окна заметили обрыв через ' + noticed.map((ms) => (ms === undefined ? '?' : (ms / 1000).toFixed(1))).join(', ') + ' с')
  report.check('трое снова слышат друг друга через ' + (rescued / 1000).toFixed(1) + ' с после падения', ok.every(Boolean), ok.map((ms) => (ms ? (ms / 1000).toFixed(1) + ' с' : 'нет')).join(', '))
  const fromHolder = [await waitColor(b, 'пурпурный'), await waitColor(d, 'пурпурный')]
  report.check('звонок держит Вера, и её камеру по-прежнему видят Борис и Глеб', fromHolder.join() === 'пурпурный,пурпурный', fromHolder.join(', '))
  await c.shot('7-c-room-rescued')

  // ---------------------------------------------------------------
  report.step('34. Вышли все')
  await b.click('call-end')
  await d.click('call-end')
  const alone = await c.waitPanel((panel) => panel !== null && /Никого нет/.test(panel.status), 15000)
  report.check('Вера осталась одна: ждёт, что вернётся Анна, у которой оборвалась связь', alone !== null && /Никого нет/.test(alone.status), brief(alone))
  await c.click('call-end')
  report.check('Вера вышла: звонок окончен', over('hangup')(await c.waitPanel(over('hangup'), 10000)))
  await sleep(300)
  const leftovers = []
  for (const app of rest) leftovers.push(await app.leftovers())
  report.check('микрофоны и камеры выключены, соединения закрыты', leftovers.every((one) => one.mics === 0 && one.cams === 0 && one.lines === 0), leftovers.map((one) => one.mics + '/' + one.cams + '/' + one.lines).join(', '))
  for (const app of rest) await stop(app)
}

module.exports.NAMES = NAMES
