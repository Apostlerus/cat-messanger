// Единственная связь окна с главным процессом. У страницы есть эти функции и больше ничего.
// Страница работает с ограничениями обычного браузера: ни диска, ни сети, ни Node у неё нет.
const { contextBridge, ipcRenderer, webUtils } = require('electron')

// ------------------------------------------------------------------ окно тянут за край (Windows)

// Сторона страницы: рамка окна ждёт её кадра. Зачем это и как устроено — в edge.js. Размеры здесь в точках экрана.
//
// Пока окно тянут, страница больше окна, у её корня стоит признак data-edge (base.css), и Kot занимает в ней столько
// места, сколько велели. Размер стоит у самого body: через общую переменную стили пересчитывались бы у всей страницы
const pull = {
  // Каким окну стать: [номер, [ширина, высота]]. Мышь двигается чаще кадров, поэтому помним только последнее
  want: null,
  // Кадр в работе: он всегда один, два за такт сбили бы и рамку, и отрисовщик
  busy: false,
  // Страница уже большая: можно рисовать
  large: false,
  // Сколько тактов пропустить после этого кадра
  rest: 0,
  // Сколько длится такт монитора и сколько уходит на вёрстку и на рисование, мс
  beat: 1000 / 60,
  layout: 0,
  paint: 0,
  // До какого размера страница вырастет
  size: [0, 0],
  // Окно отпустили, и страница вот-вот снова станет размером с него. Число — таймер: дольше не ждём
  leaving: 0
}

const isLarge = () => Math.abs(innerWidth * devicePixelRatio - pull.size[0]) < 2 * devicePixelRatio

const started = (turn) => ipcRenderer.send('edge-start', turn)

// Позвать, когда кадр сделан: сообщение самому себе приходит сразу после вёрстки и рисования
const afterFrame = (done) => {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = done
  port2.postMessage(null)
}

const resize = ([width, height]) => {
  const { style } = document.body
  style.width = width / devicePixelRatio + 'px'
  style.height = height / devicePixelRatio + 'px'
}

// Долгий кадр забываем не сразу: иначе страница, которая успевает через раз, металась бы между двумя порядками
const remember = (was, now) => Math.max(now, was * 0.8)

// Рамка и картинка должны попасть в одну сборку экрана, а собирает его Windows раз в такт, в самом его начале.
// Картинке перед этим нужно ещё пройти через отрисовщик Chromium. Поэтому у готового кадра есть свои границы. Они
// в долях такта, и они измерены, а не рассчитаны.
// EARLY — раньше картинка могла бы попасть ещё в эту сборку, а рамка уже нет
const EARLY = 0.28
// SOON — позже не успевает, если рамка едет одновременно с рисованием: она уже сдвинулась, картинки ещё нет
const SOON = 0.42
// FINE — то же, если рамка едет после рисования
const FINE = 0.55

// Верстаем заранее, в конце прошлого такта: самому кадру остаётся рисование, и у него появляется запас времени
const layOut = () => {
  if (pull.want === null) {
    pull.busy = false
    return
  }
  const [turn, size] = pull.want
  const from = performance.now()
  pull.want = null
  resize(size)
  document.body.getBoundingClientRect()
  pull.layout = remember(pull.layout, performance.now() - from)
  requestAnimationFrame((tick) => paint(tick, turn))
}

// Следующий кадр — через столько тактов после начатого в tick. Верстать его начинаем так, чтобы только успеть: чем
// позже, тем свежее место мыши
const next = (tick, ticks) => {
  const { beat, layout } = pull
  const since = performance.now() - tick
  setTimeout(layOut, Math.max(0, (Math.floor(since / beat) + ticks) * beat - since - layout - 1.5))
}

// Кадр успевает — рамка едет, пока страница рисует. Не успевает (компьютер слабый или монитор быстрый) — порядок
// другой: страница готовит кадр к началу следующего такта и только тогда отпускает рамку. Окно идёт через такт, зато
// ровно
const paint = (tick, turn) => {
  const { beat } = pull
  const since = () => performance.now() - tick
  // На сколько тактов позже своего кадр будет готов
  const need = (since() + pull.paint) / beat
  const later = need < SOON ? 0 : Math.max(1, Math.ceil(need - FINE))
  if (later === 0) started(turn)
  // Ждать таймером здесь нельзя: кадр уже начат, и отпустить его — значит нарисовать сейчас
  while (since() < (later + EARLY) * beat - pull.paint);
  const from = since()
  afterFrame(() => {
    const ready = since()
    pull.paint = remember(pull.paint, ready - from)
    if (later > 0) started(turn)
    // После опоздания отрисовщик Chromium так и шёл бы на такт позади. Ему нужен один такт без кадра
    if (ready > (later === 0 ? SOON : later + FINE) * beat) pull.rest = 1
    next(tick, 1 + pull.rest)
    pull.rest = 0
  })
}

addEventListener('resize', () => {
  pull.large = isLarge()
  if (!pull.large) {
    leave()
    return
  }
  // Страница стала большой. Первый её кадр тяжёлый, и отрисовщик с ним не успевает: после него тоже нужен пустой такт
  if (pull.busy) {
    pull.rest = 1
    return
  }
  pull.busy = true
  requestAnimationFrame((tick) => afterFrame(() => next(tick, 2)))
})

// Kot снова во всю страницу. Пока она большая, нельзя: мелькнул бы Kot во весь экран
const leave = () => {
  if (pull.leaving === 0) return
  clearTimeout(pull.leaving)
  pull.leaving = 0
  document.documentElement.removeAttribute('data-edge')
  document.body.style.width = ''
  document.body.style.height = ''
}

const pullSteps = {
  // Край потянули: держать размер самой. round — который это раз, его ждут в ответе, beat — такт монитора, мс
  take(round, size, large, beat) {
    clearTimeout(pull.leaving)
    pull.leaving = 0
    pull.size = large
    pull.large = isLarge()
    pull.beat = beat
    resize(size)
    document.documentElement.setAttribute('data-edge', '')
    requestAnimationFrame(() => afterFrame(() => ipcRenderer.send('edge-taken', round)))
  },
  go(turn, size) {
    pull.want = [turn, size]
    if (pull.busy || !pull.large) return
    pull.busy = true
    layOut()
  },
  free() {
    pull.want = null
    clearTimeout(pull.leaving)
    pull.leaving = setTimeout(leave, 300)
    if (!pull.large) leave()
  }
}
ipcRenderer.on('edge', (evt, step, ...args) => pullSteps[step](...args))

// Где файл лежит на диске. Пустая строка — нигде: его вставили из буфера обмена
const placeOf = (file) => {
  try {
    return webUtils.getPathForFile(file)
  } catch {
    return ''
  }
}

contextBridge.exposeInMainWorld('bridge', {
  // Имя экземпляра и версия приложения
  info: () => ipcRenderer.invoke('info'),
  // Первый запуск: есть ли на устройстве личность и как её завести.
  // action: state, passcode, create, pair, finish, cancel. Возвращает { ok: true, result } или { ok: false, error }
  setup: (action, payload) => ipcRenderer.invoke('setup', action, payload),
  // Код-пароль и блокировка. action: state, set, change, remove, autolock, lock, unlock, erase. Ответ такой же
  lock: (action, payload) => ipcRenderer.invoke('lock', action, payload),
  // Пароли чата «Сохранённые». action: state, open, read, copy. Ответ такой же
  secret: (action, payload) => ipcRenderer.invoke('secret', action, payload),
  // Обновление приложения. action: state, restart. Ответ такой же
  update: (action) => ipcRenderer.invoke('update', action),
  // Язык: на каком говорит Kot сейчас и что выбрал человек. Окно спрашивает его до первой надписи
  language: ipcRenderer.sendSync('language'),
  // choice: system, ru, en. Ответ такой же; если язык стал другим, страница загрузится заново
  chooseLanguage: (choice) => ipcRenderer.invoke('language', choice),
  // Запрос к ядру. Возвращает { ok: true, result } или { ok: false, error }
  request: (method, params) => ipcRenderer.invoke('rpc', method, params),
  // Подписка на события ядра. Возвращает функцию, которая отменяет подписку
  onEvent: (listener) => {
    const wrap = (evt, message) => listener(message)
    ipcRenderer.on('event', wrap)
    return () => ipcRenderer.removeListener('event', wrap)
  },
  copy: (text) => ipcRenderer.invoke('copy', text),
  // Сколько непрочитанных во всех чатах: от этого зависит значок в трее
  unread: (count) => ipcRenderer.send('unread', count),
  // Показ экрана в звонке. action: sources, choose. Ответ такой же
  screen: (action, payload) => ipcRenderer.invoke('screen', action, payload),
  // Файлы сообщений. action: save, open, show; у картинок — savePicture, copyPicture. Ответ такой же
  files: (action, payload) => ipcRenderer.invoke('files', action, payload),
  // Ссылки в сообщениях. action: open — открыть в браузере, preview — что на странице. Ответ такой же
  links: (action, payload) => ipcRenderer.invoke('links', action, payload),
  // Уведомления системы о сообщениях. action: state, set. Ответ такой же
  notices: (action, payload) => ipcRenderer.invoke('notices', action, payload),
  // Файл, который человек выбрал или бросил на окно. Путь к нему знает только этот файл и главный процесс:
  // окно получает ярлык { ticket, name, size }. result null — у файла нет места на диске (его вставили из буфера)
  offerFile: (file) => {
    const where = placeOf(file)
    return where === '' ? Promise.resolve({ ok: true, result: null }) : ipcRenderer.invoke('files-offer', where)
  },
  // Есть ли у файла место на диске. Самого пути окно не узнаёт
  onDisk: (file) => placeOf(file) !== ''
})
