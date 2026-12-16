// Самопроверка, проход 3: групповой звонок. Вызывается из scripts/selftest.js; отдельно — npm run selftest -- group
//
// Четыре экземпляра: Анна собирает звонок, Борис, Вера и Глеб участвуют. Борис и Вера знакомы между собой,
// Глеб знает только Анну. Вместо микрофона у каждого свой тон. Окно Анны сводит голоса, поэтому в звуке,
// который пришёл участнику, должны быть тоны всех остальных, а его собственного быть не должно.
const { encodeAddress } = require('../core/codec')
const crypto = require('crypto')
const { sleep } = require('../test/helpers')

const PEOPLE = [
  { id: 'g1', name: 'Анна', tone: 500 },
  { id: 'g2', name: 'Борис', tone: 870 },
  { id: 'g3', name: 'Вера', tone: 1330 },
  { id: 'g4', name: 'Глеб', tone: 1790 }
]
const NAMES = PEOPLE.map(({ id }) => id)
// Камера каждого — сплошной цвет: так видно, чью картинку человеку показывают
const PAINT = { g1: [220, 40, 40], g2: [230, 200, 30], g3: [200, 40, 200], g4: [30, 200, 220] }
// Цвета, которые различает проверка: камеры людей и подставные экран с окном (electron/screen.js)
const COLORS = { красный: PAINT.g1, жёлтый: PAINT.g2, пурпурный: PAINT.g3, голубой: PAINT.g4, зелёный: [46, 125, 50], синий: [21, 101, 192] }

// Частоты стоят неровно: при равных промежутках искажения от сжатия звука ложатся точно на соседний тон, и кажется,
// что человек слышит себя. Вместо микрофона — тон. Если у человека поменяли window.callSpy.tone, следующий «микрофон» даст новый.
// Если задан window.callSpy.paint, камера — сплошной цвет
const voice = (tone) => `(() => {
  const media = navigator.mediaDevices
  const before = media.getUserMedia
  window.callSpy.tone = ${tone}
  media.getUserMedia = async (want) => {
    const stream = await before(want)
    if (want.video && window.callSpy.paint) {
      for (const track of stream.getTracks()) track.stop()
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 360
      const g = canvas.getContext('2d')
      const painted = canvas.captureStream(15)
      const [track] = painted.getVideoTracks()
      let tick = 0
      // Кадр уходит, только когда холст перерисован: меняем одну точку в углу
      const draw = () => {
        if (track.readyState === 'ended') return clearInterval(timer)
        g.fillStyle = 'rgb(' + window.callSpy.paint.join(',') + ')'
        g.fillRect(0, 0, 640, 360)
        g.fillStyle = tick++ % 2 ? '#000' : '#222'
        g.fillRect(636, 356, 4, 4)
      }
      const timer = setInterval(draw, 66)
      draw()
      window.callSpy.cams.push(painted)
      return painted
    }
    if (!want.audio) return stream
    for (const track of stream.getTracks()) track.stop()
    const context = new AudioContext()
    const source = context.createOscillator()
    const volume = context.createGain()
    const out = context.createMediaStreamDestination()
    source.frequency.value = window.callSpy.tone
    volume.gain.value = 0.1
    source.connect(volume).connect(out)
    source.start()
    window.callSpy.mics.push(out.stream)
    return out.stream
  }
  // Какие тоны слышны сейчас в звуке, пришедшем по каждому живому соединению
  window.callSpy.tones = async (all) => {
    const heard = []
    for (const line of window.callSpy.lines.filter((one) => one.connectionState === 'connected')) {
      const context = new AudioContext()
      const ear = new AnalyserNode(context, { fftSize: 8192, smoothingTimeConstant: 0 })
      context.createMediaStreamSource(new MediaStream([line.getReceivers().find((one) => one.track.kind === 'audio').track])).connect(ear)
      await new Promise((done) => setTimeout(done, 700))
      const levels = new Float32Array(ear.frequencyBinCount)
      ear.getFloatFrequencyData(levels)
      const step = context.sampleRate / ear.fftSize
      const at = (tone) => Math.max(...levels.slice(Math.round(tone / step) - 2, Math.round(tone / step) + 3))
      heard.push(all.filter((tone) => at(tone) > -60))
      await context.close()
    }
    return heard
  }
  return true
})()`

// Чья картинка у человека на месте видео: по цвету
const colorOf = (app) =>
  app.eval(`(() => {
    const el = document.querySelector('[data-testid="call-picture"]')
    if (!el || el.videoWidth === 0) return 'нет картинки'
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 18
    const g = canvas.getContext('2d')
    g.drawImage(el, 0, 0, 32, 18)
    const pixel = [...g.getImageData(8, 8, 1, 1).data].slice(0, 3)
    let best = 'rgb(' + pixel.join(',') + ')'
    let near = 90
    for (const [name, color] of Object.entries(${JSON.stringify(COLORS)})) {
      const far = Math.hypot(...color.map((value, i) => value - pixel[i]))
      if (far < near) [best, near] = [name, far]
    }
    return best
  })()`)
const waitColor = async (app, color, timeout = 20000) => {
  const started = Date.now()
  let last = ''
  while (Date.now() - started < timeout) {
    last = await colorOf(app)
    if (last === color) return last
    await sleep(200)
  }
  return last
}

module.exports = async function groupPass({ report, launch, create, stop, spy, q, chatItem }) {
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

  // Люди группового звонка так, как они нарисованы
  const members = (app) =>
    app.eval(`[...document.querySelectorAll('[data-testid="call-member"]')].map((el) => ({
      n: Number(el.dataset.n),
      title: el.querySelector('[data-testid="call-member-title"]').textContent,
      status: (el.querySelector('[data-testid="call-member-status"]') || {}).textContent || '',
      stage: el.dataset.stage,
      reason: el.dataset.reason,
      speaking: el.dataset.speaking === 'true',
      muted: el.dataset.muted === 'true',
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
  const find = (list, title) => list.find((one) => one.title === title) || { stage: 'нет', reason: 'нет', status: '' }
  const here = (...titles) => (list) => list.filter((one) => one.stage === 'active').map((one) => one.title).sort().join() === [...titles].sort().join()
  const clickMember = async (app, title, testId) => {
    const { n } = find(await members(app), title)
    await app.clickSel(`[data-testid="call-member"][data-n="${n}"] [data-testid="${testId}"]`)
  }
  const pick = async (app, ...ids) => {
    for (const id of ids) {
      const chat = await app.waitFor(`(document.querySelector('${chatItem(address[id])}') || { dataset: {} }).dataset.chatId`, 'чат с ' + id)
      await app.clickSel(`[data-testid="gather-person"][data-chat-id="${chat}"]`)
    }
  }
  const talking = (panel) => panel !== null && panel.stage === 'active' && panel.line === 'talking'
  const over = (reason) => (panel) => panel !== null && panel.stage === 'ended' && panel.reason === reason
  const brief = (panel) => (panel === null ? 'плашки нет' : [panel.title, panel.status, panel.error].filter(Boolean).join(' / '))
  // Кого слышит человек. У организатора соединений несколько, у участника одно
  const tones = async (app, all = Object.values(toneOf)) =>
    (await app.eval(`window.callSpy.tones(${JSON.stringify([...all].sort((x, y) => x - y))})`)).map((list) => list.join('+'))
  const others = (...ids) => ids.map((id) => toneOf[id]).sort((x, y) => x - y).join('+')
  // Приём у участника: сколько кусков звука пришло всего
  const packets = async (app) => (await app.sound()).packets

  // ---------------------------------------------------------------
  report.step('20. Групповой звонок: четыре человека, общей переписки у них нет')
  for (const id of NAMES) await open(id, true)
  let [a, b, c, d] = NAMES.map((id) => apps[id])
  for (const { id, name } of PEOPLE) {
    await apps[id].menu('my-name-button')
    await apps[id].type('my-name-input', name)
    await apps[id].click('my-name-submit')
    await apps[id].waitFor(`!${q('dialog')}`, 'имя записано')
  }
  const befriend = async (one, two) => {
    await apps[one].menu('new-chat-button')
    await apps[one].type('new-chat-address', address[two])
    await apps[one].click('new-chat-submit')
    const invite = await apps[one].text('invite-text')
    await apps[one].click('dialog-close')
    await apps[two].menu('join-button')
    await apps[two].type('join-invite', invite)
    await apps[two].click('join-submit')
    await apps[two].waitFor(`(document.querySelector('${chatItem(address[one])}') || { dataset: {} }).dataset.state === 'ready'`, 'вход в чат', 60000)
    await apps[two].waitFor(`!${q('dialog')}`, 'диалог закрыт')
  }
  for (const id of ['g2', 'g3', 'g4']) await befriend('g1', id)
  await befriend('g2', 'g3')
  await a.waitFor(`['Борис', 'Вера', 'Глеб'].every((name) => [...document.querySelectorAll('[data-testid="chat-item"]')].some((el) => el.dataset.title === name))`, 'имена дошли', 30000)
  // Вход в чат ещё не всё: пока собеседник не вошёл, звать его нельзя, и в список он не попадёт
  await a.menu('new-chat-button')
  await a.type('new-chat-address', encodeAddress(crypto.randomBytes(32)))
  await a.click('new-chat-submit')
  await a.text('invite-text')
  await a.click('dialog-close')

  await a.menu('gather-button')
  const choice = await a.waitFor(`(() => { const all = [...document.querySelectorAll('[data-testid="gather-person"]')]; return all.length === 3 && all.every((el) => el.dataset.state === 'online') && all.map((el) => el.textContent) })()`, 'люди в списке').catch(() => null)
  report.check('в списке те, с кем чат уже готов, и видно, что они на связи', choice !== null, choice === null ? '' : choice.join(' | '))
  report.check('пока никого не выбрали, звонить некому', await a.eval(`${q('gather-submit')}.disabled`))
  await pick(a, 'g2', 'g3', 'g4')
  await a.shot('3-a-gather')
  await a.click('gather-submit')
  const asks = (panel) => panel !== null && panel.stage === 'incoming' && panel.title === 'Анна' && /групповой/.test(panel.status)
  const rings = []
  for (const app of [b, c, d]) rings.push(await app.waitPanel(asks))
  report.check('звонят все трое, и видно, что это групповой звонок от Анны', rings.every(asks), rings.map(brief).join('; '))
  const waiting = await waitMembers(a, (list) => list.filter((one) => one.stage === 'ringing').length === 3)
  report.check('у Анны список: у всех звонит', waiting.length === 4, line(waiting))
  await a.shot('3-a-group-ringing')
  await b.shot('3-b-group-incoming')

  await b.click('call-accept')
  const first = await b.waitPanel(talking)
  report.check('Борис ответил: разговор начался, остальным ещё звонят', talking(first) && talking(await a.waitPanel(talking)) && (await c.panel()).stage === 'incoming', brief(first))
  await c.click('call-accept')
  await c.waitPanel(talking)
  await d.click('call-end')
  const refused = await waitMembers(a, (list) => find(list, 'Глеб').reason === 'declined')
  report.check('Глеб отказался: у Анны видно почему, остальные разговаривают', find(refused, 'Глеб').reason === 'declined' && here('Вы', 'Борис', 'Вера')(refused), line(refused))

  // ---------------------------------------------------------------
  report.step('21. Кто кого слышит и что видно в списке')
  await sleep(1000)
  const [atA, atB, atC] = [await tones(a), await tones(b), await tones(c)]
  report.check('Анна слышит каждого по отдельности', atA.join(' и ') === others('g2') + ' и ' + others('g3'), atA.join(' и ') + ' Гц')
  report.check('Борис слышит Анну и Веру, а себя — нет', atB.join() === others('g1', 'g3'), atB.join(' и ') + ' Гц')
  report.check('Вера слышит Анну и Бориса, а себя — нет', atC.join() === others('g1', 'g2'), atC.join(' и ') + ' Гц')
  const speaks = await waitMembers(b, (list) => list.length === 3 && list.every((one) => one.speaking))
  report.check('видно, кто говорит', speaks.length === 3 && speaks.every((one) => one.speaking), speaks.filter((one) => one.speaking).map((one) => one.title).join(', '))
  await c.click('call-mute')
  const silent = (list) => find(list, 'Вера').muted && !find(list, 'Вера').speaking
  const mutedAt = [await waitMembers(a, silent), await waitMembers(b, silent)]
  await sleep(500)
  report.check('Вера выключила микрофон: это видно всем, и её не слышно', mutedAt.every(silent) && (await tones(b)).join() === others('g1'), line(mutedAt[1]))
  await b.shot('3-b-group-talk')
  await c.click('call-mute')
  await a.click('call-mute')
  const hostMuted = await waitMembers(b, (list) => find(list, 'Анна').muted && !find(list, 'Вера').muted)
  await sleep(500)
  report.check('Анна выключила свой: остальные слышат друг друга, только без неё', find(hostMuted, 'Анна').muted && (await tones(b)).join() === others('g3') && (await tones(c)).join() === others('g2'), line(hostMuted))
  await a.click('call-mute')

  // Другой микрофон у Анны: подставных три, тон у нового другой
  await a.eval('window.callSpy.tone = 2230')
  const options = await a.eval(`[...${q('call-mic')}.options].map((option) => option.value)`)
  await a.choose('call-mic', options[options.length - 1])
  await sleep(1500)
  report.check('Анна сменила микрофон: все слышат новый', (await tones(b, [500, 870, 1330, 2230])).join() === '1330+2230', (await tones(b, [500, 870, 1330, 2230])).join())
  toneOf.g1 = 2230

  // ---------------------------------------------------------------
  report.step('22. Войти позже, выйти и вернуться, убрать')
  await d.clickSel(chatItem(address.g1))
  report.check('отказавшемуся звонок больше не предлагают, но в чате видно, что он идёт', (await d.waitFor(`!!${q('going-notice')}`, 'полоса в чате').catch(() => false)) && !(await d.has('call-offer')))
  await d.shot('3-d-going-notice')
  await d.click('going-join')
  const joined = await d.waitPanel(talking)
  await sleep(1000)
  report.check('Глеб вошёл сам и слышит всех троих', talking(joined) && (await tones(d)).join() === others('g2', 'g3', 'g1'), brief(joined) + ', ' + (await tones(d)).join() + ' Гц')
  report.check('и остальные слышат его', (await tones(b)).join() === others('g3', 'g4', 'g1'), (await tones(b)).join() + ' Гц')
  const strangers = await waitMembers(b, here('Анна', 'Вы', 'Вера', 'Глеб'))
  report.check('Борис видит Глеба по имени, хотя они не знакомы', find(strangers, 'Глеб').known === false && find(strangers, 'Вера').known === true, line(strangers))
  await a.shot('3-a-group-full')

  await clickMember(a, 'Глеб', 'call-member-remove')
  const removed = await d.waitPanel(over('removed'))
  await sleep(500)
  report.check('Анна убрала Глеба: ему сказано, и войти снова он не может', over('removed')(removed) && !(await d.has('going-notice')) && !(await d.has('call-back')), brief(removed))
  await d.click('call-close')

  await c.click('call-end')
  const left = await c.waitPanel(over('hangup'))
  await waitMembers(a, (list) => find(list, 'Вера').reason === 'hangup')
  report.check('Вера вышла: остальные разговаривают', over('hangup')(left) && talking(await a.panel()) && talking(await b.panel()))
  await c.click('call-back')
  report.check('и вернулась', talking(await c.waitPanel(talking)) && here('Вы', 'Борис', 'Вера')(await waitMembers(a, here('Вы', 'Борис', 'Вера'))))
  await sleep(1000)
  report.check('после возвращения её слышно, и она слышит всех', (await tones(b)).join() === others('g3', 'g1') && (await tones(c)).join() === others('g2', 'g1'), (await tones(c)).join() + ' Гц')

  c.child.kill() // приложение упало, ничего не сказав
  await c.exited
  const gone = await waitMembers(a, (list) => ['lost', 'failed'].includes(find(list, 'Вера').reason), 60000)
  report.check('у Веры упало приложение: у Анны она ушла из звонка, разговор идёт', find(gone, 'Вера').stage === 'ended' && talking(await a.panel()) && talking(await b.panel()), line(gone))
  c = await open('g3')
  const offered = await c.waitFor(`!!${q('call-offer')}`, 'предложение войти', 60000).catch(() => false)
  report.check('она открыла его снова: окно само предлагает войти', offered)
  await c.shot('3-c-offer')
  await c.click('call-offer-join')
  report.check('и входит', talking(await c.waitPanel(talking)) && !(await c.has('call-offer')))

  await a.click('call-end')
  const ends = []
  for (const app of [a, b, c]) ends.push(await app.waitPanel(over('hangup')))
  report.check('Анна завершила: звонок окончен у всех, вернуться некуда', ends.every(over('hangup')) && !(await b.has('call-back')) && !(await c.has('call-back')), ends.map(brief).join('; '))
  await sleep(300)
  const rest = []
  for (const app of [a, b, c, d]) rest.push(await app.leftovers())
  report.check('микрофоны выключены, соединения закрыты', rest.every((one) => one.mics === 0 && one.lines === 0), rest.map((one) => one.mics + '/' + one.lines).join(', '))
  for (const app of [a, b, c, d]) await app.waitPanel((panel) => panel === null, 8000)

  // ---------------------------------------------------------------
  report.step('23. Видео в групповом звонке: разговор вдвоём с видео становится групповым')
  const shownText = (app) => app.eval(`(document.querySelector('[data-testid="call-shown"]') || {}).textContent || ''`)
  const waitShown = async (app, text, timeout = 10000) => {
    const started = Date.now()
    let last = ''
    while (Date.now() - started < timeout) {
      last = await shownText(app)
      if (last.endsWith(text)) return last
      await sleep(100)
    }
    return last
  }
  for (const id of NAMES) await apps[id].eval(`window.callSpy.paint = ${JSON.stringify(PAINT[id])}`)

  await b.clickSel(chatItem(address.g1))
  await b.click('video-call-button')
  await a.waitPanel((panel) => panel !== null && panel.stage === 'incoming')
  await a.click('call-accept-video')
  await b.waitVideo((v) => v.peer && v.frames > 10)
  await a.waitVideo((v) => v.peer && v.frames > 10)
  report.check('звонил Борис, видео у обоих', talking(await a.waitPanel(talking)) && (await a.panel()).large && (await b.panel()).large)
  await a.click('call-add')
  report.check('Анна добавляет людей: предупреждения, что камеры выключатся, больше нет', (await a.waitFor(`!!${q('gather-hint')}`, 'окно выбора').catch(() => false)) && !(await a.has('gather-video')))
  await pick(a, 'g3')
  await a.shot('3-a-add')
  // Идёт ли звук к Борису без перерыва: самый долгий промежуток между приходами
  await b.eval(`(() => {
    const line = window.callSpy.lines[window.callSpy.lines.length - 1]
    const watch = (window.callGap = { last: 0, at: performance.now(), worst: 0 })
    const look = async () => {
      for (const item of (await line.getStats()).values()) {
        if (item.type !== 'inbound-rtp' || item.kind !== 'audio') continue
        const now = performance.now()
        if (item.packetsReceived > watch.last) { watch.worst = Math.max(watch.worst, watch.last === 0 ? 0 : now - watch.at); watch.last = item.packetsReceived; watch.at = now }
      }
      if (line.connectionState === 'connected') setTimeout(look, 20)
    }
    look()
    return true
  })()`)
  const before = [(await a.leftovers()).calls, (await b.leftovers()).calls]
  await a.click('gather-submit')
  await c.waitPanel(asks)
  await c.click('call-accept')
  await c.waitPanel(talking)
  await sleep(1500)
  const all = [await tones(a), await tones(b), await tones(c)]
  report.check('все трое слышат друг друга', all[0].join(' и ') === others('g2') + ' и ' + others('g3') && all[1].join() === others('g1', 'g3') && all[2].join() === others('g1', 'g2'), all.map((list) => list.join(' и ')).join('; '))
  const gap = await b.eval('window.callGap.worst')
  const after = [(await a.leftovers()).calls, (await b.leftovers()).calls]
  report.check('соединение Анны с Борисом прежнее, звук не прерывался', after[0] === before[0] + 1 && after[1] === before[1] && gap < 200, 'самый долгий промежуток ' + Math.round(gap) + ' мс')
  const kept = [await a.video(), await b.video()]
  report.check(
    'камеры Анны и Бориса не выключились, и окно не пишет, что выключатся',
    kept.every((v) => v.live.length === 1) && !(await a.has('call-video-dropped')) && !(await b.has('call-video-dropped')),
    kept.map((v) => v.live.length).join(', ')
  )
  const seen = [await waitColor(a, 'жёлтый'), await waitColor(b, 'красный'), await waitColor(c, 'красный')]
  report.check('Анна видит Бориса, Борис — Анну, и Вера, у которой камера выключена, — Анну', seen.join() === 'жёлтый,красный,красный', seen.join(', '))
  report.check('подписано, чья картинка', (await waitShown(c, 'Анна')) === 'На видео: Анна' && (await waitShown(a, 'Борис')) === 'Борис', (await shownText(c)) + ' / ' + (await shownText(a)))
  const faces = await a.eval(`[...document.querySelectorAll('[data-testid="call-face"]')].length`)
  report.check('у Анны под видео кружки всех троих', faces === 3, String(faces))
  report.check(
    'у Веры есть кнопки камеры и показа экрана, а людей добавляет только Анна',
    (await c.eval(`!!${q('call-camera')} && !${q('call-camera')}.disabled && !!${q('call-screen')} && !${q('call-screen')}.disabled`)) && (await a.has('call-add')) && !(await b.has('call-add')) && !(await c.has('call-add'))
  )
  await a.shot('3-a-group-video')
  await c.shot('3-c-group-video')

  // Тоны звучат без перерыва, и говорят все сразу: крупно остаётся тот, кто стоял, пока он не замолчит
  await a.click('call-mute')
  const toBoris = await waitColor(c, 'жёлтый')
  report.check('Анна выключила микрофон: у Веры крупно Борис, он говорит', toBoris === 'жёлтый' && (await waitShown(c, 'Борис')) === 'На видео: Борис', toBoris + ' / ' + (await shownText(c)))
  report.check('а Борису себя не показывают: он видит Анну', (await waitColor(b, 'красный')) === 'красный', await colorOf(b))

  await c.click('call-camera')
  await c.waitVideo((v) => v.live.length === 1)
  await b.click('call-mute')
  const toVera = [await waitColor(a, 'пурпурный'), await waitColor(b, 'пурпурный'), await waitColor(c, 'жёлтый')]
  report.check('Вера включила камеру, Борис замолчал: у Анны и Бориса крупно Вера, сама Вера видит Бориса', toVera.join() === 'пурпурный,пурпурный,жёлтый', toVera.join(', '))
  await c.shot('3-c-group-own')

  const SOURCE = '[data-testid="screen-source"]'
  await b.click('call-screen')
  await b.waitFor(`[...document.querySelectorAll('${SOURCE} img')].filter((img) => img.complete && img.naturalWidth > 0).length === 2`, 'список экранов и окон')
  await b.clickSel(`${SOURCE}[data-kind="window"]`)
  const toWindow = [await waitColor(a, 'синий'), await waitColor(c, 'синий'), await waitColor(b, 'пурпурный')]
  const screenNote = await waitShown(c, 'Борис показывает экран')
  report.check('Борис показывает окно: его видят Анна и Вера, а сам он — Веру', toWindow.join() === 'синий,синий,пурпурный', toWindow.join(', '))
  // Вера с камерой, у неё видео крупно: подпись без «На видео»
  report.check('подписано, кто показывает', screenNote === 'Борис показывает экран' && (await waitShown(a, 'Борис показывает экран')) === 'Борис показывает экран', screenNote)
  const shareCamera = await b.video()
  report.check('камера Бориса на время показа выключилась', shareCamera.live.length === 0, String(shareCamera.live.length))
  await a.shot('3-a-group-screen')
  await b.click('call-screen')
  const back = [await waitColor(a, 'пурпурный'), await waitColor(c, 'красный')]
  report.check('Борис остановил показ: у Анны снова Вера, у Веры — Анна', back.join() === 'пурпурный,красный', back.join(', '))

  const grown = await packets(b)
  await b.click('call-collapse')
  await b.send('пишу во время группового')
  await a.click('call-collapse')
  await a.clickSel(chatItem(address.g2))
  report.check('писать во время звонка можно', (await a.waitMessage('пишу во время группового')) !== null && (await packets(b)) > grown)
  await b.click('call-end')
  await c.click('call-end')
  report.check('вышли все: звонок Анны окончен сам', over('hangup')(await a.waitPanel(over('hangup'), 10000)))
  await sleep(300)
  const camsLeft = [await a.leftovers(), await b.leftovers(), await c.leftovers()]
  report.check('камеры и показ экрана выключены у всех', camsLeft.every((one) => one.cams === 0 && one.screens === 0), camsLeft.map((one) => one.cams + '/' + one.screens).join(', '))
  for (const id of NAMES) await apps[id].eval('window.callSpy.paint = null')

  // ---------------------------------------------------------------
  report.step('24. Никто не ответил, микрофон не включился')
  await a.waitPanel((panel) => panel === null, 8000)
  await b.waitPanel((panel) => panel === null, 8000)
  await a.menu('gather-button')
  await pick(a, 'g2', 'g4')
  await a.click('gather-submit')
  await b.waitPanel(asks)
  await d.waitPanel(asks)
  await b.click('call-end')
  await d.click('call-end')
  const nobody = await a.waitPanel(over('nobody'))
  report.check('отказались оба: плашка с причинами остаётся, пока её не закроют', over('nobody')(nobody) && find(await members(a), 'Борис').reason === 'declined', brief(nobody) + ' — ' + line(await members(a)))
  await a.shot('3-a-nobody')
  await a.click('call-close')
  await a.eval(`window.callSpy.deny = 'NotFoundError'`)
  await a.menu('gather-button')
  await pick(a, 'g2')
  await a.click('gather-submit')
  const deaf = await a.waitPanel((panel) => panel !== null && panel.stage === 'refused')
  report.check('микрофона нет: звонок не начался, окно объясняет, Борису не звонили', deaf !== null && deaf.stage === 'refused' && /Микрофон не найден/.test(deaf.error) && (await b.panel()) === null, brief(deaf))
  for (const app of [a, b, c, d]) await stop(app)
}

module.exports.NAMES = NAMES
module.exports.voice = voice
module.exports.PAINT = PAINT
module.exports.colorOf = colorOf
module.exports.waitColor = waitColor
