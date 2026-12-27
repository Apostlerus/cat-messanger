// Звонки между телефоном и настоящим Kot на компьютере: часть 22 проверки на эмуляторе (scripts/androidtest.js).
//
// На компьютере работают два окна Kot, как в npm run selftest: скрытые, вместо микрофона тон, вместо камеры сплошной
// цвет, в колонки не идёт ничего. У телефона вместо микрофона свой тон, а камера — та, что рисует эмулятор.
// Слышно ли телефон, видно по тонам в окне; слышит ли он сам — по замерам WebRTC, которые отладочная сборка пишет в журнал.
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const electron = require('electron')
const h = require('../test/helpers')
const { SPY } = require('./selftestspy')
const { voice, colorOf, PAINT } = require('./selftest-group')

const ROOT = path.join(__dirname, '..')
const PHONE = 440

const q = (testId) => `document.querySelector('[data-testid="${testId}"]')`

// Окно Kot на компьютере. Команды — те же, что у самопроверки (electron/main.js, listenSelftest)
class Window {
  constructor(name, bootstrap) {
    this.name = name
    this.pending = new Map()
    this.next = 1
    fs.rmSync(path.join(ROOT, '.data', 'app-selftest-' + name), { recursive: true, force: true })
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    const nodes = bootstrap.map(({ host, port }) => host + ':' + port).join(',')
    this.child = spawn(electron, [ROOT, '--name', 'selftest-' + name, '--hidden', '--selftest', '--bootstrap', nodes], { env, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
    this.exited = new Promise((resolve) => this.child.once('exit', resolve))
    this.booted = new Promise((resolve) => (this.onBooted = resolve))
    this.ready = new Promise((resolve, reject) => {
      this.child.on('message', (message) => {
        if (message.event === 'booted') return this.onBooted(message.profile)
        if (message.event === 'ready') return resolve()
        if (message.event === 'failed') return reject(new Error(message.text))
        const request = this.pending.get(message.id)
        if (request === undefined) return
        this.pending.delete(message.id)
        if (message.ok) request.resolve(message.value)
        else request.reject(new Error(message.error))
      })
      this.exited.then((code) => reject(new Error('окно ' + name + ' закрылось, код ' + code)))
    })
  }

  command(message) {
    const id = this.next++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.child.send({ id, ...message })
    })
  }

  eval(code) {
    return this.command({ cmd: 'eval', code })
  }

  async until(code, ms = 20000) {
    const till = Date.now() + ms
    for (;;) {
      const value = await this.eval(code)
      if (value) return value
      if (Date.now() > till) return null
      await h.sleep(200)
    }
  }

  async click(testId, ms) {
    if (!(await this.until(`(() => { const el = ${q(testId)}; return !!el && !el.disabled })()`, ms))) throw new Error(this.name + ': нет кнопки ' + testId)
    await this.eval(`${q(testId)}.click()`)
  }

  async request(method, params) {
    const reply = await this.eval(`window.bridge.request(${JSON.stringify(method)}, ${JSON.stringify(params)})`)
    if (!reply.ok) throw new Error(this.name + ': ' + reply.error)
    return reply.result
  }

  // Завести человека. tone — его «голос», paint — цвет его камеры
  async start(name, tone, paint) {
    await this.ready
    await this.click('setup-create')
    await this.booted
    await this.eval(SPY)
    await this.eval(voice(tone))
    await this.eval(`window.callSpy.paint = ${JSON.stringify(paint)}`)
    await this.request('profile.rename', { name })
  }

  panel() {
    return this.eval(`(() => {
      const el = ${q('call-panel')} || ${q('call-stage')}
      return el === null ? null : { stage: el.dataset.stage, line: el.dataset.line, reason: el.dataset.reason, title: (el.querySelector('[data-testid="call-title"]') || {}).textContent || '' }
    })()`)
  }

  // Что видно на компьютере, когда звонок не дошёл: сам звонок, на связи ли телефон и что пошло не так
  about() {
    return this.eval(`(() => {
      const text = (id) => (document.querySelector('[data-testid="' + id + '"]') || {}).textContent
      const state = ${q('chat-state')}
      return { call: text('call-panel') || text('call-stage'), error: text('call-error'), chat: state && state.dataset.state, shown: state && state.textContent }
    })()`)
  }

  async wait(test, ms = 25000) {
    const till = Date.now() + ms
    for (;;) {
      const panel = await this.panel()
      if (test(panel) || Date.now() > till) return panel
      await h.sleep(200)
    }
  }

  // Какие тоны слышны по каждому живому соединению
  hears(tones) {
    return this.eval(`window.callSpy.tones(${JSON.stringify(tones)})`)
  }

  async quit() {
    this.command({ cmd: 'quit' }).catch(() => {})
    await Promise.race([this.exited, h.sleep(8000)])
    if (this.child.exitCode === null) this.child.kill()
  }
}

const talking = (panel) => panel !== null && panel.stage === 'active' && panel.line === 'talking'
const incoming = (panel) => panel !== null && panel.stage === 'incoming'
const ended = (panel) => panel === null || panel.stage === 'ended'

module.exports = async function calls({ bootstrap, address, tools }) {
  // Стоят ли кнопки звонка рядом, не заходя друг на друга: появившаяся посреди звонка могла остаться без места
  const inRow = (ids) => {
    const boxes = ids.map((id) => (screen().find((one) => one.id === id) || { box: [0, 0, 0, 0] }).box)
    const least = Math.round((Math.min(...shown()) / 412) * 58)
    return { ok: boxes.every(([left, , right], i) => right - left >= least && (i === 0 || left >= boxes[i - 1][2])), text: JSON.stringify(boxes) }
  }
  const { reader, shell, see, need, tap, gone, type, back, key, check, shot, notices, screen, open, points, pick, turn, buttons, shown, covered, squeezed, allow, refuse, configure, apiLevel } = tools
  const deny = (name) => shell(`pm revoke ${tools.APP} android.permission.${name}`, { quiet: true })
  const grant = (name) => shell(`pm grant ${tools.APP} android.permission.${name}`)
  // Последний замер телефона: по одному на соединение
  const measured = () => {
    const last = new Map()
    for (const line of shell('logcat -d -t 60 -s Kot:I').split('\n')) {
      if (!line.includes('звонок: замер {')) continue
      const now = JSON.parse(line.split('звонок: замер ')[1])
      last.set(now.line, now)
    }
    return [...last.values()]
  }
  // KOT_CALLS=video,group — только эти куски: voice, video, side, ring, lock, group, guest, hush, deny, code
  const wanted = process.env.KOT_CALLS ? process.env.KOT_CALLS.split(',') : null
  const piece = (name) => wanted === null || wanted.includes(name)
  // Телефон слышит: за четыре секунды звука прибавилось в каждом соединении. want — сколько соединений
  const phoneHears = async (want) => {
    const sound = (one) => (one['inbound-audio'] || {}).totalAudioEnergy || 0
    for (let i = 0; i < 5; i++) {
      const before = measured()
      await h.sleep(4500)
      const after = measured()
      if (after.length === want && after.every((one) => sound(one) > sound(before.find(({ line }) => line === one.line) || {}))) return true
    }
    return false
  }
  const lostOnce = () => {
    const lines = shell('logcat -d -s Kot:W').split('\n').filter((line) => line.includes('показываю снова'))
    if (lines.length > 0) console.log('       (Android терял уведомление о звонке, Kot показал его снова: ' + lines.length + ')')
  }
  // Сколько на экране точек такого цвета, доля от всех
  const share = ([r, g, b]) => {
    const { data } = points()
    let near = 0
    let all = 0
    for (let at = 0; at < data.length; at += 4 * 97) {
      all++
      if (Math.hypot(data[at] - r, data[at + 1] - g, data[at + 2] - b) < 90) near++
    }
    return near / all
  }
  const sees = (color, part) => h.until(async () => share(color) > part, 25000)
  const toChats = async () => {
    for (let i = 0; i < 4 && !screen().some((one) => one.id === 'add-button'); i++) await back()
  }
  // Разрешает всё, о чём спросит Android; возвращает, сколько раз он спросил
  const allowBoth = async () => {
    let times = 0
    while (times < 2 && (await allow(5000))) times++
    return times
  }

  // Свои папки у каждого эмулятора: проверка может идти на нескольких сразу
  const one = new Window('phone1-' + tools.on, bootstrap)
  const two = new Window('phone2-' + tools.on, bootstrap)
  try {
    reader(true)
    await Promise.all([one.start('Рыжик', 870, PAINT.g1), two.start('Мурка', 1330, PAINT.g2)])
    for (const window of [one, two]) {
      await toChats()
      const chat = await window.request('chats.create', { address })
      const invite = await window.request('chats.invite', { id: chat.id })
      await tap('add-button')
      await tap('join-button')
      await type('join-invite', invite)
      await tap('join-submit')
      await need('message-input', 60000)
      await window.until(`(() => { const el = document.querySelector('[data-testid="chat-item"][data-chat-id="${chat.id}"]'); if (el) el.click(); return !!el })()`)
    }
    await toChats()
    // Журнал бывает занят и не очищается: проверке это не мешает
    shell('logcat -c', { quiet: true })
    deny('RECORD_AUDIO')
    deny('CAMERA')
    open()
    await need('chats', 60000)

    if (!piece('voice')) grant('RECORD_AUDIO')
    if (!piece('video')) grant('CAMERA')

    if (piece('voice')) {
      // ---- голос, звонит телефон
      await tap({ text: 'Рыжик' })
      check('в шапке чата есть трубка и камера', (await see('call-button', 30000)) !== null && (await see('video-call-button', 1000)) !== null)
      shot('60-трубка')
      await tap('call-button')
      check('Android спросил о микрофоне, о камере — нет', (await allowBoth()) === 1)
      check('экран звонка открылся', (await see('call-screen', 15000)) !== null)
      check('на компьютере звонит', incoming(await one.wait(incoming)))
      shot('61-гудки')
      await one.click('call-accept')
      check('ответили: разговор начался', talking(await one.wait(talking)) && (await see({ id: 'call-status', text: '0:0' }, 15000)) !== null)
      await h.sleep(1500)
      const heard = await one.hears([PHONE, 870, 1330])
      check('компьютер слышит телефон, и только его', JSON.stringify(heard) === JSON.stringify([[PHONE]]), JSON.stringify(heard))
      check('телефон слышит компьютер', await phoneHears(1), JSON.stringify(measured()).slice(0, 300))
      shot('62-разговор')
      await tap('call-mute')
      check('микрофон выключен — тишина', await h.until(async () => (await one.hears([PHONE]))[0].length === 0, 8000))
      await tap('call-mute')
      check('включён — слышно снова', await h.until(async () => (await one.hears([PHONE]))[0].length === 1, 8000))
      if (screen().some((node) => node.id === 'call-route')) {
        await tap('call-route')
        check('звук ушёл в динамик', await h.until(() => shell('logcat -d -s Kot:I').includes('звонок: звук speaker'), 8000))
      } else console.log('       у эмулятора один выход звука, выбирать не из чего')
      await back()
      check('«Назад» сворачивает звонок в полосу, а разговор идёт', (await see('call-bar', 8000)) !== null && talking(await one.panel()))
      shot('63-полоса')
      key('HOME')
      await h.sleep(6000)
      check('Kot свёрнут — телефон слышно, в шторке разговор', (await one.hears([PHONE]))[0].length === 1 && notices().some((note) => note.title.includes('Рыжик')), JSON.stringify(notices()))
      open()
      await tap('call-bar', 20000)
      await tap('call-end')
      check('трубку положили: на компьютере разговор окончен', ended(await one.wait(ended)))
      check('экран звонка закрылся сам', await gone('call-screen', 12000))
      check('микрофон отпущен: службы звонка нет', await h.until(() => !shell('dumpsys activity services ' + tools.APP).includes('KotCallService'), 8000))
    }
    if (piece('video')) {
      // ---- видео
      await toChats()
      await tap({ text: 'Рыжик' })
      await one.wait((panel) => panel === null, 15000)
      await tap('video-call-button')
      check('для видео Android спросил о камере', (await allowBoth()) === 1)
      check('на компьютере видеозвонок', incoming(await one.wait(incoming)) && (await one.until(`!!${q('call-accept-video')}`, 5000)) === true)
      await one.click('call-accept-video')
      check('разговор начался', talking(await one.wait(talking)))
      check('на телефоне видно собеседника во весь экран', await sees(PAINT.g1, 0.35), String(share(PAINT.g1)))
      check('и себя в углу', (await see('call-own', 5000)) !== null)
      check('на компьютере видно камеру телефона', (await one.until(`(() => { const el = ${q('call-picture')}; return !!el && el.videoWidth > 0 && el.getVideoPlaybackQuality().totalVideoFrames > 10 })()`, 20000)) === true)
      shot('64-видео')
      const row = inRow(['call-camera', 'call-flip', 'call-mute', 'call-end'])
      check('кнопки видеозвонка стоят в ряд, у каждой есть место под подпись', row.ok, row.text)
      await one.click('call-camera')
      check('собеседник выключил камеру — так и сказано', (await see({ id: 'call-picture-off', exact: 'Камера собеседника выключена' }, 10000)) !== null && (await gone('call-picture', 5000)))
      shot('64-его-камера-выключена')
      await one.click('call-camera')
      check('включил — его видно снова, а надписи нет', (await sees(PAINT.g1, 0.35)) && (await gone('call-picture-off', 5000)))
      await tap('call-camera')
      check('камеру выключили: у собеседника картинки нет, а его видно', (await one.until(`(() => { const el = ${q('call-picture')}; return !el || el.srcObject === null || window.callSpy.cams.some((stream) => stream.getTracks().includes(el.srcObject.getVideoTracks()[0])) })()`, 10000)) === true && (await gone('call-own', 8000)) && (await sees(PAINT.g1, 0.35)))
      await one.click('call-end')
      check('собеседник положил трубку: видео закрылось', await gone('call-picture', 12000))
      await gone('call-screen', 12000)
    }
    if (piece('side')) {
      // ---- телефон лежит на боку, и шрифт крупный: в этом положении места меньше всего
      const seen = (place, ids) => {
        const lost = covered(ids)
        const bad = squeezed()
        check(place + ': всё видно, ничего не налезает', lost.length === 0 && bad.length === 0, JSON.stringify({ lost, bad }))
      }
      shell('settings put system font_scale 1.5')
      const three = buttons(true)
      try {
        await h.sleep(4000)
        open()
        await need('chat-item', 30000)
        await turn(1)
        await one.wait((panel) => panel === null, 15000)
        await one.click('video-call-button')
        await need('call-accept', 20000)
        await h.sleep(800)
        seen('входящий на боку', ['call-title', 'call-status', 'call-end', 'call-accept', 'call-accept-video'])
        shot('74-на-боку-входящий')
        await tap('call-accept')
        check('на видеозвонок ответили голосом: собеседника видно, своя камера выключена', talking(await one.wait(talking)) && (await sees(PAINT.g1, 0.2)) && !screen().some((node) => node.id === 'call-own'), String(share(PAINT.g1)))
        seen('разговор на боку', ['call-hide', 'call-camera', 'call-mute', 'call-end'])
        shot('74-на-боку-видео')
        const before = share(PAINT.g1)
        await tap('call-bars')
        check('нажатие на видео прячет полосы: картинки видно больше', (await gone('call-end', 5000)) && (await sees(PAINT.g1, before + 0.1)), before + ' → ' + share(PAINT.g1))
        shot('74-полосы-спрятаны')
        await tap('call-bars')
        check('ещё одно возвращает', (await see('call-end', 5000)) !== null)
        await tap('call-camera')
        const own = await see('call-own', 10000)
        await h.sleep(1500)
        check('своя картинка в углу: не под кнопками Android и не под верхней полосой', own !== null && covered(['call-own']).length === 0 && (await need('call-own')).box[1] >= (await need('call-status')).box[3])
        const row = inRow(['call-camera', 'call-flip', 'call-mute', 'call-end'])
        check('кнопки видеозвонка на боку стоят в ряд, у каждой есть место', row.ok, row.text)
        shot('74-на-боку-обе-камеры')
        await tap('call-camera')
        await one.click('call-camera')
        await gone('call-picture', 10000)
        await h.sleep(800)
        seen('голосовой на боку', ['call-title', 'call-status', 'call-hide', 'call-mute', 'call-end'])
        shot('74-на-боку-голос')
        await turn(0)
        check('повернули посреди разговора — он идёт дальше', talking(await one.panel()) && (await see('call-end', 5000)) !== null)
        await h.sleep(500)
        seen('он же, телефон стоит', ['call-title', 'call-status', 'call-mute', 'call-end'])
        shot('74-стоит-крупный')
        await tap('call-end')
        await one.wait(ended)
        await gone('call-screen', 12000)
      } finally {
        shell('settings put system font_scale 1.0')
        shell('settings put system user_rotation 0')
        buttons(three)
        await h.sleep(4000)
        open()
        await need('chats', 30000)
      }
    }
    if (piece('ring')) {
      // ---- входящий: окно открыто, потом свёрнуто
      await one.wait((panel) => panel === null, 15000)
      await one.click('call-button')
      check('Kot на экране: звонок открылся в нём', (await see('call-accept', 20000)) !== null && (await see({ id: 'call-title', text: 'Рыжик' }, 2000)) !== null)
      shot('65-входящий')
      await tap('call-end')
      check('отказ дошёл', (await one.wait((panel) => ended(panel) || panel.reason === 'declined')) !== undefined && ended(await one.wait(ended)))
      await gone('call-screen', 12000)
      key('HOME')
      await h.sleep(1500)
      await one.wait((panel) => panel === null, 15000)
      await one.click('call-button')
      check('Kot свёрнут: уведомление с кнопками', await h.until(() => notices().some((note) => note.title.includes('Рыжик') && note.buttons.length >= 2), 20000), JSON.stringify(notices()))
      // Плашка выезжает не сразу, а на слабом эмуляторе и вовсе через несколько секунд
      await h.sleep(4000)
      shot('66-уведомление')
      await one.click('call-end')
      check('собеседник передумал: остался пропущенный', await h.until(() => notices().some((note) => /[Пп]ропущен/.test(note.title + note.text)), 15000), JSON.stringify(notices()))
      await one.wait((panel) => panel === null, 15000)
    }
    // ---- входящий: телефон заперт
    if (piece('lock')) {
      key('HOME')
      // Сменилось оформление Android — и Android 16 теряет первое уведомление о звонке. Проще всего сменить кнопки внизу
      // экрана. Терять система может только то оформление, что уже держит в памяти, поэтому сначала короткий звонок
      const three = buttons(false)
      const locked = () => /mDreamingLockscreen=true|KeyguardShowing=true|mShowing=true|showing=true/.test(shell('dumpsys window; dumpsys trust; dumpsys activity activities | grep -i keyguard'))
      shell('locksettings set-pin 1111', { quiet: true })
      try {
        await h.sleep(2000)
        await one.click('call-button')
        const seen = await h.until(() => notices().some((note) => note.buttons.length >= 2), 20000)
        await one.click('call-end')
        await one.wait(ended)
        check('позвонили и передумали: уведомление пришло и ушло', seen && (await h.until(() => !notices().some((note) => note.buttons.length >= 2), 10000)))
        await one.wait((panel) => panel === null, 15000)
        shell('input keyevent KEYCODE_SLEEP')
        buttons(true)
        await h.sleep(3000)
        await one.click('call-button')
        const lit = await h.until(() => /mWakefulness=Awake/.test(shell('dumpsys power')), 20000)
        const over = await h.until(() => /KotCallActivity/.test(shell('dumpsys activity activities | grep -i resumed')), 10000)
        check('телефон заперт: экран зажёгся, звонок поверх замка', lit && over, JSON.stringify({ lit, over, computer: await one.about(), notices: notices() }))
        await need({ text: 'Ответить' })
        await h.sleep(1000)
        shot('67-поверх-замка')
        lostOnce()
        await tap({ text: 'Ответить' })
        check('ответили, не отпирая', talking(await one.wait(talking)))
        await h.sleep(1500)
        check('и телефон слышно', (await one.hears([PHONE]))[0].length === 1 && (await phoneHears(1)))
        check('замок не снят', locked())
        // Этот экран рисует сам Android, а не React Native: общих кнопок и отступов у него нет, поэтому смотрим отдельно
        const labels = ['Выключить микрофон', 'Динамик', 'Завершить', 'Открыть Kot']
        const level = (place, name) => {
          const lost = covered(labels.map((exact) => ({ exact })))
          const nodes = screen()
          const [mute, speaker, end, kot] = labels.map((label) => (nodes.find((node) => node.text === label) ?? { box: [] }).box)
          const even = (a, b) => a.length === 4 && a[1] === b[1] && a[3] === b[3]
          check(place + ': кнопки видны целиком, а в ряду одной высоты', lost.length === 0 && even(mute, speaker) && even(end, kot), JSON.stringify({ lost, mute, speaker, end, kot }))
          shot(name)
        }
        level('поверх замка', '68-разговор-поверх-замка')
        buttons(false)
        await h.sleep(2000)
        await tap({ exact: 'Выключить микрофон' })
        const off = (await see({ exact: 'Включить микрофон' }, 10000)) !== null
        await tap({ exact: 'Включить микрофон' })
        check('оформление Android сменилось посреди разговора: микрофон выключается и включается', off && (await see({ exact: 'Выключить микрофон' }, 10000)) !== null)
        lostOnce()
        buttons(true)
        await turn(1)
        level('на боку', '68-замок-на-боку')
        await turn(0)
        shell('settings put system font_scale 1.5')
        await h.sleep(4000)
        level('с крупным шрифтом', '68-замок-крупный')
        await turn(1)
        level('с крупным шрифтом на боку', '68-замок-крупный-на-боку')
        await turn(0)
        shell('input keyevent KEYCODE_SLEEP')
        await h.sleep(5000)
        check('экран погас, разговор идёт', (await one.hears([PHONE]))[0].length === 1)
        await one.click('call-end')
        await one.wait(ended)
      } finally {
        shell('settings put system font_scale 1.0')
        shell('settings put system user_rotation 0')
        // Сначала отпереть, потом снять ПИН: иначе Android оставляет на экране набор кода, которого уже нет. На занятом
        // компьютере набор появляется не сразу, и цифры пропадают: пробуем снова, пока не отопрётся
        for (let i = 0; i < 4; i++) {
          shell('input keyevent KEYCODE_WAKEUP')
          shell('wm dismiss-keyguard')
          await h.sleep(1500)
          shell('input text 1111')
          shell('input keyevent KEYCODE_ENTER')
          if (await h.until(() => !locked(), 4000)) break
        }
        shell('locksettings clear --old 1111', { quiet: true })
        shell('input keyevent KEYCODE_WAKEUP')
        shell('wm dismiss-keyguard')
        buttons(three)
        await h.sleep(1500)
      }
    }
    if (piece('group')) {
      // ---- групповой, держит телефон
      open()
      await toChats()
      await one.wait((panel) => panel === null, 15000)
      await tap('add-button')
      await tap('gather-button')
      await need('gather-sheet')
      for (const name of ['Рыжик', 'Мурка']) await tap({ text: name })
      shot('69-кого-позвать')
      await tap('gather-submit')
      check('звонят обоим', incoming(await one.wait(incoming)) && incoming(await two.wait(incoming)))
      await one.click('call-accept')
      await two.click('call-accept')
      check('все трое в разговоре', talking(await one.wait(talking)) && talking(await two.wait(talking)))
      await h.sleep(2500)
      const [first, second] = [await one.hears([PHONE, 870, 1330]), await two.hears([PHONE, 870, 1330])]
      check('каждый слышит телефон и другого, а себя — нет', JSON.stringify([first, second]) === JSON.stringify([[[PHONE, 1330]], [[PHONE, 870]]]), JSON.stringify([first, second]))
      check('телефон слышит обоих', (await phoneHears(2)) && measured().every((line) => line.mixed > 100), JSON.stringify(measured().map(({ line, mixed }) => [line, mixed])))
      await tap('call-mute')
      await h.sleep(1500)
      const quiet = [await one.hears([PHONE, 870, 1330]), await two.hears([PHONE, 870, 1330])]
      check('телефон выключил свой микрофон: участники слышат друг друга, только без него', JSON.stringify(quiet) === JSON.stringify([[[1330]], [[870]]]), JSON.stringify(quiet))
      await tap('call-mute')
      shot('70-групповой')
      await turn(1)
      const lost = covered(['call-title', 'call-status', 'call-member', 'call-camera', 'call-mute', 'call-end'])
      check('телефон положили на бок: люди сбоку от названия, всё видно', lost.length === 0 && squeezed().length === 0, JSON.stringify([lost, squeezed()]))
      const half = (await need('call-members')).box[0] / shown()[0]
      check('и столбцы поделили экран поровну', Math.abs(half - 0.5) < 0.04, 'люди начинаются на ' + half.toFixed(3) + ' ширины')
      shot('70-групповой-на-боку')
      await turn(0)
      await one.click('call-camera')
      check('камеру участника видно на телефоне', await sees(PAINT.g1, 0.3), String(share(PAINT.g1)))
      check('и телефон пересылает её другому', await h.until(async () => (await colorOf(two)) === 'красный', 20000), await colorOf(two))
      shot('71-групповой-видео')
      await tap('call-end')
      check('держащий вышел — звонок окончен у всех', ended(await one.wait(ended)) && ended(await two.wait(ended)))
      await gone('call-screen', 12000)
    }
    if (piece('guest')) {
      // ---- групповой, держит компьютер: телефон в нём участник
      const mate = await one.request('chats.create', { address: (await two.booted).address })
      await two.request('chats.join', { invite: await one.request('chats.invite', { id: mate.id }) })
      open()
      await toChats()
      await one.wait((panel) => panel === null, 15000)
      await one.click('menu-button')
      await one.click('gather-button')
      const people = `[...document.querySelectorAll('[data-testid="gather-person"]')]`
      if ((await one.until(`${people}.length === 2 && ${people}.every((el) => el.dataset.state === 'online')`, 40000)) !== true) throw new Error('некого позвать в групповой звонок')
      for (const at of [0, 1]) {
        await one.eval(`${people}[${at}].click()`)
        await h.sleep(300)
      }
      await one.click('gather-submit')
      check('компьютер собирает групповой: телефон звонит', (await see('call-accept', 30000)) !== null)
      shot('74-зовут-в-групповой')
      await two.wait(incoming)
      await two.click('call-accept')
      await tap('call-accept')
      check('телефон вошёл', talking(await two.wait(talking)) && talking(await one.wait(talking)) && (await h.until(async () => (await one.hears([PHONE])).length === 2, 20000)))
      await h.sleep(2500)
      const [holder, guest] = [(await one.hears([PHONE, 870, 1330])).map(String).sort(), await two.hears([PHONE, 870, 1330])]
      check('держащий слышит обоих, а участник — телефон и держащего', JSON.stringify([holder, guest]) === JSON.stringify([['1330', String(PHONE)], [[PHONE, 870]]]), JSON.stringify([holder, guest]))
      check('телефон слышит групповой', await phoneHears(1))
      await two.click('call-camera')
      check('камеру другого участника видно на телефоне', await sees(PAINT.g2, 0.2), String(share(PAINT.g2)))
      shot('75-участник')
      await tap('call-end')
      await gone('call-screen', 12000)
      check('телефон вышел, а остальные говорят дальше', talking(await one.panel()) && talking(await two.panel()) && (await h.until(async () => JSON.stringify(await one.hears([PHONE, 1330])) === '[[1330]]', 15000)))
      await one.click('call-end')
      await Promise.all([one.wait(ended), two.wait(ended)])
    }
    if (piece('hush') && apiLevel() >= 31) {
      // ---- микрофон выключен в шторке: Android отдаёт из него тишину. Тона здесь нет, а микрофон эмулятора и так ничего
      // не слышит: одной тишины для предупреждения мало
      const forbid = (on) => shell(`cmd sensor_privacy ${on ? 'enable' : 'disable'} 0 microphone`)
      configure({ bootstrap })
      try {
        open()
        await toChats()
        await one.wait((panel) => panel === null, 15000)
        await one.click('call-button')
        await tap('call-accept', 20000)
        await one.wait(talking)
        await h.sleep(6000)
        check('в комнате просто тихо — о микрофоне ни слова', !screen().some((node) => node.id === 'call-mic-silent') && screen().some((node) => node.id === 'call-end'))
        forbid(true)
        check('микрофон выключили в шторке: сказано, что вас не слышно', (await see({ id: 'call-mic-silent', exact: 'Микрофон молчит: вас не слышно' }, 12000)) !== null)
        shot('76-микрофон-молчит')
        await tap('call-mute')
        check('человек выключил его и сам — предупреждать не о чем', await gone('call-mic-silent', 5000))
        await tap('call-mute')
        await need('call-mic-silent', 5000)
        forbid(false)
        check('включили в шторке — надпись ушла', await gone('call-mic-silent', 10000))
        await tap('call-end')
        await one.wait(ended)
        await gone('call-screen', 12000)
      } finally {
        forbid(false)
        configure({ bootstrap, tone: PHONE })
      }
    }
    if (piece('deny')) {
      // ---- отказ в микрофоне
      deny('RECORD_AUDIO')
      open()
      await need('chats', 60000)
      await tap({ text: 'Рыжик' })
      await tap('call-button')
      await refuse(10000)
      check('без микрофона сказано, почему не позвонить', (await see({ id: 'call-error', text: 'микрофон' }, 10000)) !== null)
      shot('72-нет-микрофона')
      await tap('call-done')
      grant('RECORD_AUDIO')
    }
    if (piece('code')) {
      // ---- Kot закрыт кодом: кто звонит, не видно, ответить можно после кода
      // Прежний кусок мог оставить Kot свёрнутым или с открытым чатом
      open()
      await h.until(() => screen().some((one) => one.id === 'chats' || one.id === 'chat'), 30000)
      await toChats()
      await tap('settings-button')
      await pick('open-passcode')
      await type('passcode-new', '2580')
      await type('passcode-repeat', '2580')
      key('BACK')
      await tap('passcode-submit')
      await need('passcode-on', 30000)
      await toChats()
      await tap('lock-button')
      await need('unlock-input')
      key('HOME')
      await h.sleep(1500)
      await one.wait((panel) => panel === null, 15000)
      await one.click('call-button')
      const ring = () => notices().find((note) => note.buttons.length >= 2)
      check('Kot закрыт кодом: звонок слышно, но имени в уведомлении нет', (await h.until(() => ring() !== undefined, 20000)) && !JSON.stringify(notices()).includes('Рыжик'), JSON.stringify(notices()))
      // Плашка выезжает не сразу
      await h.sleep(4000)
      shot('73-под-кодом')
      open()
      await need('unlock-input', 20000)
      check('и на экране с кодом его нет', screen().every((node) => !node.text.includes('Рыжик')))
      await type('unlock-input', '2580')
      check('после кода видно, кто звонит', (await see('call-accept', 30000)) !== null && (await see({ id: 'call-title', text: 'Рыжик' }, 3000)) !== null)
      await tap('call-accept')
      check('и можно ответить', talking(await one.wait(talking)))
      await tap('call-end')
      await one.wait(ended)
      await gone('call-screen', 12000)
      await toChats()
      await tap('settings-button')
      await pick('open-passcode')
      await tap('passcode-remove')
      await type('passcode-current', '2580')
      key('BACK')
      await tap('passcode-submit')
      check('код снят', (await see('passcode-new', 30000)) !== null)
      await toChats()
    }
    await toChats()
  } finally {
    reader(false)
    await Promise.all([one.quit(), two.quit()])
  }
}
