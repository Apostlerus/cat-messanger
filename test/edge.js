// Проверка «Окно тянут за край» (electron/edge.js, native/edge.cc).
//
// Настоящего окна здесь нет: окно, модуль рамки и страница подставные, проверяется порядок действий. Как это выглядит
// на экране и успевает ли картинка за рамкой, измеряется отдельно, на живом окне (docs/live-check.md)
const { EventEmitter } = require('events')
const { Edge } = require('../electron/edge')
const { builtFrom, fingerprint } = require('../scripts/edge')
const h = require('./helpers')

const SCREEN = { large: [2660, 1540], beat: 1000 / 60, scale: 1.25 }
// Дольше страницу не ждут
const SILENCE = 170
// Раз в столько мс Kot спрашивает у Windows, тянут ли ещё окно
const CHECK = 1000
const HOME = [100, 100, 1018, 746]

// Окно, которое тянут. log — всё, что сделали с рамкой и сказали странице, по порядку
function scene(area = SCREEN) {
  const log = []
  const journal = []
  const now = { outer: HOME, asked: HOME, blocked: false, held: false, crashed: false, dragging: true }
  const webContents = {
    isCrashed: () => now.crashed,
    isLoadingMainFrame: () => false,
    send: (channel, ...args) => log.push(args)
  }
  const win = Object.assign(new EventEmitter(), { webContents, getNativeWindowHandle: () => 'окно', isDestroyed: () => false })
  const native = {
    attach: () => true,
    block: () => (now.blocked = true),
    blocked: () => now.blocked,
    hold: (hwnd, ...size) => {
      now.held = now.blocked
      log.push(['большая', ...size])
      return now.held
    },
    move: (hwnd, ...rect) => {
      if (now.held) now.outer = rect
      if (now.held) log.push(['рамка', ...rect])
      return now.held
    },
    // Как настоящий: рамка, пока она у модуля, встаёт туда, куда просили в последний раз
    free: () => {
      if (now.blocked) now.outer = now.asked
      now.blocked = now.held = false
      log.push(['отдали', now.outer[2]])
    },
    dragging: () => now.dragging,
    other: () => [0x14, 0, 0, 1500, 900, 100, 100, 1027, 746],
    wanted: () => now.asked,
    outer: () => now.outer,
    // Рамка окна: 18 точек по ширине и 46 по высоте
    inner: () => [0, 0, now.outer[2] - 18, now.outer[3] - 46]
  }
  const ipc = new EventEmitter()
  const edge = new Edge({ win, native, ipc, area: () => area, log: (line) => journal.push(line) })
  const own = { sender: webContents }
  return {
    now,
    edge,
    ipc,
    // Мышь передвинула край: окну стать такой ширины
    pull: (width, height = HOME[3]) => {
      now.asked = [100, 100, width, height]
      win.emit('will-resize')
    },
    drop: () => win.emit('resized'),
    // round — на который раз страница отвечает
    taken: (round = edge.round) => ipc.emit('edge-taken', own, round),
    start: (turn, evt = own) => ipc.emit('edge-start', evt, turn),
    // Что записано в журнал с прошлого раза
    wrote: () => journal.splice(0).join(' | '),
    // Что сделано с прошлого раза, одной строкой
    said: () => log.splice(0).map((one) => one.map((part) => (Array.isArray(part) ? part.map((n) => Math.round(n * 100) / 100).join('x') : part)).join(' ')).join(' | ')
  }
}

module.exports = async function edgeCheck(report) {
  report.step('1. Рамка ждёт страницу')
  {
    const s = scene()
    s.pull(1027)
    report.check('край потянули: странице велено держать размер, рамка стоит', s.said() === 'take 1 1000x700 2660x1540 ' + 1000 / 60 && s.now.outer === HOME)
    s.pull(1035)
    report.check('пока страница готовится, её не торопят', s.said() === '')
    s.taken()
    report.check('готова: Chromium видит большое окно, странице назван последний размер', s.said() === 'большая 2660 1540 | go 1 1018x700')
    s.start(1)
    report.check('начала кадр — рамка поехала', s.said() === 'рамка 100 100 1035 746')
    s.pull(1040)
    s.pull(1050)
    s.pull(1060)
    s.start(4)
    s.start(3)
    report.check('мышь двигается чаще кадров: рамка едет только за нарисованным', /^go 2 .* \| go 3 .* \| go 4 1043x700 \| рамка 100 100 1060 746$/.test(s.said()), JSON.stringify(s.now.outer))
    s.pull(1060)
    report.check('мышь стоит — делать нечего', s.said() === '')
    s.pull(1070)
    s.drop()
    report.check('край отпустили, а последний размер ещё у страницы: ждём её', s.said() === 'go 5 1053x700' && s.edge.stage === 'ending')
    s.start(5)
    report.check('дождались: окно снова у Chromium', s.said() === 'рамка 100 100 1070 746 | отдали 1070 | free' && s.edge.stage === 'calm')
    report.check('короткую протяжку в журнал не пишем', s.wrote() === '')
    const long = (from) => {
      s.pull(from)
      s.taken()
      for (let i = 1; i <= 40; i++) {
        s.start(s.edge.turn)
        s.pull(from + i)
      }
      s.start(s.edge.turn)
      s.drop()
      return s.wrote()
    }
    const line = long(1100)
    report.check('первая длинная — одной строкой', /^рамка окна ждёт страницу: шагов 41, ждали в среднем \d+ мс, дольше всего \d+ мс, такт монитора 16\.7 мс$/.test(line), line)
    report.check('следующие — уже нет', long(1200) === '')
  }

  report.step('2. Размер округляется, как у Chromium')
  {
    // Проверено на настоящем окне: внутри 1357x954 точек, а страница 1358x955
    const s = scene()
    report.check('масштаб 125 %: неполная точка считается целой', [[1357, 1358], [1359, 1360], [1378, 1379], [1379, 1380], [1380, 1380], [954, 955], [996, 997]].every(([size, page]) => {
        s.edge.screen = SCREEN
        return s.edge.whole([size])[0] === page
      }))
    s.edge.screen = { ...SCREEN, scale: 1 }
    report.check('масштаб 100 %: размер тот же', s.edge.whole([1357, 954]).join() === '1357,954')
  }

  report.step('3. Страница молчит — окно тянется без неё')
  {
    const s = scene()
    s.pull(1027)
    await h.sleep(SILENCE)
    s.said()
    s.pull(1030)
    report.check('не ответила сразу: рамку двигает Windows', s.said() === 'отдали 1030 | free' && s.edge.stage === 'plain')
    const line = s.wrote()
    report.check('в журнале видно почему', /^окно тянется по-старому: страница молчит 1[5-9]\d мс$|^окно тянется по-старому: страница молчит [2-9]\d\d мс$/.test(line), line)
    s.pull(1040)
    s.taken()
    report.check('и до конца этого раза страницу не трогаем', s.said() === '')
    s.drop()
    s.pull(1050)
    report.check('в следующий раз — снова с ней', s.said().startsWith('take ') && s.edge.stage === 'taking')

    s.taken()
    s.said()
    await h.sleep(SILENCE)
    s.pull(1060)
    report.check('замолчала посреди протяжки: рамка встаёт, куда просили, и дальше едет сама', s.said() === 'отдали 1060 | free')
    s.drop()

    s.pull(1070)
    s.taken()
    s.drop()
    s.said()
    await h.sleep(SILENCE)
    report.check('замолчала под конец: рамка не осталась на полпути', s.said() === 'отдали 1070 | free' && s.edge.stage === 'calm')

    s.pull(1080)
    s.now.crashed = true
    s.said()
    await h.sleep(SILENCE)
    s.pull(1090)
    report.check('упала: ей ничего не пишут, окно тянется', s.said() === 'отдали 1090')
  }

  report.step('4. Окно поменял кто-то ещё')
  {
    const s = scene()
    s.pull(1027)
    s.taken()
    s.start(1)
    // Нажали Esc, край прилип к верху экрана, сменился масштаб: модуль сам отдал окно
    s.now.blocked = s.now.held = false
    s.now.outer = [0, 0, 1500, 900]
    s.said()
    s.pull(1030)
    report.check('дальше тянет сама Windows', s.said() === 'отдали 1500 | free' && s.edge.stage === 'plain')
    const line = s.wrote()
    report.check('в журнале — чего от окна хотели', line === 'окно тянется по-старому: его поменял кто-то ещё, флаги 0x14, 0,0,1500,900 вместо 100,100,1027,746', line)
    report.check('рамку назад не тащим', s.now.outer.join() === '0,0,1500,900')
    s.drop()

    const again = scene()
    again.pull(1027)
    again.taken()
    again.drop()
    again.said()
    again.pull(1050)
    report.check('край схватили снова, не дождавшись конца: прошлый раз закончен, начат новый', /^отдали 1050 \| free \| take 2 /.test(again.said()))
  }

  report.step('5. Конец протяжки не дошёл')
  {
    const s = scene()
    s.pull(1027)
    s.taken()
    s.start(1)
    s.said()
    await h.sleep(2 * CHECK)
    report.check('край держат и не двигают: ничего не меняется', s.said() === '' && s.edge.stage === 'live')
    s.now.dragging = false
    await h.sleep(1.2 * CHECK)
    report.check('Windows говорит, что окно уже не тянут: оно снова у Chromium', s.said() === 'отдали 1027 | free' && s.edge.stage === 'calm')
    s.pull(1040)
    await h.sleep(2.2 * CHECK)
    report.check('и рамка не застряла, если страница тоже молчит', s.said().endsWith('отдали 1040 | free') && s.edge.stage === 'calm' && !s.now.blocked)
  }

  report.step('6. Короткий рывок: край отпустили раньше, чем страница ответила')
  {
    const s = scene()
    s.pull(1027)
    s.pull(1090)
    s.drop()
    report.check('её ждут, как и после длинной протяжки', s.said() === 'take 1 1000x700 2660x1540 ' + 1000 / 60 && s.edge.stage === 'ending' && s.now.outer === HOME)
    s.taken()
    report.check('ответила: ей сразу назван последний размер', s.said() === 'большая 2660 1540 | go 1 1073x700' && s.edge.stage === 'ending')
    s.start(1)
    report.check('рамка и картинка меняются вместе, окно снова у Chromium', s.said() === 'рамка 100 100 1090 746 | отдали 1090 | free' && s.edge.stage === 'calm')

    s.pull(1140)
    s.drop()
    s.said()
    await h.sleep(SILENCE)
    report.check('молчит: рамка всё равно там, где её отпустили', s.said() === 'отдали 1140 | free' && s.edge.stage === 'calm')
    s.taken()
    report.check('поздний ответ ничего не меняет', s.said() === '' && s.edge.stage === 'calm')

    s.pull(1150)
    s.drop()
    s.pull(1160)
    s.said()
    s.taken(s.edge.round - 1)
    report.check('ответ на прошлый рывок не сойдёт за ответ на этот', s.said() === '' && s.edge.stage === 'taking')
    s.taken()
    report.check('а свой принят', s.said() === 'большая 2660 1540 | go 2 1143x700' && s.edge.stage === 'live')
    s.start(2)
    s.drop()
    s.said()

    s.pull(1170)
    s.now.blocked = false
    s.now.outer = [0, 0, 1500, 900]
    s.drop()
    s.said()
    await h.sleep(SILENCE)
    report.check('окно за это время поменял кто-то ещё: рамку не трогаем', s.now.outer.join() === '0,0,1500,900' && s.edge.stage === 'calm')

    const wide = scene()
    wide.pull(4000)
    wide.drop()
    wide.said()
    wide.taken()
    report.check('рывок шире большой страницы: рамка на месте, следующий раз снова по-новому', wide.said() === 'большая 2660 1540 | отдали 4000 | free' && wide.edge.stage === 'calm', wide.edge.stage)
  }

  report.step('7. Когда по-новому нельзя')
  {
    const s = scene(null)
    s.pull(1027)
    s.pull(1030)
    report.check('картинку рисует не видеокарта: рамку не держим', s.said() === '' && !s.now.blocked)
    report.check('в журнале об этом одна строка на протяжку', s.wrote() === 'окно тянется по-старому: картинку рисует не видеокарта')
    s.drop()
    report.check('край отпустили — всё как было', s.edge.stage === 'calm')

    const wide = scene()
    wide.pull(1027)
    wide.taken()
    wide.start(1)
    wide.said()
    wide.pull(4000)
    report.check('окно шире большой страницы: дальше тянет Windows', wide.said() === 'отдали 4000 | free' && wide.edge.stage === 'plain')

    const alien = scene()
    alien.pull(1027)
    alien.said()
    alien.ipc.emit('edge-taken', { sender: {} }, 1)
    alien.start(1, { sender: {} })
    report.check('слушаемся только своей страницы', alien.said() === '')
  }

  report.step('8. Модуль рамки')
  report.check('electron/edge.node собран из нынешнего native/edge.cc', builtFrom() === fingerprint(), 'нужен npm run edge')
  if (process.platform === 'win32') {
    const native = require('../electron/edge.node')
    const names = ['attach', 'block', 'blocked', 'dragging', 'free', 'hold', 'inner', 'move', 'other', 'outer', 'wanted']
    report.check('он загружается, и все его действия на месте', Object.keys(native).sort().join() === names.join(), Object.keys(native).join())
  } else {
    report.note('загрузить его можно только в Windows')
  }
}
