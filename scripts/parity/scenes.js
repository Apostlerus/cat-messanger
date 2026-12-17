// Стенд сверки окна: выдуманные данные и сцены.
// Данные одинаковы для обоих окон: всё, чем снимки различаются, — отличие вида, а не данных.
//
// Сцена — это имя, по желанию правка данных (state), размер окна (size), тема (theme) и шаги (steps),
// которыми окно доводится до нужного состояния. Шаг — код для страницы (строка) или действие стенда:
// { hover: [метка, номер] } — мышь над элементом, { mouse: [x, y] } — нажатие мышью в точке окна,
// { key: 'Tab', times, shift, char } — клавиша (char: и «введён знак», нужно для Enter в форме), { event: … } — событие от ядра. Элементы ищутся по меткам data-testid.
// Новую сцену дописывают в конец списка SCENES.
const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
const MIN = 60 * 1000

// Полдень сегодняшнего дня: от него отсчитаны все времена
const NOON = (() => {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  return date.getTime()
})()

const ME = 'ymeh4k3m9x7c1o5b8n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g9h1j'
const ALICE = 'yr8f4k3m9x7c1o5b8n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g3j5k'
const ALICE2 = 'bq6nd1e8p5t3zwx7c4hkm9gsu3a5i7o1rfy4j8w6e3t5z7nbk1mc'
const BORIS = 'kx7p3w9d5s1g6h8j4zctbnmqwertyuiopasdfghjk1345679xcbn'
const NONAME = 'g3t5z7nbk1mcbq6nd1e8p5t3zwx7c4hkm9gsu3a5i7o1rfy4j8w6'
const VERA = 'n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g9h1jymeh4k3m9x7c1o5b8'
const GLEB = 'tbnmqwertyuiopasdfghjk1345679xcbnkx7p3w9d5s1g6h8j4zc'
const DEVICES = ['d1aa', 'd2bb', 'd3cc', 'd4dd', 'd5ee', 'd6ff'].map((head) => head + '9x7c1o5b8n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g9h1j3k5m7p9r')

const INVITE = 'inv1' + 'yr8f4k3m9x7c1o5b8n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g3j5k'.repeat(3)
const PAIR_REQUEST = 'req1' + 'kx7p3w9d5s1g6h8j4zctbnmqwertyuiopasdfghjk1345679xcbn'.repeat(4)
const PAIR_RESPONSE = 'res1' + 'bq6nd1e8p5t3zwx7c4hkm9gsu3a5i7o1rfy4j8w6e3t5z7nbk1mc'.repeat(6)

const last = (text, ts, mine, image = false) => ({ text, image, ts, at: ts, history: false, mine, author: null, event: null })

// formerly и дальше — про смену ключа чата: ключ первый, у обоих один. group: null — чат на двоих
const usual = (chat) => ({ group: null, formerly: [], changedAt: null, moving: false, peerBehind: false, ...chat })
const chats = () => listed().map(usual)

const listed = () => [
  { id: 'c1', peer: ALICE, peerName: 'Алиса', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 30 * DAY, size: 18, unread: 0, last: last('до встречи', NOON - 5 * MIN, true) },
  {
    id: 'c2', peer: BORIS, peerName: 'Борис', contactName: 'Боря (работа)', peerJoined: true, state: 'ready', createdAt: NOON - 29 * DAY, size: 130, unread: 3,
    last: last('Длинное последнее сообщение, которое не помещается в строку списка чатов целиком', NOON - DAY, false)
  },
  { id: 'c3', peer: ALICE2, peerName: 'Алиса', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 28 * DAY, size: 2, unread: 12, last: last('Подпись к картинке', NOON - 3 * DAY, false, true) },
  { id: 'c4', peer: NONAME, peerName: '', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 27 * DAY, size: 1, unread: 1000, last: last('', NOON - 40 * DAY, true, true) },
  { id: 'c5', peer: VERA, peerName: '', contactName: 'Вера', peerJoined: false, state: 'waiting', createdAt: NOON - 26 * DAY, size: 0, unread: 0, last: null },
  { id: 'c6', peer: null, peerName: '', contactName: '', peerJoined: false, state: 'joining', createdAt: NOON - 25 * DAY, size: 0, unread: 0, last: null },
  { id: 'c7', peer: GLEB, peerName: 'Глеб', contactName: '', peerJoined: true, state: 'revoked', createdAt: NOON - 500 * DAY, size: 1, unread: 0, last: last('старое сообщение', NOON - 400 * DAY, false) }
]

const picture = (width, height, state = 'ready', size = 24000) => ({ mime: 'image/png', width, height, size, state })

// Лента: записи идут по порядку, место в ленте — номер по счёту
function feed(items) {
  return items.map((item, index) => ({
    pos: index + 1,
    id: 'log' + index,
    mine: false,
    text: '',
    image: null,
    history: false,
    late: false,
    fixed: true,
    author: null,
    event: null,
    reply: null,
    edited: null,
    removed: null,
    reactions: [],
    at: item.ts,
    ...item
  }))
}

const feedAlice = () =>
  feed([
    { text: 'Привет! Это сообщение из истории', ts: NOON - 2 * DAY - 3 * HOUR, history: true },
    { mine: true, text: 'И мой ответ, тоже из истории', ts: NOON - 2 * DAY - 2 * HOUR, history: true },
    { text: 'Вчерашнее сообщение', ts: NOON - DAY - 2 * HOUR },
    { text: 'Второе подряд: длинный текст, который не помещается в одну строку пузыря и поэтому переносится на следующую, а потом ещё на одну', ts: NOON - DAY - 2 * HOUR + MIN },
    { mine: true, text: 'Мой ответ', ts: NOON - DAY - HOUR },
    { mine: true, text: 'Ещё мой, порядок пока не закреплён', ts: NOON - DAY - HOUR + MIN, fixed: false },
    { text: '🔥👍', ts: NOON - 3 * HOUR },
    { mine: true, text: '😀', ts: NOON - 3 * HOUR + MIN },
    { text: 'Строка первая\nСтрока вторая', ts: NOON - 2 * HOUR },
    { text: 'Опоздавшее сообщение', ts: NOON - DAY - 5 * HOUR, at: NOON - 100 * MIN, late: true },
    { mine: true, text: 'Опоздавшее своё', ts: NOON - 4 * HOUR, at: NOON - 90 * MIN, late: true },
    { text: 'Подпись к картинке', ts: NOON - 80 * MIN, image: picture(320, 200) },
    { mine: true, ts: NOON - 70 * MIN, image: picture(640, 200) },
    { ts: NOON - 60 * MIN, image: picture(200, 400) },
    { ts: NOON - 50 * MIN, image: picture(1600, 1200, 'wanted', 245760) },
    { mine: true, text: 'Картинка не та, что заявлена', ts: NOON - 40 * MIN, image: picture(320, 200, 'bad', 1536000) },
    { text: 'ok', ts: NOON - 10 * MIN },
    { mine: true, text: 'до встречи', ts: NOON - 5 * MIN }
  ])

// Длинная лента: больше одной страницы, сверху кнопка «Показать более ранние»
const feedBoris = () =>
  feed(
    Array.from({ length: 130 }, (unused, index) => ({
      mine: index % 3 === 0,
      text: 'Сообщение № ' + (index + 1) + (index % 7 === 0 ? ': подлиннее, чтобы пузыри были разной ширины' : ''),
      ts: NOON - 6 * DAY + Math.floor(index / 30) * DAY + index * MIN
    }))
  )

const deviceChats = (state, other = state) => [
  { id: 'c1', group: false, peer: ALICE, name: 'Алиса', state },
  { id: 'c2', group: false, peer: BORIS, name: 'Боря (работа)', state: other },
  { id: 'c4', group: false, peer: NONAME, name: '', state },
  { id: 'c6', group: false, peer: null, name: '', state: other }
]

const devices = () => ({
  silentAfter: 14 * DAY,
  quiet: false,
  accountReady: true,
  moving: false,
  devices: [
    { device: DEVICES[0], via: [], name: 'Ноутбук', current: true, seen: NOON - HOUR, silent: false, account: 'active', chats: deviceChats('active'), revoke: null },
    { device: DEVICES[1], via: [DEVICES[0]], name: 'Телефон', current: false, seen: NOON - DAY, silent: false, account: 'active', chats: deviceChats('active', 'joining'), revoke: null },
    { device: DEVICES[2], via: [DEVICES[0]], name: '', current: false, seen: NOON - 20 * DAY, silent: true, account: 'active', chats: deviceChats('active'), revoke: null },
    { device: DEVICES[3], via: [DEVICES[0]], name: 'Новый планшет', current: false, seen: null, silent: false, account: 'joining', chats: deviceChats('absent', 'joining'), revoke: null },
    { device: DEVICES[4], via: [DEVICES[0]], name: 'Старый телефон', current: false, seen: NOON - 60 * DAY, silent: true, account: 'revoked', chats: deviceChats('revoking', 'revoked'), revoke: 'pending' },
    { device: DEVICES[5], via: [DEVICES[0]], name: 'Потерянный', current: false, seen: NOON - 400 * DAY, silent: false, account: 'revoked', chats: deviceChats('revoked'), revoke: 'done' }
  ]
})

// Кого можно позвать в групповой звонок: остальные чаты ещё не готовы
const REACH = [
  { chatId: 'c1', state: 'online' },
  { chatId: 'c2', state: 'outdated' },
  { chatId: 'c4', state: 'offline' }
]

// Состояние подставного ядра для одной сцены
function base() {
  return {
    setup: { stage: 'ready' },
    profile: { address: ME, identity: 'identity' + ME, device: DEVICES[0], name: 'Владимир', deviceName: 'Ноутбук', accountReady: true, revoked: null },
    peers: 2,
    chats: chats(),
    feeds: { c1: feedAlice(), c2: feedBoris(), c3: feed([{ text: 'привет', ts: NOON - 3 * DAY - MIN }, { text: 'Подпись к картинке', ts: NOON - 3 * DAY, image: picture(320, 200) }]), c4: feed([{ mine: true, ts: NOON - 40 * DAY, image: picture(640, 200) }]) },
    devices: devices(),
    invite: INVITE,
    pairRequest: PAIR_REQUEST,
    attestResponse: PAIR_RESPONSE,
    // Звонок, который уже идёт, когда окно открылось
    call: null,
    // Групповые звонки, которые идут без нас, и кого можно позвать в свой
    going: [],
    reach: REACH,
    // Кого можно позвать в группу
    candidates: REACH,
    // Код-пароль: задан ли и через сколько блокироваться самому
    lock: { enabled: false, autoLock: HOUR, choices: [0, MIN, 5 * MIN, HOUR, 5 * HOUR] },
    // Что известно о новой версии приложения
    update: { state: 'none', version: null, notes: '' },
    // Какие запросы ядро отклоняет и с каким текстом
    fail: {},
    slow: {}
  }
}

// Шаги сцены — код, который выполняется на странице. t.click, t.type, t.q и t.wait ставит стенд (shoot.js)
const click = (id, n = 0) => `t.click(${JSON.stringify(id)}, ${n})`
const type = (id, text, n = 0) => `t.type(${JSON.stringify(id)}, ${JSON.stringify(text)}, ${n})`
const openChat = (n) => click('chat-item', n)
const tab = (times) => ({ key: 'Tab', times })
const lookAt = `document.hasFocus = () => true; window.dispatchEvent(new Event('focus'))`
const scrolled = `t.q('feed').dispatchEvent(new Event('scroll'))`
const earlier = `Array.from(document.querySelectorAll('button')).find((el) => el.textContent.includes('Показать более ранние')).click()`
// Нажатие мышью в левый нижний угол окна: там нет ни меню, ни диалога, ни панели смайликов
const outside = { mouse: [6, -6] }
// То же в правый нижний угол: меню выезжает слева и левый угол закрывает
const outsideRight = { mouse: [-6, -6] }
// Кнопка копирования пишет «Скопировано» полторы секунды, а снимок делается позже. Таймер возврата надписи не заводим
const holdCopied = `const real = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => (ms === 1500 ? 0 : real(fn, ms, ...rest))`
const menu = click('menu-button')
// Тёмная тема — тёмная тема системы (theme: 'dark' у сцены): так она одинаково включается в образце и в новой сборке,
// как бы ни был устроен выбор темы в меню. Темы «Манул» и «Буся» выбираются в меню: их нет в сборках до 0.14.0
const pickTheme = (n) => [menu, click('theme-button'), click('theme-option', n), `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`]
const manul = pickTheme(3)
const busya = pickTheme(4)
const feedTop = `t.q('feed').scrollTop = 0`
// Картинка, вставленная в поле сообщения из буфера обмена: рисуется на странице, из сети ничего не берётся
const paste = (width, height) => `
  const canvas = document.createElement('canvas')
  canvas.width = ${width}
  canvas.height = ${height}
  const ctx = canvas.getContext('2d')
  const fill = ctx.createLinearGradient(0, 0, ${width}, ${height})
  fill.addColorStop(0, '#64b5ef')
  fill.addColorStop(1, '#5aa957')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, ${width}, ${height})
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  const data = new DataTransfer()
  data.items.add(new File([blob], 'picture.png', { type: 'image/png' }))
  t.q('composer-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  await t.wait('picture-draft')
`
// Приложение заблокировано; код задан, но приложение открыто
const locked = (s) => (s.setup = { stage: 'locked', ring: null })
const lockable = (s) => (s.lock.enabled = true)
// Звонок: весть ядра о его ходе
const call = (stage, more = {}) => ({ id: 'call1', chatId: 'c1', outgoing: true, stage, video: false, reason: null, at: NOON, canGroup: true, group: null, ...more })
const callEvent = (stage, more) => ({ event: { event: 'call', data: call(stage, more) } })
const incoming = { outgoing: false }
const video = { video: true }
const incomingVideo = { outgoing: false, video: true }
// Групповой звонок. Человек: номер, имя, стадия и чего у него отличается от обычного
const person = (n, name, stage = 'active', more = {}) => ({ n, me: false, chatId: null, name, stage, reason: null, session: 1, ...more })
const me = (n) => person(n, 'Владимир', 'active', { me: true })
const alice = (stage, more) => person(1, 'Алиса', stage, { chatId: 'c1', ...more })
const boris = (stage, more) => person(2, 'Борис', stage, { chatId: 'c2', ...more })
const noname = (stage, more) => person(3, '', stage, { chatId: 'c4', ...more })
const absent = (reason) => ['ended', { reason }]
// Собрали мы: своего чата у звонка нет
const hosting = (...members) => ({ chatId: null, canGroup: false, group: { host: true, members: [me(0), ...members] } })
// Собрала Алиса, а мы участвуем
const invited = (...members) => ({ outgoing: false, canGroup: false, group: { host: false, members: [person(0, 'Алиса', 'active', { chatId: 'c1' }), ...members] } })
const trio = invited({ ...me(1) }, person(2, 'Борис', 'active', { chatId: 'c2' }), person(3, 'Глеб Незнакомов'), person(4, ''), person(5, 'Дарья', 'calling'))
const ten = Array.from({ length: 9 }, (unused, index) => person(index + 1, 'Участник с длинным именем № ' + (index + 1), 'active', { chatId: 'guest' + index }))
// Кто говорит и у кого выключен микрофон: так об этом пишет участникам окно организатора
const voices = (speaking, muted) => ({ event: { event: 'signal', data: { call: 'call1', member: 0, data: { type: 'voices', speaking, muted } } } })
const muteOf = (member) => ({ event: { event: 'signal', data: { call: 'call1', member, data: { type: 'mic', on: false } } } })
const goingEvent = (quiet) => ({ event: { event: 'going', data: [{ call: 'call1', chatId: 'c1', quiet }] } })
// Список микрофонов подставной: настоящий у каждого компьютера свой. У default подпись такая, какую даёт Chromium
const MICS = [
  { kind: 'audioinput', deviceId: 'default', groupId: 'g1', label: 'Default - Микрофон (Realtek USB Audio) (0db0:a74b)' },
  { kind: 'audioinput', deviceId: 'communications', groupId: 'g1', label: 'Communications - Микрофон (Realtek USB Audio) (0db0:a74b)' },
  { kind: 'audioinput', deviceId: 'm1', groupId: 'g1', label: 'Микрофон (Realtek USB Audio) (0db0:a74b)' },
  { kind: 'audioinput', deviceId: 'm2', groupId: 'g2', label: 'Головной телефон (Очень длинное название гарнитуры Bluetooth)' }
]
const micList = (list) => `navigator.mediaDevices.enumerateDevices = async () => (${JSON.stringify(list)})`
// Вместо микрофона — почти тишина: настоящий микрофон стенд не включает. Ровно ноль был бы отключённым микрофоном,
// о нём окно предупреждает. Или отказ с таким именем ошибки
const quietMic = (level) => `
  ${micList(MICS)}
  navigator.mediaDevices.getUserMedia = async () => {
    const context = new AudioContext()
    const out = context.createMediaStreamDestination()
    const source = context.createConstantSource()
    source.offset.value = ${level}
    source.connect(out)
    source.start()
    return out.stream
  }
`
const silentMic = quietMic(0.0001)
// Камеры тоже подставные: настоящую стенд не включает. Вместо неё неподвижный рисунок: левая и правая стороны
// у него разные, и видно, что своя картинка отражена, как в зеркале
const CAMERAS = [
  { kind: 'videoinput', deviceId: 'v1', groupId: 'g3', label: 'HD Pro Webcam (046d:0825)' },
  { kind: 'videoinput', deviceId: 'v2', groupId: 'g4', label: 'Камера в крышке ноутбука с очень длинным названием' }
]
// Предложение собеседнику окно здесь не составляет: в нём случайные ключи, и запросы к ядру каждый раз были бы
// другие, а ради своего адреса страница пошла бы в сеть
const withCamera = `
  ${silentMic}
  RTCPeerConnection.prototype.setLocalDescription = () => new Promise(() => {})
  ${micList([...MICS, ...CAMERAS])}
  const listen = navigator.mediaDevices.getUserMedia
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return listen(want)
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const pen = canvas.getContext('2d')
    const shade = pen.createLinearGradient(0, 0, 1280, 720)
    shade.addColorStop(0, '#31465c')
    shade.addColorStop(1, '#b0795a')
    pen.fillStyle = shade
    pen.fillRect(0, 0, 1280, 720)
    pen.fillStyle = '#f1d9c2'
    pen.beginPath()
    pen.arc(640, 300, 130, 0, 7)
    pen.fill()
    pen.beginPath()
    pen.ellipse(640, 720, 300, 250, 0, 0, 7)
    pen.fill()
    pen.font = '90px sans-serif'
    pen.fillText('слева', 60, 130)
    const stream = canvas.captureStream()
    // Рисунок не меняется, а новому <video> нужен свежий кадр: перерисовываем уголок
    setInterval(() => pen.fillRect(640, 300, 1, 1), 50)
    return stream
  }
`
// Камера есть, но включиться не может
const noCamera = (name) => `
  ${withCamera}
  ${name === 'NotFoundError' ? micList(MICS) : ''}
  const microphone = navigator.mediaDevices.getUserMedia
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (want.video) throw new DOMException('нет', '${name}')
    return microphone(want)
  }
`
// Позвонить с видео, у собеседника звонит
const videoCall = [withCamera, openChat(0), click('video-call-button'), `await t.wait('call-stage')`, callEvent('calling', video), callEvent('ringing', video)]
// Собрать групповой звонок. Соединение с участниками подставное: считается, что звук пошёл сразу. Часы стоят,
// иначе время разговора на снимках каждый раз было бы другим
const instantLines = `
  const now = Date.now()
  Date.now = () => now
  Object.defineProperty(RTCPeerConnection.prototype, 'connectionState', { get: () => 'connected' })
  RTCPeerConnection.prototype.setLocalDescription = function () {
    setTimeout(() => this.dispatchEvent(new Event('connectionstatechange')))
    return new Promise(() => {})
  }
`
const gather = [menu, click('gather-button'), `await t.wait('gather-person')`]
const gathered = [silentMic, instantLines, ...gather, click('gather-person'), click('gather-submit'), `await t.wait('call-panel')`]
const answered = (members) => [silentMic, openChat(0), callEvent('incoming', members), click('call-accept'), callEvent('active', members)]
// Выбрать микрофон на плашке звонка и дождаться, пока он включится
const pickMic = (id) => `
  await t.wait('call-mic')
  const select = t.q('call-mic')
  select.value = ${JSON.stringify(id)}
  select.dispatchEvent(new Event('change', { bubbles: true }))
`
const noMic = (name) => `
  ${micList(name === 'NotFoundError' ? [] : MICS)}
  navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('нет', '${name}') }
`
const LONG = 'Очень длинное имя, которое не помещается ни в строку списка, ни в шапку чата, ни в карточку собеседника целиком'
const longNames = (s) => {
  s.profile.name = LONG
  s.profile.deviceName = LONG
  s.chats[0].contactName = LONG
  s.chats[1].peerName = LONG
  s.chats[1].contactName = ''
  s.devices.devices[0].name = LONG
  s.devices.devices[1].name = LONG
}
const pairing = (s) => (s.setup = { stage: 'pairing', request: PAIR_REQUEST })
// Через «Телефон» подключены другие: об одном это известно, о втором неизвестно, через кого оно подключено
const connected = (s) => {
  s.devices.devices[2].via = [DEVICES[0], DEVICES[1]]
  s.devices.devices[3].via = null
}

// Новая версия приложения: скачана, с текстом «что нового»
const NEWS = { state: 'ready', version: '0.2.0', notes: 'Стикеры с манулом и выбор колонок в звонке.' }
const updated = (change) => (s) => (s.update = { ...NEWS, ...change })

// Стикеры в ленте: свой, чужой, подряд, опоздавший (у него пузырь остаётся), незнакомый (показан словами)
const sticker = (title) => '\u{1F431} Стикер: ' + title
const withStickers = (s) => {
  s.feeds.c1 = feed([
    { text: 'Ты где?', ts: NOON - 60 * MIN },
    { mine: true, text: sticker('В коробке'), ts: NOON - 50 * MIN },
    { text: sticker('Смешно'), ts: NOON - 40 * MIN },
    { text: sticker('Ем рыбку'), ts: NOON - 39 * MIN },
    { text: sticker('Пока'), ts: NOON - DAY, at: NOON - 30 * MIN, late: true },
    { mine: true, text: sticker('Космос'), ts: NOON - 20 * MIN },
    { mine: true, text: sticker('Лайк'), ts: NOON - 10 * MIN, fixed: false }
  ])
  s.chats[0].last = last(sticker('Лайк'), NOON - 10 * MIN, true)
}
const stickers = [openChat(0), click('emoji-button'), click('sticker-tab')]

// Ответы, правка, удаление и реакции в чате с Алисой
const reacted = (cat, people) => ({ cat, count: people.length, mine: people.includes(ME), people })
const quoted = (id, author, text, image = false) => ({ id, mine: author === ME, author, text, image })
const withNotes = (s) => {
  s.feeds.c1 = feed([
    { text: 'Во сколько встречаемся?', ts: NOON - 60 * MIN, reactions: [reacted('like', [ME])] },
    { mine: true, text: 'В шесть, у входа', ts: NOON - 50 * MIN, reply: quoted('log0', ALICE, 'Во сколько встречаемся?'), edited: NOON - 45 * MIN, reactions: [reacted('love', [ALICE])] },
    { mine: true, text: 'Это сообщение я убрал у Алисы', ts: NOON - 40 * MIN, removed: 'others' },
    { mine: true, ts: NOON - 30 * MIN, image: picture(320, 200), reactions: [reacted('wow', [ALICE])] },
    { text: 'Красиво!', ts: NOON - 20 * MIN, reply: quoted('log3', ME, '', true), reactions: [reacted('laugh', [ME, ALICE]), reacted('pray', [ALICE])] },
    { mine: true, text: sticker('Лайк'), ts: NOON - 10 * MIN, reactions: [reacted('sad', [ALICE])] }
  ])
  s.chats[0].last = last(sticker('Лайк'), NOON - 10 * MIN, true)
}
// Меню у n-го сообщения ленты, как от правой кнопки мыши
const messageMenu = (n) => `{
  const el = document.querySelectorAll('[data-testid="message"]')[${n}]
  const box = el.getBoundingClientRect()
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 40, clientY: box.top + 10 }))
  await t.wait('message-menu')
}`
// Рисунки страница грузит сама; снимок делаем, когда открылись все
const drawn = `await Promise.all([...document.querySelectorAll('img')].map((img) => img.decode().catch(() => {})))`
const notes = [openChat(0), drawn]

// Ключ чата с Алисой сменили сегодня в 11:30
const keys = (change) => (s) => Object.assign(s.chats[0], { changedAt: NOON - 30 * MIN, ...change })

// Группа. Встаёт в список первой; люди в ней — и знакомые, и те, с кем чата нет
const ZOYA = 'z7k2m4x9c1v5b8n3q6w8e2r4t7y9u1i3o5p7a9s1d3f5g7h9j1k3'
const member = (address, name, more = {}) => ({ address, name, contactName: '', me: false, member: true, admin: false, joined: true, ...more })
const invitee = (address, name, state, reach, more = {}) => ({ address, name, contactName: '', state, reach, ...more })
const said = (address, text, ts, more = {}) => ({ author: address, mine: address === ME, text, ts, ...more })
const happened = (address, kind, ts, more = {}) => ({ author: address, mine: address === ME, ts, event: { kind, who: null, title: null, ...more } })
const crowd = (admin) => [
  member(ME, 'Владимир', { me: true, admin: admin === ME }),
  member(ALICE, 'Алиса', { admin: admin === ALICE }),
  member(BORIS, 'Борис', { contactName: 'Боря (работа)' }),
  member(ZOYA, 'Зоя'),
  member(NONAME, '', { joined: false }),
  member(GLEB, 'Глеб', { member: false })
]
const feedGroup = () =>
  feed([
    happened(ALICE, 'created', NOON - 2 * DAY, { title: 'Дача' }),
    said(ALICE, 'Всем привет! Собираемся в субботу', NOON - 2 * DAY + MIN),
    happened(ALICE, 'added', NOON - 2 * DAY + 2 * MIN, { who: ME }),
    happened(ALICE, 'added', NOON - 2 * DAY + 3 * MIN, { who: GLEB }),
    said(GLEB, 'Я пас', NOON - DAY),
    happened(GLEB, 'left', NOON - DAY + MIN),
    said(BORIS, 'Беру мангал', NOON - 3 * HOUR),
    said(BORIS, 'Второе подряд: длинный текст, который не помещается в одну строку пузыря и поэтому переносится на следующую, а потом ещё на одну', NOON - 3 * HOUR + MIN),
    said(BORIS, '🔥👍', NOON - 3 * HOUR + 2 * MIN),
    said(ZOYA, sticker('Ем рыбку'), NOON - 2 * HOUR),
    said(ME, 'А я — шахматы', NOON - 110 * MIN),
    said(ME, 'И плед', NOON - 109 * MIN, { fixed: false }),
    happened(ALICE, 'renamed', NOON - 100 * MIN, { title: 'Дача в субботу' }),
    said(ZOYA, 'Вот дорога', NOON - 90 * MIN, { image: picture(320, 200) }),
    said(ZOYA, '', NOON - 89 * MIN, { image: picture(200, 200) }),
    said(NONAME, 'Опоздавшее', NOON - DAY - HOUR, { at: NOON - 60 * MIN, late: true }),
    said(ALICE, 'Жду всех', NOON - 5 * MIN)
  ])
const group = (more = {}, change = {}) => (s) => {
  const info = {
    key: 'group1', title: 'Дача в субботу', by: null, askedAt: null, agreed: false, people: crowd(ALICE), invites: [], leading: false, heir: null, outdated: false, ...more
  }
  const entry = { text: 'Жду всех', image: false, ts: NOON - 5 * MIN, at: NOON - 5 * MIN, history: false, mine: false, author: ALICE, event: null }
  s.chats.unshift(usual({ id: 'g1', peer: null, peerName: '', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 2 * DAY, size: 17, unread: 2, last: entry, group: info, ...change }))
  s.feeds.g1 = feedGroup()
}
const INVITES = [invitee(VERA, '', 'asked', 'online', { contactName: 'Вера' }), invitee(ALICE2, 'Алиса', 'asked', 'offline'), invitee(GLEB, 'Глеб', 'asked', 'outdated'), invitee(ZOYA, 'Зоя', 'no', 'online')]
const led = (more = {}, change) => group({ leading: true, people: crowd(ME), ...more }, change)
const ledWithInvites = led({ invites: INVITES, people: crowd(ME).slice(0, 3) })
// Приглашение: данных группы ещё нет, известно только, кто и куда зовёт
const asking = group({ by: { address: ALICE, name: 'Алиса', contactName: '' }, askedAt: NOON - 10 * MIN, people: [] }, { state: 'invited', peerJoined: false, last: null, size: 0, unread: 0 })
const noFeed = (change) => (s) => (change(s), (s.feeds.g1 = []))
const alone = (s) => led({ people: crowd(ME).slice(0, 1) })(s)
const groupInfo = [openChat(0), click('chat-info')]
const groupNew = [menu, click('new-group-button'), `await t.wait('group-candidate')`]
const groupInvite = [...groupInfo, click('group-invite-open'), `await t.wait('group-candidate')`]

// Поиск по переписке: что ядро нашло. word — слово запроса, его места в тексте выделяются
const hit = (chatId, pos, text, word, more = {}) => {
  const marks = []
  const low = text.toLowerCase().replace(/ё/g, 'е')
  for (let at = low.indexOf(word); at !== -1; at = low.indexOf(word, at + 1)) marks.push([at, at + word.length])
  return { chatId, pos, id: 'log' + (pos - 1), mine: false, author: null, ts: NOON, at: NOON, image: false, text, marks, ...more }
}
const found = (results, total = results.length) => (s) => (s.found = { total, results })
const FOUND = [
  hit('c2', 130, 'Сообщение № 130', 'сообщ', { mine: true, at: NOON - 2 * HOUR }),
  hit('c1', 1, 'Привет! Это сообщение из истории', 'сообщ', { at: NOON - 2 * DAY - 3 * HOUR }),
  hit('c3', 2, 'Подпись к картинке и сообщение', 'сообщ', { image: true, at: NOON - 3 * DAY }),
  hit('c2', 5, '…в котором искомое сообщение стоит далеко от начала, а дальше текст не помещается в строку', 'сообщ', { at: NOON - 6 * DAY })
]
const findMessages = (word = 'сообщ') => [type('chat-search', word), `await t.wait('found-message')`]

const SCENES = [
  { name: 'setup-choose', state: (s) => (s.setup = { stage: 'choose' }) },
  { name: 'setup-pairing', state: (s) => (s.setup = { stage: 'pairing', request: PAIR_REQUEST }) },
  { name: 'setup-pairing-filled', state: (s) => (s.setup = { stage: 'pairing', request: PAIR_REQUEST }), steps: [type('pair-response', PAIR_RESPONSE)] },
  { name: 'setup-choose-error', state: (s) => ((s.setup = { stage: 'choose' }), (s.fail['setup.create'] = 'Не удалось создать личность: папка занята другим экземпляром')), steps: [click('setup-create')] },
  { name: 'setup-choose-dark', state: (s) => (s.setup = { stage: 'choose' }), theme: 'dark' },

  { name: 'main-empty' },
  { name: 'main-empty-dark', theme: 'dark', steps: [] },
  { name: 'main-no-chats', state: (s) => ((s.chats = []), (s.devices.devices = s.devices.devices.slice(0, 1))) },
  { name: 'main-min-size', size: [720, 480], steps: [openChat(0)] },
  { name: 'main-large', size: [1500, 900], steps: [openChat(0)] },

  { name: 'chat-alice', steps: [openChat(0)] },
  { name: 'chat-alice-top', steps: [openChat(0), feedTop] },
  { name: 'chat-alice-dark', theme: 'dark', steps: [openChat(0)] },
  { name: 'chat-alice-dark-top', theme: 'dark', steps: [openChat(0), feedTop] },
  { name: 'chat-boris-long', steps: [openChat(1)] },
  { name: 'chat-boris-long-top', steps: [openChat(1), feedTop] },
  { name: 'chat-twin-picture', steps: [openChat(2)] },
  { name: 'chat-noname', steps: [openChat(3)] },
  { name: 'chat-waiting', steps: [openChat(4)] },
  { name: 'chat-joining', steps: [openChat(5)] },
  { name: 'chat-revoked', steps: [openChat(6)] },
  { name: 'chat-typed', steps: [openChat(0), type('composer-input', 'Набранный текст\nв две строки')] },
  { name: 'chat-send-error', state: (s) => (s.fail['msg.send'] = 'Сообщение не отправлено: устройство отозвано'), steps: [openChat(0), type('composer-input', 'не уйдёт'), click('composer-send')] },
  { name: 'chat-emoji', steps: [openChat(0), click('emoji-button')] },
  { name: 'chat-emoji-tab', steps: [openChat(0), click('emoji-button'), click('emoji-tab', 3)] },
  { name: 'chat-emoji-cats', steps: [openChat(0), click('emoji-button'), click('emoji-tab', 1)] },
  { name: 'chat-emoji-dark', theme: 'dark', steps: [openChat(0), click('emoji-button')] },
  { name: 'chat-lightbox', steps: [openChat(0), `t.q('message-picture').querySelector('img').click()`] },
  { name: 'chat-contact', steps: [openChat(1), click('chat-info')] },
  { name: 'chat-contact-noname', steps: [openChat(3), click('chat-info')] },
  { name: 'chat-contact-joining', steps: [openChat(5), click('chat-info')] },
  { name: 'chat-contact-dark', theme: 'dark', steps: [openChat(1), click('chat-info')] },

  { name: 'chat-notes', state: withNotes, steps: notes },
  { name: 'chat-notes-dark', state: withNotes, theme: 'dark', steps: [...notes] },
  { name: 'chat-notes-menu', state: withNotes, steps: [...notes, messageMenu(0)] },
  { name: 'chat-notes-menu-dark', state: withNotes, theme: 'dark', steps: [...notes, messageMenu(1)] },
  { name: 'chat-notes-reply', state: withNotes, steps: [...notes, messageMenu(0), click('menu-reply')] },
  { name: 'chat-notes-edit', state: withNotes, steps: [...notes, type('composer-input', 'черновик'), messageMenu(1), click('menu-edit')] },
  { name: 'chat-notes-remove-mine', state: withNotes, steps: [...notes, messageMenu(1), click('menu-remove')] },
  { name: 'chat-notes-remove-other', state: withNotes, steps: [...notes, messageMenu(0), click('menu-remove')] },

  { name: 'search', steps: [type('chat-search', 'али')] },
  { name: 'search-empty', steps: [type('chat-search', 'нет такого')] },
  { name: 'search-dark', theme: 'dark', steps: [type('chat-search', 'бор')] },
  // Поиск по переписке: найденные сообщения под найденными чатами
  { name: 'search-messages', state: found(FOUND), steps: findMessages() },
  { name: 'search-messages-dark', state: found(FOUND), theme: 'dark', steps: [...findMessages()] },
  { name: 'search-messages-min-size', size: [720, 480], state: found(FOUND), steps: findMessages() },
  { name: 'search-messages-many', state: found(FOUND, 240), steps: findMessages() },
  { name: 'search-messages-and-chats', state: found([hit('c1', 1, 'Алиса, привет! Это сообщение из истории', 'али', { at: NOON - 2 * DAY - 3 * HOUR })]), steps: findMessages('али') },
  // Щелчок по найденному: чат открывается, лента подгружает раннее и подсвечивает сообщение
  { name: 'search-messages-open', state: found(FOUND), steps: [...findMessages(), click('found-message', 3), `await t.wait('chat')`, `await new Promise((r) => setTimeout(r, 1500))`] },

  { name: 'menu', steps: [menu] },
  { name: 'menu-dark', theme: 'dark', steps: [menu] },
  { name: 'menu-noname', state: (s) => ((s.profile.name = ''), (s.peers = 0)), steps: [menu] },
  { name: 'menu-revoked', state: (s) => (s.profile.revoked = 'done'), steps: [menu] },

  { name: 'dialog-new', steps: [menu, click('new-chat-button')] },
  { name: 'dialog-new-filled', steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), type('new-chat-name', 'Боря')] },
  { name: 'dialog-new-created', steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), click('new-chat-submit')] },
  { name: 'dialog-new-error', state: (s) => (s.fail['chats.create'] = 'Это не адрес: в нём должно быть 52 знака'), steps: [menu, click('new-chat-button'), type('new-chat-address', 'abc'), click('new-chat-submit')] },
  { name: 'dialog-new-dark', theme: 'dark', steps: [menu, click('new-chat-button')] },
  { name: 'dialog-join', steps: [menu, click('join-button')] },
  { name: 'dialog-join-error', state: (s) => (s.fail['chats.join'] = 'Приглашение не разобрано'), steps: [menu, click('join-button'), type('join-invite', 'abc'), click('join-submit')] },
  { name: 'dialog-name', steps: [menu, click('my-name-button')] },
  { name: 'dialog-name-dark', theme: 'dark', steps: [menu, click('my-name-button')] },

  { name: 'devices', steps: [menu, click('devices-button')] },
  { name: 'devices-bottom', steps: [menu, click('devices-button'), `t.q('dialog').scrollTop = 100000`, `t.q('devices').scrollTop = 100000`] },
  { name: 'devices-dark', theme: 'dark', steps: [menu, click('devices-button')] },
  { name: 'devices-rename', steps: [menu, click('devices-button'), click('device-rename')] },
  { name: 'devices-revoke-confirm', steps: [menu, click('devices-button'), click('device-revoke')] },
  { name: 'devices-revoke-error', state: (s) => (s.fail['devices.revoke'] = 'Отзыв не записан'), steps: [menu, click('devices-button'), click('device-revoke'), click('device-revoke-confirm')] },
  { name: 'devices-attest', steps: [menu, click('devices-button'), click('device-add'), `t.q('attest-request').scrollIntoView()`] },
  { name: 'devices-attest-done', steps: [menu, click('devices-button'), click('device-add'), type('attest-request', PAIR_REQUEST), click('attest-submit'), `t.q('attest-response').scrollIntoView()`] },
  { name: 'devices-attest-error', state: (s) => (s.fail['devices.attest'] = 'Запрос не разобран'), steps: [menu, click('devices-button'), click('device-add'), type('attest-request', 'abc'), click('attest-submit'), `t.q('attest-error').scrollIntoView()`] },
  { name: 'devices-quiet', state: (s) => (s.devices.quiet = true), steps: [menu, click('devices-button')] },
  { name: 'devices-waiting', state: (s) => ((s.devices.accountReady = false), (s.devices.devices = []), (s.profile.accountReady = false), (s.chats = [])), steps: [menu, click('devices-button')] },
  { name: 'devices-moving', state: (s) => (s.devices.moving = true), steps: [menu, click('devices-button')] },
  { name: 'devices-new-key', state: (s) => ((s.devices.devices[1].account = 'waiting'), (s.devices.devices[3].account = 'waiting')), steps: [menu, click('devices-button')] },
  { name: 'devices-revoke-connected', state: connected, steps: [menu, click('devices-button'), click('device-revoke')] },
  { name: 'devices-revoke-connected-own', state: connected, steps: [menu, click('devices-button'), click('device-revoke'), click('revoke-own', 1)] },
  { name: 'devices-revoke-connected-all', state: connected, steps: [menu, click('devices-button'), click('device-revoke'), click('revoke-own', 0), click('revoke-own', 1)] },
  { name: 'devices-revoke-connected-dark', state: connected, theme: 'dark', steps: [menu, click('devices-button'), click('device-revoke'), click('revoke-own', 0)] },
  { name: 'devices-from-reminder', steps: [click('reminder-open')] },

  { name: 'account-waiting', state: (s) => ((s.devices.accountReady = false), (s.devices.devices = []), (s.profile.accountReady = false), (s.chats = [])) },
  { name: 'revoked-done', state: (s) => ((s.profile.revoked = 'done'), (s.devices.devices[0].revoke = 'done'), (s.devices.devices[0].account = 'revoked')), steps: [openChat(0)] },
  { name: 'revoked-pending', state: (s) => ((s.profile.revoked = 'pending'), (s.devices.devices[0].revoke = 'pending'), (s.devices.devices[0].account = 'revoking')), steps: [openChat(0)] },
  { name: 'revoked-dark', state: (s) => (s.profile.revoked = 'done'), theme: 'dark', steps: [openChat(0)] },
  { name: 'fatal', steps: [openChat(0), { event: { event: 'fatal', data: { text: 'Ядро остановилось: диск переполнен' } } }] },
  { name: 'fatal-dark', theme: 'dark', steps: [openChat(0), { event: { event: 'fatal', data: { text: 'Ядро остановилось: диск переполнен' } } }] },

  { name: 'starting', starting: true, state: (s) => (s.hang = true) },
  { name: 'starting-dark', starting: true, theme: 'dark', state: (s) => (s.hang = true) },
  { name: 'starting-fatal', starting: true, state: (s) => (s.fail['setup.state'] = 'Папка данных занята другим экземпляром') },
  { name: 'setup-pairing-dark', theme: 'dark', state: pairing },
  { name: 'setup-pairing-min', size: [720, 480], state: pairing },
  { name: 'setup-pairing-error', state: (s) => (pairing(s), (s.fail['setup.finish'] = 'Ответ не разобран: это не ответ на запрос этого устройства')), steps: [type('pair-response', 'abc'), click('pair-submit')] },
  { name: 'setup-choose-min', size: [720, 480], state: (s) => (s.setup = { stage: 'choose' }) },

  { name: 'hover-chat', steps: [{ hover: ['chat-item', 1] }] },
  { name: 'hover-chat-dark', theme: 'dark', steps: [{ hover: ['chat-item', 1] }] },
  { name: 'hover-send', steps: [openChat(0), type('composer-input', 'текст'), { hover: ['composer-send'] }] },
  { name: 'hover-emoji', steps: [openChat(0), click('emoji-button'), { hover: ['emoji-item', 5] }] },
  { name: 'hover-menu-item', steps: [menu, { hover: ['devices-button'] }] },
  { name: 'hover-button', steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), { hover: ['new-chat-submit'] }] },
  { name: 'hover-device-revoke', steps: [menu, click('devices-button'), { hover: ['device-revoke'] }] },
  { name: 'hover-chat-info', steps: [openChat(0), { hover: ['chat-info'] }] },
  { name: 'focus-search', steps: [`t.q('chat-search').focus()`] },
  { name: 'focus-composer', steps: [openChat(0), `t.q('composer-input').focus()`] },
  { name: 'focus-composer-dark', theme: 'dark', steps: [openChat(0), `t.q('composer-input').focus()`] },

  { name: 'picture-draft', steps: [openChat(0), paste(320, 200)] },
  { name: 'picture-draft-caption', steps: [openChat(0), paste(320, 200), type('composer-input', 'Подпись к картинке')] },
  { name: 'picture-draft-large', steps: [openChat(0), paste(4200, 2800)] },
  { name: 'picture-draft-dark', theme: 'dark', steps: [openChat(0), paste(200, 400)] },
  { name: 'composer-many-lines', steps: [openChat(0), type('composer-input', Array.from({ length: 14 }, (unused, i) => 'Строка ' + (i + 1)).join('\n'))] },
  { name: 'chat-empty-feed', state: (s) => ((s.feeds.c1 = []), (s.chats[0].last = null), (s.chats[0].size = 0)), steps: [openChat(0)] },
  { name: 'chat-read-error', state: (s) => (s.fail['feed.read'] = 'Лента не читается'), steps: [openChat(0)] },

  { name: 'long-names', state: longNames, steps: [openChat(0)] },
  { name: 'long-names-second', state: longNames, steps: [openChat(1)] },
  { name: 'long-names-menu', state: longNames, steps: [menu] },
  { name: 'long-names-contact', state: longNames, steps: [openChat(0), click('chat-info')] },
  { name: 'long-names-devices', state: longNames, steps: [menu, click('devices-button')] },
  { name: 'long-names-min', size: [720, 480], state: longNames, steps: [openChat(0)] },

  { name: 'menu-copied', steps: [menu, holdCopied, click('my-address-copy')] },
  { name: 'menu-min', size: [720, 480], steps: [menu] },
  { name: 'menu-peers-one', state: (s) => (s.peers = 1), steps: [menu] },
  { name: 'menu-peers-five', state: (s) => (s.peers = 5), steps: [menu] },
  { name: 'chat-waiting-dark', theme: 'dark', steps: [openChat(4)] },
  { name: 'chat-invite-copied', state: (s) => Object.assign(s.chats[0], { peerJoined: false, last: null, size: 0 }) && (s.feeds.c1 = []), steps: [openChat(0), holdCopied, `await t.wait('invite-banner'); t.q('invite-banner').querySelector('button').click()`] },
  { name: 'chat-lightbox-dark', theme: 'dark', steps: [openChat(0), `t.q('message-picture').querySelector('img').click()`] },
  { name: 'dialog-join-dark', theme: 'dark', steps: [menu, click('join-button')] },
  { name: 'dialog-new-created-dark', theme: 'dark', steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), click('new-chat-submit')] },
  { name: 'dialog-new-min', size: [720, 480], steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), click('new-chat-submit')] },
  { name: 'dialog-name-error', state: (s) => (s.fail['profile.rename'] = 'Имя длиннее 64 знаков'), steps: [menu, click('my-name-button'), type('my-name-input', 'Новое имя'), click('my-name-submit')] },
  { name: 'contact-rename-error', state: (s) => (s.fail['contacts.rename'] = 'Подпись не записана'), steps: [openChat(1), click('chat-info'), type('contact-name-input', 'Борис Петрович'), click('contact-name-submit')] },
  { name: 'devices-min', size: [720, 480], steps: [menu, click('devices-button')] },
  { name: 'devices-large', size: [1500, 900], steps: [menu, click('devices-button')] },
  { name: 'devices-rename-dark', theme: 'dark', steps: [menu, click('devices-button'), click('device-rename')] },
  { name: 'devices-rename-error', state: (s) => (s.fail['devices.rename'] = 'Имя не записано'), steps: [menu, click('devices-button'), click('device-rename'), type('device-rename-input', 'Рабочий ноутбук'), click('device-rename-submit')] },
  { name: 'devices-revoke-confirm-dark', theme: 'dark', steps: [menu, click('devices-button'), click('device-revoke')] },
  { name: 'devices-attest-done-dark', theme: 'dark', steps: [menu, click('devices-button'), click('device-add'), type('attest-request', PAIR_REQUEST), click('attest-submit'), `t.q('attest-response').scrollIntoView()`] },
  { name: 'devices-revoked-self', state: (s) => ((s.profile.revoked = 'done'), (s.devices.devices[0].revoke = 'done'), (s.devices.devices[0].account = 'revoked')), steps: [menu, click('devices-button')] },
  { name: 'account-waiting-dark', state: (s) => ((s.devices.accountReady = false), (s.devices.devices = []), (s.profile.accountReady = false), (s.chats = [])), theme: 'dark', steps: [] },
  { name: 'reminder-two', state: (s) => ((s.devices.devices[1].silent = true), (s.devices.devices[1].seen = NOON - 30 * DAY)) },
  { name: 'reminder-none', state: (s) => (s.devices.devices = s.devices.devices.filter((device) => !device.silent)) },

  // Чат готов, но собеседник ещё не вошёл: приглашение над лентой; и чат без сообщений
  { name: 'chat-peer-not-joined', state: (s) => Object.assign(s.chats[0], { peerJoined: false, last: null, size: 0 }) && (s.feeds.c1 = []), steps: [openChat(0)] },
  { name: 'chat-peer-not-joined-dark', state: (s) => Object.assign(s.chats[0], { peerJoined: false, last: null, size: 0 }) && (s.feeds.c1 = []), theme: 'dark', steps: [openChat(0)] },
  { name: 'chat-history-last', state: (s) => (s.chats[1].last = { text: 'Сообщение из истории', image: false, ts: NOON - 9 * DAY, at: NOON - HOUR, history: true, mine: false }) },
  { name: 'dialog-new-existing', state: (s) => (s.existing = true), steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), click('new-chat-submit')] },
  { name: 'dialog-join-filled', steps: [menu, click('join-button'), type('join-invite', INVITE)] },
  { name: 'dialog-name-filled', steps: [menu, click('my-name-button'), type('my-name-input', 'Владимир Петрович')] },
  { name: 'dialog-name-empty', state: (s) => (s.profile.name = ''), steps: [menu, click('my-name-button')] },
  { name: 'contact-filled', steps: [openChat(0), click('chat-info'), type('contact-name-input', 'Алиса из отдела')] },
  { name: 'contact-revoked', steps: [openChat(6), click('chat-info')] },
  { name: 'emoji-all-tabs-4', steps: [openChat(0), click('emoji-button'), click('emoji-tab', 4)] },
  { name: 'emoji-all-tabs-6', steps: [openChat(0), click('emoji-button'), click('emoji-tab', 6)] },
  { name: 'emoji-picked', steps: [openChat(0), click('emoji-button'), click('emoji-item', 0), click('emoji-item', 9)] },
  { name: 'large-empty', size: [1500, 900] },
  { name: 'large-dark-chat', size: [1500, 900], theme: 'dark', steps: [openChat(0)] },
  { name: 'min-dark-chat', size: [720, 480], theme: 'dark', steps: [openChat(1)] },
  { name: 'min-contact', size: [720, 480], steps: [openChat(1), click('chat-info')] },
  { name: 'min-emoji', size: [720, 480], steps: [openChat(0), click('emoji-button')] },
  { name: 'min-picture-draft', size: [720, 480], steps: [openChat(0), paste(320, 200)] },
  { name: 'tall-narrow', size: [720, 1000], steps: [openChat(0)] },
  // Переход клавишей Tab: какой элемент получает ввод и как он при этом выглядит
  { name: 'tab-main-1', steps: [tab(1)] },
  { name: 'tab-main-2', steps: [tab(2)] },
  { name: 'tab-main-4', steps: [tab(4)] },
  { name: 'tab-main-dark-3', theme: 'dark', steps: [tab(3)] },
  { name: 'tab-chat-1', steps: [openChat(0), tab(1)] },
  { name: 'tab-chat-2', steps: [openChat(0), tab(2)] },
  { name: 'tab-chat-back-1', steps: [openChat(0), { key: 'Tab', times: 1, shift: true }] },
  { name: 'tab-menu-1', steps: [menu, tab(1)] },
  { name: 'tab-menu-3', steps: [menu, tab(3)] },
  { name: 'tab-dialog-new-1', steps: [menu, click('new-chat-button'), tab(1)] },
  { name: 'tab-dialog-new-2', steps: [menu, click('new-chat-button'), tab(2)] },
  { name: 'tab-devices-2', steps: [menu, click('devices-button'), tab(2)] },
  { name: 'tab-setup-1', state: (s) => (s.setup = { stage: 'choose' }), steps: [tab(1)] },
  { name: 'tab-setup-2', state: (s) => (s.setup = { stage: 'choose' }), steps: [tab(2)] },
  // Запрос ещё выполняется: ядро не ответило, окно показывает ожидание
  { name: 'busy-setup-create', state: (s) => ((s.setup = { stage: 'choose' }), (s.slow['setup.create'] = true)), steps: [click('setup-create')] },
  { name: 'busy-setup-pair', state: (s) => ((s.setup = { stage: 'choose' }), (s.slow['setup.pair'] = true)), steps: [click('setup-pair')] },
  { name: 'busy-setup-finish', state: (s) => (pairing(s), (s.slow['setup.finish'] = true)), steps: [type('pair-response', 'abc'), click('pair-submit')] },
  { name: 'busy-send', state: (s) => (s.slow['msg.send'] = true), steps: [openChat(0), type('composer-input', 'ещё уходит'), click('composer-send')] },
  { name: 'busy-send-dark', state: (s) => (s.slow['msg.send'] = true), theme: 'dark', steps: [openChat(0), type('composer-input', 'ещё уходит'), click('composer-send')] },
  { name: 'busy-picture-send', state: (s) => (s.slow['picture.send'] = true), steps: [openChat(0), paste(320, 200), click('composer-send')] },
  { name: 'busy-new-chat', state: (s) => (s.slow['chats.create'] = true), steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), click('new-chat-submit')] },
  { name: 'busy-join', state: (s) => (s.slow['chats.join'] = true), steps: [menu, click('join-button'), type('join-invite', 'abc'), click('join-submit')] },
  { name: 'busy-name', state: (s) => (s.slow['profile.rename'] = true), steps: [menu, click('my-name-button'), type('my-name-input', 'Новое имя'), click('my-name-submit')] },
  { name: 'busy-contact', state: (s) => (s.slow['contacts.rename'] = true), steps: [openChat(1), click('chat-info'), type('contact-name-input', 'Борис Петрович'), click('contact-name-submit')] },
  { name: 'busy-revoke', state: (s) => (s.slow['devices.revoke'] = true), steps: [menu, click('devices-button'), click('device-revoke'), click('device-revoke-confirm')] },
  { name: 'busy-attest', state: (s) => (s.slow['devices.attest'] = true), steps: [menu, click('devices-button'), click('device-add'), type('attest-request', 'abc'), click('attest-submit')] },
  { name: 'busy-device-rename', state: (s) => (s.slow['devices.rename'] = true), steps: [menu, click('devices-button'), click('device-rename'), type('device-rename-input', 'Рабочий ноутбук'), click('device-rename-submit')] },
  { name: 'busy-feed', state: (s) => (s.slow['feed.read'] = true), steps: [openChat(0)] },
  { name: 'busy-feed-dark', state: (s) => (s.slow['feed.read'] = true), theme: 'dark', steps: [openChat(0)] },
  { name: 'busy-chats', state: (s) => (s.slow['chats.list'] = true) },
  { name: 'busy-profile', starting: true, state: (s) => (s.slow['profile'] = true) },
  { name: 'busy-devices', state: (s) => (s.slow['devices.list'] = true), steps: [menu, click('devices-button')] },
  { name: 'busy-invite', state: (s) => (Object.assign(s.chats[0], { peerJoined: false, last: null, size: 0 }), (s.feeds.c1 = []), (s.slow['chats.invite'] = true)), steps: [openChat(0)] },
  { name: 'busy-picture-read', state: (s) => (s.slow['picture.read'] = true), steps: [openChat(0)] },
  // Клавиши: что окно делает по Enter и Esc. Видно по снимку после нажатия и по запросам к ядру
  { name: 'key-enter-send', steps: [openChat(0), type('composer-input', 'по Enter'), `t.q('composer-input').focus()`, { key: 'Enter' }] },
  { name: 'key-shift-enter', steps: [openChat(0), type('composer-input', 'не уходит'), `t.q('composer-input').focus()`, { key: 'Enter', shift: true }] },
  { name: 'key-enter-empty', steps: [openChat(0), `t.q('composer-input').focus()`, { key: 'Enter' }] },
  { name: 'key-escape-dialog', steps: [menu, click('new-chat-button'), { key: 'Escape' }] },
  { name: 'key-escape-menu', steps: [menu, { key: 'Escape' }] },
  { name: 'key-escape-lightbox', steps: [openChat(0), `t.q('message-picture').querySelector('img').click()`, { key: 'Escape' }] },
  { name: 'key-escape-emoji', steps: [openChat(0), click('emoji-button'), `t.q('composer-input').focus()`, { key: 'Escape' }] },
  { name: 'key-escape-search', steps: [type('chat-search', 'али'), `t.q('chat-search').focus()`, { key: 'Escape' }] },
  { name: 'key-escape-contact', steps: [openChat(1), click('chat-info'), { key: 'Escape' }] },
  { name: 'key-escape-devices', steps: [menu, click('devices-button'), { key: 'Escape' }] },
  { name: 'key-escape-revoke-confirm', steps: [menu, click('devices-button'), click('device-revoke'), { key: 'Escape' }] },
  { name: 'key-enter-search', steps: [type('chat-search', 'али'), `t.q('chat-search').focus()`, { key: 'Enter' }] },
  // Более ранние сообщения: второй запрос ленты и вид после него
  { name: 'chat-earlier', steps: [openChat(1), feedTop, earlier] },
  { name: 'chat-earlier-top', steps: [openChat(1), feedTop, earlier, feedTop] },
  // Нажатие мимо: закрывает меню, диалог, смайлики, крупную картинку
  { name: 'click-out-menu', steps: [menu, outsideRight] },
  { name: 'click-in-menu', steps: [menu, outside] },
  { name: 'click-out-dialog', steps: [menu, click('new-chat-button'), outsideRight] },
  { name: 'click-out-devices', steps: [menu, click('devices-button'), outsideRight] },
  { name: 'click-out-emoji', steps: [openChat(0), click('emoji-button'), outside] },
  { name: 'click-out-lightbox', steps: [openChat(0), `t.q('message-picture').querySelector('img').click()`, outside] },
  // Отметка «прочитано»: окно ставит её, только когда в него смотрят. Скрытое окно так не считает,
  // поэтому страница получает ответ «в окно смотрят» и событие возврата в окно
  { name: 'seen-on-focus', steps: [openChat(0), lookAt] },
  { name: 'seen-unread-chat', steps: [openChat(1), lookAt] },
  { name: 'seen-before-open', steps: [lookAt, openChat(1)] },
  { name: 'seen-twice', steps: [openChat(0), lookAt, lookAt] },
  { name: 'seen-two-chats', steps: [lookAt, openChat(0), openChat(1), openChat(0)] },
  // События прокрутки от самого окна стенд до страницы не допускает (см. shoot.js), и та считает,
  // что лента всё ещё внизу. Сообщаем сами: шаг scrolled
  { name: 'seen-not-at-bottom', steps: [openChat(1), feedTop, scrolled, lookAt] },
  { name: 'seen-back-at-bottom', steps: [openChat(1), feedTop, scrolled, lookAt, `t.q('feed').scrollTop = 100000`, scrolled] },
  { name: 'chat-earlier-kept', steps: [openChat(1), feedTop, scrolled, earlier] },
  { name: 'chat-earlier-kept-dark', theme: 'dark', steps: [openChat(1), feedTop, scrolled, earlier] },
  // Звонок. Разговор со звуком здесь не показать: второго окна нет, дальше «Соединяемся…» сцена не идёт
  { name: 'call-ringing', steps: [openChat(0), callEvent('calling'), callEvent('ringing')] },
  { name: 'call-ringing-dark', theme: 'dark', steps: [openChat(0), callEvent('calling'), callEvent('ringing')] },
  { name: 'call-incoming', steps: [openChat(1), callEvent('incoming', incoming)] },
  { name: 'call-incoming-dark', theme: 'dark', steps: [openChat(1), callEvent('incoming', incoming)] },
  { name: 'call-incoming-no-chat', state: (s) => (s.call = call('incoming', incoming)) },
  { name: 'call-incoming-min-size', size: [720, 480], steps: [openChat(0), callEvent('incoming', incoming)] },
  { name: 'call-incoming-long-name', state: longNames, steps: [openChat(0), callEvent('incoming', incoming)] },
  { name: 'call-over-dialog', steps: [menu, click('new-chat-button'), callEvent('incoming', incoming)] },
  { name: 'call-connecting', steps: [silentMic, openChat(0), callEvent('incoming', incoming), click('call-accept'), callEvent('active', incoming)] },
  { name: 'call-muted', steps: [silentMic, openChat(0), callEvent('incoming', incoming), click('call-accept'), callEvent('active', incoming), click('call-mute')] },
  { name: 'call-muted-dark', theme: 'dark', steps: [silentMic, openChat(0), callEvent('incoming', incoming), click('call-accept'), callEvent('active', incoming), click('call-mute')] },
  { name: 'call-no-mic', steps: [noMic('NotFoundError'), openChat(0), click('call-button')] },
  { name: 'call-no-mic-dark', theme: 'dark', steps: [noMic('NotFoundError'), openChat(0), click('call-button')] },
  { name: 'call-accept-refused', steps: [noMic('NotAllowedError'), openChat(0), callEvent('incoming', incoming), click('call-accept')] },
  { name: 'call-mic-chosen', steps: [silentMic, openChat(0), callEvent('incoming', incoming), click('call-accept'), callEvent('active', incoming), pickMic('m2')] },
  { name: 'call-mic-chosen-dark', theme: 'dark', steps: [silentMic, openChat(0), callEvent('incoming', incoming), click('call-accept'), callEvent('active', incoming), pickMic('m2')] },
  { name: 'call-mic-silent', steps: [quietMic(0), openChat(0), callEvent('incoming', incoming), click('call-accept'), callEvent('active', incoming), `await t.wait('call-mic-silent')`] },
  { name: 'call-missed', steps: [openChat(0), callEvent('incoming', incoming), callEvent('ended', { ...incoming, reason: 'missed' })] },
  { name: 'call-failed', steps: [openChat(0), callEvent('calling'), callEvent('ended', { reason: 'failed' })] },
  { name: 'call-start-request', steps: [silentMic, openChat(0), click('call-button')] },
  { name: 'call-end-request', steps: [openChat(0), callEvent('calling'), click('call-end')] },
  // Видеозвонок. Картинки собеседника здесь нет по той же причине: его окно есть только в самопроверке
  { name: 'video-incoming', steps: [openChat(1), callEvent('incoming', incomingVideo)] },
  { name: 'video-incoming-dark', theme: 'dark', steps: [openChat(1), callEvent('incoming', incomingVideo)] },
  { name: 'video-ringing', steps: [...videoCall] },
  { name: 'video-ringing-dark', theme: 'dark', steps: [...videoCall] },
  { name: 'video-min-size', size: [720, 480], steps: [...videoCall, callEvent('active', video), click('call-settings-button')] },
  { name: 'video-long-name', state: longNames, steps: [...videoCall, callEvent('active', video)] },
  { name: 'video-connecting', steps: [...videoCall, callEvent('active', video)] },
  { name: 'video-connecting-dark', theme: 'dark', steps: [...videoCall, callEvent('active', video)] },
  { name: 'video-settings', steps: [...videoCall, callEvent('active', video), click('call-settings-button')] },
  { name: 'video-settings-dark', theme: 'dark', steps: [...videoCall, callEvent('active', video), click('call-settings-button')] },
  { name: 'video-small', steps: [...videoCall, callEvent('active', video), click('call-collapse')] },
  { name: 'video-small-dark', theme: 'dark', steps: [...videoCall, callEvent('active', video), click('call-collapse')] },
  { name: 'video-small-min-size', size: [720, 480], steps: [...videoCall, callEvent('active', video), click('call-collapse')] },
  { name: 'video-expanded-back', steps: [...videoCall, callEvent('active', video), click('call-collapse'), click('call-expand')] },
  { name: 'video-other-chat', steps: [...videoCall, callEvent('active', video), openChat(1)] },
  { name: 'video-menu-over', steps: [...videoCall, callEvent('active', video), menu] },
  { name: 'video-camera-off', steps: [...videoCall, callEvent('active', video), click('call-camera')] },
  { name: 'video-camera-on', steps: [withCamera, openChat(0), callEvent('incoming', incoming), click('call-accept'), callEvent('active', incoming), click('call-camera')] },
  { name: 'video-accept-voice', steps: [withCamera, openChat(0), callEvent('incoming', incomingVideo), click('call-accept'), callEvent('active', incomingVideo)] },
  { name: 'video-accept', steps: [withCamera, openChat(0), callEvent('incoming', incomingVideo), click('call-accept-video'), callEvent('active', incomingVideo)] },
  { name: 'video-no-camera', steps: [noCamera('NotFoundError'), openChat(0), click('video-call-button')] },
  { name: 'video-no-camera-dark', theme: 'dark', steps: [noCamera('NotFoundError'), openChat(0), click('video-call-button')] },
  { name: 'video-camera-busy', steps: [noCamera('NotReadableError'), openChat(0), callEvent('incoming', incomingVideo), click('call-accept-video')] },
  { name: 'video-missed', steps: [openChat(0), callEvent('incoming', incomingVideo), callEvent('ended', { ...incomingVideo, reason: 'missed' })] },
  { name: 'group-gather', steps: gather },
  { name: 'group-gather-picked', steps: [...gather, click('gather-person'), click('gather-person', 2)] },
  { name: 'group-gather-picked-dark', theme: 'dark', steps: [...gather, click('gather-person'), click('gather-person', 2)] },
  { name: 'group-gather-long-names', size: [720, 480], state: longNames, steps: gather },
  { name: 'group-gather-empty', state: (s) => (s.reach = []), steps: [menu, click('gather-button')] },
  { name: 'group-ringing', steps: [...gathered, callEvent('ringing', hosting(alice('ringing'), boris('calling'), noname('calling')))] },
  { name: 'group-host', steps: [...gathered, callEvent('active', hosting(alice('active'), boris('active'), noname(...absent('no-answer')))), muteOf(2)] },
  { name: 'group-host-dark', theme: 'dark', steps: [...gathered, callEvent('active', hosting(alice('active'), boris('active'), noname(...absent('no-answer')))), muteOf(2)] },
  { name: 'group-host-reasons', steps: [...gathered, callEvent('active', hosting(alice('active'), boris(...absent('outdated')), noname(...absent('lost')), person(4, 'Глеб', ...absent('busy'))))] },
  { name: 'group-host-alone', steps: [...gathered, callEvent('active', hosting(alice('active'))), callEvent('active', hosting(alice(...absent('lost'))))] },
  { name: 'group-host-ten', steps: [...gathered, callEvent('active', hosting(...ten))] },
  { name: 'group-host-ten-min-size', size: [720, 480], steps: [...gathered, callEvent('active', hosting(...ten))] },
  { name: 'group-add', steps: [...gathered, callEvent('active', hosting(alice('active'))), click('call-add'), `await t.wait('gather-person')`] },
  { name: 'group-add-no-room', steps: [...gathered, callEvent('active', hosting(...ten)), click('call-add'), `await t.wait('gather-person')`] },
  { name: 'group-nobody', steps: [...gathered, callEvent('calling', hosting(alice('calling'), boris('calling'))), callEvent('ended', { ...hosting(alice(...absent('declined')), boris(...absent('outdated'))), reason: 'nobody' })] },
  { name: 'group-remove-request', steps: [...gathered, callEvent('active', hosting(alice('active'))), click('call-member-remove')] },
  { name: 'group-incoming', steps: [openChat(1), callEvent('incoming', trio)] },
  { name: 'group-incoming-dark', theme: 'dark', steps: [openChat(1), callEvent('incoming', trio)] },
  { name: 'group-member', steps: [...answered(trio), voices([0, 3], [2])] },
  { name: 'group-member-dark', theme: 'dark', steps: [...answered(trio), voices([0, 3], [2])] },
  { name: 'group-member-muted', steps: [...answered(trio), click('call-mute'), voices([0], [1])] },
  { name: 'group-from-video', steps: [...videoCall, callEvent('active', video), callEvent('active', { ...video, ...trio })] },
  { name: 'group-add-from-video', steps: [...videoCall, callEvent('active', video), click('call-add'), `await t.wait('gather-person')`] },
  { name: 'group-add-from-call', steps: [...answered(incoming), click('call-add'), `await t.wait('gather-person')`] },
  { name: 'group-add-old-peer', steps: answered({ ...incoming, canGroup: false }) },
  { name: 'group-missed', steps: [openChat(1), callEvent('incoming', trio), callEvent('ended', { ...trio, reason: 'missed' }), goingEvent(false)] },
  { name: 'group-lost', steps: [...answered(trio), callEvent('ended', { ...trio, reason: 'lost' }), goingEvent(false)] },
  { name: 'group-removed', steps: [...answered(trio), callEvent('ended', { ...trio, reason: 'removed' })] },
  { name: 'group-offer', state: (s) => (s.going = [{ call: 'call1', chatId: 'c1', quiet: false }]), steps: [openChat(0)] },
  { name: 'group-offer-dark', state: (s) => (s.going = [{ call: 'call1', chatId: 'c1', quiet: false }]), theme: 'dark', steps: [openChat(0)] },
  { name: 'group-offer-closed', steps: [openChat(0), goingEvent(false), click('call-offer-close')] },
  { name: 'group-join-request', steps: [silentMic, openChat(0), goingEvent(true), click('going-join')] },
  { name: 'video-hang-up', steps: [...videoCall, callEvent('active', video), callEvent('ended', { ...video, reason: 'hangup' })] },
  // Экран блокировки
  { name: 'lock', state: locked },
  { name: 'lock-dark', state: locked, theme: 'dark' },
  { name: 'lock-min-size', size: [720, 480], state: locked },
  { name: 'lock-ring', state: locked, steps: [{ event: { event: 'ring', data: { ring: 'ringing' } } }] },
  { name: 'lock-missed', state: (s) => (locked(s), (s.setup.ring = 'missed')) },
  { name: 'lock-wrong', state: (s) => (locked(s), (s.fail['lock.unlock'] = 'Неверный код-пароль')), steps: [type('unlock-input', '1234'), click('unlock-submit')] },
  { name: 'lock-busy', state: (s) => (locked(s), (s.slow['lock.unlock'] = true)), steps: [type('unlock-input', '1234'), click('unlock-submit')] },
  { name: 'lock-opened', state: locked, steps: [type('unlock-input', '1234'), { key: 'Enter', char: true }, `await t.wait('app')`] },
  { name: 'lock-forgot', state: locked, steps: [click('forgot')] },
  { name: 'lock-forgot-sure', state: locked, steps: [click('forgot'), click('erase')] },
  { name: 'lock-forgot-dark', state: locked, theme: 'dark', steps: [click('forgot'), click('erase')] },
  { name: 'lock-forgot-min-size', size: [720, 480], state: locked, steps: [click('forgot')] },
  { name: 'lock-erased', state: locked, steps: [click('forgot'), click('erase'), click('erase-confirm'), `await t.wait('setup')`] },
  { name: 'lock-fatal', state: locked, steps: [{ event: { event: 'fatal', data: { text: 'Фоновый процесс завершился (код 1). Перезапустите приложение.' } } }] },
  // Код-пароль в меню
  { name: 'passcode-off', steps: [menu, click('passcode-button')] },
  { name: 'passcode-off-dark', theme: 'dark', steps: [menu, click('passcode-button')] },
  { name: 'passcode-off-min-size', size: [720, 480], steps: [menu, click('passcode-button')] },
  { name: 'passcode-mismatch', steps: [menu, click('passcode-button'), type('passcode-new', '12345'), type('passcode-repeat', '1234'), click('passcode-submit')] },
  { name: 'passcode-set', steps: [menu, click('passcode-button'), type('passcode-new', '12345'), type('passcode-repeat', '12345'), click('passcode-submit'), `await t.wait('passcode-on')`] },
  { name: 'passcode-on-dark', state: lockable, theme: 'dark', steps: [menu, click('passcode-button')] },
  { name: 'passcode-change', state: lockable, steps: [menu, click('passcode-button'), click('passcode-change')] },
  { name: 'passcode-remove', state: lockable, steps: [menu, click('passcode-button'), click('passcode-remove')] },
  { name: 'passcode-lock-button', state: lockable, steps: [openChat(0)] },
  { name: 'passcode-lock-button-min-size', size: [720, 480], state: lockable, steps: [openChat(0)] },
  { name: 'passcode-lock-refused', state: (s) => (lockable(s), (s.fail['lock.lock'] = 'Сначала завершите звонок')), steps: [openChat(0), click('lock-button')] },
  { name: 'update-ready', state: updated(), steps: [openChat(0)] },
  { name: 'update-ready-dark', state: updated(), theme: 'dark', steps: [openChat(0)] },
  { name: 'update-ready-min-size', size: [720, 480], state: updated({ notes: '' }) },
  { name: 'update-arrives', steps: [openChat(0), { event: { event: 'update', data: NEWS } }, `await t.wait('update-notice')`] },
  { name: 'update-restart', state: updated(), steps: [click('update-restart')] },
  { name: 'update-restart-refused', state: (s) => (updated()(s), (s.fail['update.restart'] = 'Сначала завершите звонок')), steps: [click('update-restart'), `await t.wait('update-error')`] },
  { name: 'update-later', state: updated(), steps: [click('update-later')] },
  { name: 'update-manual', state: updated({ state: 'manual' }) },
  { name: 'update-blocked', state: updated({ state: 'blocked' }) },
  { name: 'update-loading-menu', state: updated({ state: 'loading' }), steps: [menu] },
  { name: 'update-ready-menu', state: updated(), steps: [menu] },
  { name: 'sticker-panel', steps: [...stickers, drawn] },
  { name: 'sticker-panel-dark', theme: 'dark', steps: [...stickers, drawn] },
  { name: 'sticker-panel-min-size', size: [720, 480], steps: [...stickers, drawn] },
  { name: 'sticker-hover', steps: [...stickers, drawn, { hover: ['sticker-item', 5] }] },
  { name: 'sticker-feed', state: withStickers, steps: [openChat(0), drawn] },
  { name: 'sticker-feed-dark', state: withStickers, theme: 'dark', steps: [openChat(0), drawn] },
  { name: 'sticker-feed-top', state: withStickers, steps: [openChat(0), drawn, feedTop] },
  { name: 'sticker-sent', steps: [...stickers, type('composer-input', 'недописанное'), click('sticker-item', 8)] },
  // С 0.14.0: темы «Манул» и «Буся», список тем в меню, стикеры с Бусей
  { name: 'menu-themes', steps: [menu, click('theme-button')] },
  { name: 'menu-themes-busya', steps: [...busya, menu, click('theme-button')] },
  { name: 'chat-alice-manul', steps: [...manul, openChat(0)] },
  { name: 'chat-alice-busya', steps: [...busya, openChat(0)] },
  { name: 'chat-emoji-busya', steps: [...busya, openChat(0), click('emoji-button')] },
  { name: 'sticker-panel-busya', steps: [openChat(0), click('emoji-button'), click('sticker-tab', 1), drawn] },
  { name: 'sticker-feed-manul', state: withStickers, steps: [...manul, openChat(0), drawn] },
  { name: 'devices-busya', steps: [...busya, menu, click('devices-button')] },
  { name: 'sticker-send-error', state: (s) => (s.fail['msg.send'] = 'Сообщение не отправлено: устройство отозвано'), steps: [...stickers, click('sticker-item', 8)] },
  // Ключ чата: сведения о собеседнике и полоса над лентой. Полоса появляется не сразу (KeyNotice), её ждём
  { name: 'key-confirm', steps: [openChat(0), click('chat-info'), click('chat-key-change')] },
  { name: 'key-confirm-dark', theme: 'dark', steps: [openChat(0), click('chat-info'), click('chat-key-change')] },
  { name: 'key-confirm-min-size', size: [720, 480], steps: [openChat(0), click('chat-info'), click('chat-key-change')] },
  { name: 'key-confirm-not-joined', state: (s) => Object.assign(s.chats[0], { peerJoined: false, last: null, size: 0 }) && (s.feeds.c1 = []), steps: [openChat(0), click('chat-info'), click('chat-key-change')] },
  { name: 'key-changed', state: keys({}), steps: [openChat(0), click('chat-info')] },
  { name: 'key-request', steps: [openChat(0), click('chat-info'), click('chat-key-change'), click('chat-key-confirm')] },
  { name: 'key-refused', state: (s) => (s.fail['chats.rekey'] = 'Ключ чата уже сменился, а новая переписка ещё не получена. Повторите, когда собеседник появится в сети'), steps: [openChat(0), click('chat-info'), click('chat-key-change'), click('chat-key-confirm'), `await t.wait('chat-key-error')`] },
  { name: 'key-busy', state: (s) => (s.slow['chats.rekey'] = true), steps: [openChat(0), click('chat-info'), click('chat-key-change'), click('chat-key-confirm')] },
  { name: 'key-peer-behind', state: keys({ peerBehind: true }), steps: [openChat(0), `await t.wait('key-notice')`] },
  { name: 'key-peer-behind-dark', state: keys({ peerBehind: true }), theme: 'dark', steps: [openChat(0), `await t.wait('key-notice')`] },
  { name: 'key-peer-behind-min-size', size: [720, 480], state: keys({ peerBehind: true }), steps: [openChat(0), `await t.wait('key-notice')`] },
  { name: 'key-peer-behind-contact', state: keys({ peerBehind: true }), steps: [openChat(0), `await t.wait('key-notice')`, click('chat-info')] },
  { name: 'key-moving', state: keys({ moving: true, changedAt: null }), steps: [openChat(0), `await t.wait('key-notice')`] },
  { name: 'key-moving-contact', state: keys({ moving: true, changedAt: null }), steps: [openChat(0), `await t.wait('key-notice')`, click('chat-info')] },
  { name: 'key-device-behind', state: (s) => (s.devices.devices[1].chats = deviceChats('active', 'waiting')), steps: [menu, click('devices-button')] },
  // Группы: список, лента, приглашение, сведения и всё, что делает тот, кто группу ведёт
  { name: 'groupchat-list', state: group() },
  { name: 'groupchat-list-event', state: (s) => (group()(s), Object.assign(s.chats[0].last, { text: '', event: { kind: 'added', who: ZOYA, title: null } })) },
  { name: 'groupchat-search', state: group(), steps: [type('chat-search', 'дача')] },
  {
    name: 'groupchat-search-messages',
    state: (s) => (group()(s), found([hit('g1', 17, 'Жду всех на даче в субботу', 'дач', { author: ALICE }), hit('g1', 3, 'Я привезу на дачу самовар', 'дач', { mine: true, author: ME })])(s)),
    steps: findMessages('дач')
  },
  { name: 'groupchat-feed', state: group(), steps: [openChat(0), drawn] },
  { name: 'groupchat-feed-dark', state: group(), theme: 'dark', steps: [openChat(0), drawn] },
  { name: 'groupchat-feed-top', state: group(), steps: [openChat(0), drawn, feedTop] },
  { name: 'groupchat-feed-dark-top', state: group(), theme: 'dark', steps: [openChat(0), drawn, feedTop] },
  { name: 'groupchat-feed-min-size', size: [720, 480], state: group(), steps: [openChat(0), drawn] },
  { name: 'groupchat-feed-large', size: [1500, 900], state: group(), steps: [openChat(0), drawn] },
  { name: 'groupchat-create', steps: [...groupNew] },
  { name: 'groupchat-create-dark', theme: 'dark', steps: [...groupNew] },
  { name: 'groupchat-create-min-size', size: [720, 480], steps: [...groupNew] },
  { name: 'groupchat-create-filled', steps: [...groupNew, type('new-group-title', 'Дача'), click('group-candidate', 0), click('group-candidate', 1)] },
  { name: 'groupchat-create-request', steps: [...groupNew, type('new-group-title', 'Дача'), click('group-candidate', 0), click('new-group-submit')] },
  { name: 'groupchat-create-refused', state: (s) => (s.fail['groups.create'] = 'Название группы пустое'), steps: [...groupNew, type('new-group-title', 'Дача'), click('new-group-submit'), `await t.wait('dialog-error')`] },
  { name: 'groupchat-create-nobody', state: (s) => (s.candidates = []), steps: [menu, click('new-group-button'), `await t.wait('group-nobody')`] },
  { name: 'groupchat-invited', state: noFeed(asking), steps: [openChat(0)] },
  { name: 'groupchat-invited-list', state: noFeed(asking) },
  { name: 'groupchat-invited-dark', state: noFeed(asking), theme: 'dark', steps: [openChat(0)] },
  { name: 'groupchat-invited-min-size', size: [720, 480], state: noFeed(asking), steps: [openChat(0)] },
  { name: 'groupchat-invited-answer', state: noFeed(asking), steps: [openChat(0), click('group-invite-yes')] },
  { name: 'groupchat-invited-refused', state: (s) => (noFeed(asking)(s), (s.fail['groups.answer'] = 'Приглашение отозвано')), steps: [openChat(0), click('group-invite-no'), `await t.wait('group-invite-error')`] },
  { name: 'groupchat-waiting-key', state: noFeed(group({ agreed: true, people: [] }, { state: 'waiting', last: null, size: 0, unread: 0 })), steps: [openChat(0)] },
  { name: 'groupchat-joining', state: noFeed(group({}, { state: 'joining', last: null, size: 0, unread: 0 })), steps: [openChat(0)] },
  { name: 'groupchat-moving', state: group({}, { moving: true }), steps: [openChat(0), `await t.wait('key-notice')`] },
  { name: 'groupchat-outdated', state: group({ outdated: true }), steps: [openChat(0), drawn] },
  { name: 'groupchat-left', state: group({}, { state: 'left' }), steps: [openChat(0), drawn] },
  { name: 'groupchat-removed', state: group({}, { state: 'removed' }), steps: [openChat(0), drawn] },
  { name: 'groupchat-info', state: group(), steps: [...groupInfo] },
  { name: 'groupchat-info-dark', state: group(), theme: 'dark', steps: [...groupInfo] },
  { name: 'groupchat-info-min-size', size: [720, 480], state: group(), steps: [...groupInfo] },
  { name: 'groupchat-info-person', state: group({}, { changedAt: NOON - 30 * MIN }), steps: [...groupInfo, click('person-open', 1)] },
  { name: 'groupchat-info-removed', state: group({}, { state: 'removed' }), steps: [...groupInfo] },
  { name: 'groupchat-info-leave', state: group(), steps: [...groupInfo, click('group-leave')] },
  { name: 'groupchat-lead', state: led(), steps: [...groupInfo] },
  { name: 'groupchat-lead-invites', state: ledWithInvites, size: [1000, 900], steps: [...groupInfo] },
  { name: 'groupchat-lead-invites-dark', state: ledWithInvites, size: [1000, 900], theme: 'dark', steps: [...groupInfo] },
  { name: 'groupchat-lead-person', state: led(), steps: [...groupInfo, click('person-open', 1)] },
  { name: 'groupchat-lead-remove', state: led(), steps: [...groupInfo, click('person-open', 1), click('person-remove')] },
  { name: 'groupchat-lead-remove-refused', state: (s) => (led()(s), (s.fail['groups.remove'] = 'Этого человека в группе уже нет')), steps: [...groupInfo, click('person-open', 1), click('person-remove'), click('person-confirm'), `await t.wait('person-error')`] },
  { name: 'groupchat-lead-hand', state: led(), steps: [...groupInfo, click('person-open', 1), click('person-hand')] },
  { name: 'groupchat-lead-heir', state: group({ people: crowd(ME), heir: ALICE }), steps: [...groupInfo] },
  { name: 'groupchat-lead-rename', state: led(), steps: [...groupInfo, click('group-rename')] },
  { name: 'groupchat-lead-invite', state: led({ people: crowd(ME).slice(0, 2) }), steps: [...groupInvite] },
  { name: 'groupchat-lead-invite-picked', state: led({ people: crowd(ME).slice(0, 2) }), steps: [...groupInvite, click('group-candidate', 0), click('group-invite-submit')] },
  { name: 'groupchat-lead-alone', state: alone, steps: [...groupInfo, click('group-leave')] },
  { name: 'groupchat-names-long', state: (s) => { group({ title: LONG })(s); s.chats[0].group.people[1].contactName = LONG }, steps: [openChat(0), drawn, feedTop] },
  { name: 'groupchat-names-long-info', state: (s) => { led({ title: LONG })(s); s.chats[0].group.people[1].contactName = LONG }, steps: [...groupInfo] },
  { name: 'groupchat-devices', state: (s) => (s.devices.devices[4].chats = [...deviceChats('revoked'), { id: 'g1', group: true, peer: null, name: 'Дача в субботу', state: 'revoking' }, { id: 'g2', group: true, peer: null, name: 'Соседи', state: 'revoked' }]), steps: [menu, click('devices-button'), `t.q('device-groups').scrollIntoView({ block: 'center' })`] }
]

module.exports = { SCENES, base }
