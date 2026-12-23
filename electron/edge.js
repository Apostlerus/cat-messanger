// Окно тянут за край, и страница от рамки не отстаёт (Windows, с 0.28.0).
//
// Обычно рамку двигает сама Windows, сразу за мышью, а страницу рисуют другие процессы Chromium, и её картинка
// выходит на экран такта на два позже. Всё, что прижато к правому и нижнему краю, догоняет рамку рывками, а у самого
// края мелькает пустая полоса. Дело не в скорости страницы: так же опаздывает и пустая. Здесь порядок обратный,
// рамка ждёт страницу:
//
//   1. Край потянули, и Windows просит новый размер (will-resize). Рамка стоит, а размер узнаёт страница
//   2. Страница заранее верстает себя под этот размер, а в начале своего кадра отвечает «начала» (edge-start) и рисует.
//      В это же время рамку двигает модуль edge.node (исходник — native/edge.cc)
//   3. Рамка и картинка попадают в один такт монитора: на экране они меняются вместе
//
// Chromium всё это время думает, что окно огромное и не меняется: иначе он на каждый шаг пересобирал бы окно, и
// картинка снова опаздывала бы. Kot занимает на этой большой странице столько места, сколько ему сказали, лишнее
// закрыто рамкой. Сторона страницы — в preload.js, стили — в base.css (data-edge).
//
// Страница занята и молчит — окно тянется по-старому, без неё: лучше отставшая картинка, чем прилипшая рамка.
// Так же окно тянется, если модуль не загрузился или картинку рисует не видеокарта. Почему по-старому, видно в журнале.

// Сколько ждать страницу, мс
const WAIT = 150
// Если просьб о размере нет, раз в столько мс спрашиваем Windows, тянут ли ещё окно
const CHECK = 1000
// Больше страницу не делаем, точек: три больших монитора в ряд — уже нагрузка на видеокарту. Окно шире тянется по-старому
const LARGEST = 8192
// Протяжка хотя бы из стольких шагов годится для журнала: по короткой ничего не понять
const STEPS = 30

class Edge {
  // native — модуль рамки, ipc — ipcMain, area — какой сейчас экран (функция screenArea ниже), log — строка в журнал
  constructor({ win, native, ipc, area, log }) {
    this.win = win
    this.native = native
    this.area = area
    this.log = log
    this.hwnd = win.getNativeWindowHandle()
    // calm — окно не тянут, taking — страница переходит на свой размер, live — рамка ждёт страницу, ending — край
    // отпустили, но последний размер ещё у страницы, plain — до конца этого раза окно тянется по-старому
    this.stage = 'calm'
    // Который раз тянут. После короткого рывка ответ страницы может прийти, когда край схватили снова
    this.round = 0
    // Chromium видит большое окно, и рамку двигает модуль. До этого она стоит
    this.held = false
    // Какая рамка под каким номером обещана странице и когда: { rect: [x, y, ширина, высота] в точках экрана, at }
    this.plans = new Map()
    this.turn = 0
    this.last = null
    // С какого времени страница не отвечает. 0 — отвечать не на что
    this.since = 0
    // Насколько окно больше своей внутренней части
    this.frame = [0, 0]
    // Экран на этот раз: large, beat и scale, см. screenArea
    this.screen = null
    this.timer = null
    // Конец протяжки мог до нас не дойти, и окно осталось бы с большой страницей. Когда просили в последний раз и часы
    this.asked = 0
    this.guard = null
    // Сколько ждали страницу на каждом шаге, мс. Первая хорошая протяжка за запуск идёт строкой в журнал: на глаз
    // не отличить, ждёт ли рамка страницу
    this.waits = []
    this.told = false
    if (!native.attach(this.hwnd)) {
      this.log('окно тянется по-старому: модуль к нему не подключился')
      return
    }

    win.on('will-resize', () => this.pull())
    win.on('resized', () => this.release())
    win.on('closed', () => {
      clearTimeout(this.timer)
      clearInterval(this.guard)
    })
    const own = (evt) => !win.isDestroyed() && evt.sender === win.webContents
    ipc.on('edge-taken', (evt, round) => {
      if (own(evt) && round === this.round) this.taken()
    })
    ipc.on('edge-start', (evt, turn) => {
      if (own(evt)) this.start(turn)
    })
  }

  // Упавшей странице писать некому. Ждать её никто не будет: молчит — значит, окно тянется без неё
  send(step, ...args) {
    const { webContents } = this.win
    if (!webContents.isCrashed()) webContents.send('edge', step, ...args)
  }

  // Размер окна внутри, в точках экрана
  inner() {
    return this.native.inner(this.hwnd).slice(2)
  }

  // Chromium меряет окно своими точками, они крупнее точек экрана в scale раз. Неполную точку он считает целой, причём
  // дважды: туда и обратно. Страница обязана округлять так же, иначе в начале и в конце протяжки всё, что прижато
  // к правому краю, сдвигалось бы на точку
  whole(size) {
    const { scale } = this.screen
    return size.map((one) => Math.ceil(Math.ceil(one / scale) * scale))
  }

  // Windows просит новый размер: на каждое движение мыши
  pull() {
    const now = performance.now()
    this.asked = now
    // Край схватили снова, а прошлый раз ещё не закончен
    if (this.stage === 'ending') this.finish()
    if (this.stage === 'plain') return
    if (this.stage === 'calm') {
      this.take(now)
      return
    }
    // Окно тем временем поменял кто-то ещё, или страница молчит: дальше тянет сама Windows
    if (!this.native.blocked(this.hwnd)) {
      const [flags, ...rects] = this.native.other(this.hwnd)
      this.giveUp('его поменял кто-то ещё, флаги 0x' + flags.toString(16) + ', ' + rects.slice(0, 4) + ' вместо ' + rects.slice(4))
    } else if (this.since > 0 && now - this.since > WAIT) this.giveUp('страница молчит ' + Math.round(now - this.since) + ' мс')
    else if (this.stage === 'live') this.plan(now)
  }

  take(now) {
    const { webContents } = this.win
    const area = this.area()
    if (area === null) this.plain('картинку рисует не видеокарта')
    else if (webContents.isCrashed() || webContents.isLoadingMainFrame()) this.plain('страница не готова')
    else if (!this.native.block(this.hwnd)) this.plain('в Windows выключен показ содержимого при перетаскивании')
    if (this.stage === 'plain') return
    this.stage = 'taking'
    this.waits = []
    this.guard = setInterval(() => {
      if (performance.now() - this.asked > CHECK && !this.native.dragging(this.hwnd)) this.release()
    }, CHECK)
    this.since = now
    this.screen = area
    this.send('take', ++this.round, this.whole(this.inner()), area.large, area.beat)
  }

  // Страница держит свой размер сама: можно сказать Chromium, что окно огромное. На вид ничего не меняется
  taken() {
    if (this.held || (this.stage !== 'taking' && this.stage !== 'ending')) return
    const outer = this.native.outer(this.hwnd)
    const inner = this.inner()
    this.frame = [outer[2] - inner[0], outer[3] - inner[1]]
    this.held = this.native.hold(this.hwnd, ...this.screen.large)
    if (!this.held) return
    if (this.stage === 'taking') this.stage = 'live'
    this.since = 0
    this.plan(performance.now())
  }

  // Мышь стояла, или окно упёрлось в наименьший размер: просьба та же, что в прошлый раз, и делать нечего
  plan(now) {
    const rect = this.native.wanted(this.hwnd)
    if (this.last !== null && rect.every((value, i) => value === this.last[i])) return
    const size = [rect[2] - this.frame[0], rect[3] - this.frame[1]]
    if (size.some((one, i) => one > this.screen.large[i])) {
      this.giveUp('оно больше, чем ' + this.screen.large.join('x'))
      return
    }
    this.last = rect
    this.plans.set(++this.turn, { rect, at: now })
    if (this.since === 0) this.since = now
    this.send('go', this.turn, this.whole(size))
  }

  // Страница начала кадр под этот размер: рамке пора
  start(turn) {
    const plan = this.plans.get(turn)
    if (plan === undefined) return
    const now = performance.now()
    for (const old of this.plans.keys()) if (old <= turn) this.plans.delete(old)
    this.since = this.plans.size === 0 ? 0 : now
    this.native.move(this.hwnd, ...plan.rect)
    this.waits.push(now - plan.at)
    if (this.stage === 'ending' && this.plans.size === 0) this.finish()
  }

  // Край отпустили. Последний размер мог ещё не дойти до страницы: дождёмся её, но недолго. После короткого рывка так
  // бывает всегда: он кончается раньше, чем страница ответит в первый раз, и рамка ещё не двигалась
  release() {
    if (this.stage === 'taking' || (this.stage === 'live' && this.plans.size > 0)) {
      this.stage = 'ending'
      this.timer = setTimeout(() => this.finish(), WAIT)
      return
    }
    if (this.stage === 'plain') this.stage = 'calm'
    else if (this.stage !== 'calm') this.finish()
  }

  // До конца этого раза окно тянет Windows
  plain(why) {
    this.stage = 'plain'
    this.log('окно тянется по-старому: ' + why)
  }

  giveUp(why) {
    // Край уже отпустили: тянуть по-старому нечего
    const over = this.stage === 'ending'
    this.finish()
    if (!over) this.plain(why)
  }

  // Окно снова у Chromium. Рамку модуль при этом ставит туда, куда её просили в последний раз, даже если страница
  // так и не ответила
  finish() {
    clearTimeout(this.timer)
    clearInterval(this.guard)
    this.stage = 'calm'
    this.held = false
    this.plans.clear()
    this.last = null
    this.since = 0
    if (this.win.isDestroyed()) return
    this.native.free(this.hwnd)
    this.send('free')
    if (this.told || this.waits.length < STEPS) return
    this.told = true
    const all = this.waits.map(Math.round)
    const average = Math.round(all.reduce((sum, one) => sum + one, 0) / all.length)
    this.log('рамка окна ждёт страницу: шагов ' + all.length + ', ждали в среднем ' + average + ' мс, дольше всего ' + Math.max(...all) + ' мс, такт монитора ' + Math.round(this.screen.beat * 10) / 10 + ' мс')
  }
}

// Какой сейчас экран: large — размер, больше которого окну не стать (все мониторы вместе и ещё немного), в точках
// экрана, beat — такт монитора, мс, scale — масштаб Windows, 1.25 значит 125 %. null — картинку рисует не видеокарта,
// а процессор: большая страница ему не по силам
function screenArea(win) {
  const { app, screen } = require('electron')
  if (app.getGPUFeatureStatus().gpu_compositing !== 'enabled') return null
  const all = screen.getAllDisplays().map((one) => screen.dipToScreenRect(null, one.bounds))
  const span = (from, size) => Math.max(...all.map((one) => one[from] + one[size])) - Math.min(...all.map((one) => one[from]))
  const { displayFrequency, scaleFactor } = screen.getDisplayMatching(win.getBounds())
  return {
    large: [span('x', 'width'), span('y', 'height')].map((one) => Math.min(one + 100, LARGEST)),
    beat: 1000 / (displayFrequency || 60),
    scale: scaleFactor
  }
}

// Без модуля Kot работает как обычно, просто окно тянется по-старому
function attachEdge(win, log) {
  if (process.platform !== 'win32') return null
  try {
    return new Edge({ win, native: require('./edge.node'), ipc: require('electron').ipcMain, area: () => screenArea(win), log })
  } catch (err) {
    log('рамка окна: модуль не загрузился: ' + err.message)
    return null
  }
}

module.exports = { Edge, attachEdge, screenArea }
