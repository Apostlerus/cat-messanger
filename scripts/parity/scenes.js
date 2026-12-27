// Стенд сверки окна: выдуманные данные и сцены.
// Данные одинаковы для обоих окон: всё, чем снимки различаются, — отличие вида, а не данных.
//
// Сцена — это имя, по желанию правка данных (state), размер окна (size), тема (theme) и шаги (steps),
// которыми окно доводится до нужного состояния. Шаг — код для страницы (строка) или действие стенда:
// { hover: [метка, номер] } — мышь над элементом, { mouse: [x, y] } — нажатие мышью в точке окна,
// { key: 'Tab', times, shift, char } — клавиша (char: и «введён знак», нужно для Enter в форме), { event: … } — событие от ядра.
// Элементы ищутся по меткам data-testid. Новую сцену дописывают в конец списка SCENES.
//
// Данные описаны типами самого окна (строки @type), и check.js их сверяет: не хватает поля, которое окно уже ждёт,
// или названа метка, которой в окне нет, — проверка это скажет.

/**
 * @import { AvatarRef, CoreEvent, GroupEvent } from '../../renderer/src/shared/api'
 * @import { ChatInfo, GroupInfo, GroupInvite, GroupPerson, PeerProfile } from '../../renderer/src/entities/chat/model/types'
 * @import { CustomTab } from '../../renderer/src/entities/chat/model/tabs'
 * @import { CallInfo, CallMember, CallReason, CallSignal, GoingCall, Reach, ScreenSource } from '../../renderer/src/entities/call/model/types'
 * @import { DeviceInfo, DeviceList, DeviceState } from '../../renderer/src/entities/device/model/types'
 * @import { Ring } from '../../renderer/src/entities/identity/model/types'
 * @import { DueReminder, FeedEntry, FileInfo, FoundMessage, KeptFrom, PictureInfo, ReactionInfo, RemindCard, ReplyInfo, TransferState, VoiceInfo } from '../../renderer/src/entities/message/model/types'
 * @import { UpdateInfo } from '../../renderer/src/features/apply-update/model/types'
 * @import { State } from './core'
 */

/**
 * Правка данных сцены
 * @typedef {(state: State) => any} Change
 *
 * Событие ядра вместе с тем, что оно несёт
 * @typedef {{ event: 'call', data: CallInfo }
 *   | { event: 'signal', data: { call: string, member: number, data: CallSignal } }
 *   | { event: 'going', data: GoingCall[] }
 *   | { event: 'fatal', data: { text: string } }
 *   | { event: 'ring', data: { ring: Ring } }
 *   | { event: 'update', data: UpdateInfo }
 *   | { event: 'transfer', data: { id: string, pos: number, done: number, total: number } }
 *   | { event: 'reminders', data: { due: DueReminder[], next: number | null } }
 *   | { event: 'remind', data: { id: string, pos: number } }} Told
 *
 * @typedef {string | { event: CoreEvent } | { hover: [string, number?] } | { mouse: [number, number] }
 *   | { key: string, times?: number, shift?: boolean, char?: boolean }} Step
 *
 * @typedef {object} Scene
 * @property {string} name
 * @property {Change} [state]
 * @property {[number, number]} [size]
 * @property {'dark'} [theme]
 * @property {string} [day]  когда сцена происходит, если не в обычный день: '2026-12-25T14:00'
 * @property {boolean} [starting]  снимать, не дожидаясь, пока окно откроется
 * @property {boolean} [focused]  окно считает, что ввод у него: видна рамка у выбранного с клавиатуры
 * @property {Step[]} [steps]
 * @property {string} [twin]  сцена, от которой эта и должна быть неотличима: Escape закрыл меню, кнопка выключена
 */

const { pictureData, OWN_STICKER } = require('./core')

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
const MIN = 60 * 1000

// Когда бы сцены ни снимали, в них один и тот же день, и часы страницы показывают его же (shoot.js). День обычный:
// у новогоднего оформления свои сцены, и у них свой день (day)
const TODAY = '2026-03-12'
const NOW = TODAY + 'T14:00'
// Полдень этого дня: от него отсчитаны все времена
const NOON = new Date(TODAY + 'T12:00').getTime()

const ME = 'ymeh4k3m9x7c1o5b8n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g9h1j'
const ALICE = 'yr8f4k3m9x7c1o5b8n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g3j5k'
const ALICE2 = 'bq6nd1e8p5t3zwx7c4hkm9gsu3a5i7o1rfy4j8w6e3t5z7nbk1mc'
const BORIS = 'kx7p3w9d5s1g6h8j4zctbnmqwertyuiopasdfghjk1345679xcbn'
const NONAME = 'g3t5z7nbk1mcbq6nd1e8p5t3zwx7c4hkm9gsu3a5i7o1rfy4j8w6'
const VERA = 'n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g9h1jymeh4k3m9x7c1o5b8'
const GLEB = 'tbnmqwertyuiopasdfghjk1345679xcbnkx7p3w9d5s1g6h8j4zc'
const DEVICES = ['d1aa', 'd2bb', 'd3cc', 'd4dd', 'd5ee', 'd6ff'].map((head) => head + '9x7c1o5b8n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g9h1j3k5m7p9r')

// Кто просит о чате по приглашению в Kot
/** @type {import('../../renderer/src/entities/guest/model/types').Guest[]} */
const GUESTS = [
  { address: BORIS, name: 'Борис', at: 1 },
  { address: BORIS.replace('k', 'm'), name: '', at: 2 },
  { address: BORIS.replace('k', 'n'), name: 'Константин Константинопольский-Задунайский', at: 3 },
  { address: BORIS.replace('k', 'o'), name: 'Пятый', at: 4 }
]
const INVITE = 'inv1' + 'yr8f4k3m9x7c1o5b8n6q8wye4r7t9y1u3i5o7p9a1s3d5f7g3j5k'.repeat(3)
const PAIR_REQUEST = 'req1' + 'kx7p3w9d5s1g6h8j4zctbnmqwertyuiopasdfghjk1345679xcbn'.repeat(4)
const PAIR_RESPONSE = 'res1' + 'bq6nd1e8p5t3zwx7c4hkm9gsu3a5i7o1rfy4j8w6e3t5z7nbk1mc'.repeat(6)

/** @type {(text: string, ts: number, mine: boolean, more?: Partial<NonNullable<ChatInfo['last']>>) => NonNullable<ChatInfo['last']>} */
const last = (text, ts, mine, more = {}) => ({ text, image: false, file: null, voice: false, ts, at: ts, history: false, mine, author: null, event: null, ...more })

// Аватарка: отпечаток у подставной — её размер, по нему картинку рисует core.js. crop — какой квадрат показывать
/** @type {(width: number, height?: number, crop?: AvatarRef['crop']) => AvatarRef} */
const avatar = (width, height = width, crop = null) => ({ hash: width + 'x' + height, mime: 'image/png', size: 24000, width, height, crop })
// Что собеседник сказал о себе и на связи ли он. Обычный — не в сети, и когда был, неизвестно
/** @type {(more?: Partial<PeerProfile>) => PeerProfile} */
const about = (more = {}) => ({ avatar: null, online: false, state: null, about: '', seen: null, seenBucket: null, ...more })

// formerly и дальше — про смену ключа чата: ключ первый, у обоих один. group: null — чат на двоих.
// key — имя чата для своих вкладок
/** @type {(chat: Pick<ChatInfo, 'id' | 'peer' | 'peerName' | 'contactName' | 'peerJoined' | 'state' | 'createdAt' | 'size' | 'unread' | 'last'> & Partial<ChatInfo>) => ChatInfo} */
const usual = (chat) => ({
  group: null,
  peerProfile: chat.peer === null ? null : about(),
  formerly: [],
  changedAt: null,
  moving: false,
  peerBehind: false,
  pinned: null,
  key: chat.peer === null ? null : 'p' + chat.id,
  called: 0,
  calls: [],
  notify: 'all',
  // Чат со звуком: зовут все непрочитанные; приглашение в группу — одно
  waits: chat.state === 'invited' ? 1 : chat.unread,
  news: chat.last,
  ...chat
})

const chats = () => [
  usual({
    id: 'c1', peer: ALICE, peerName: 'Алиса', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 30 * DAY, size: 18, unread: 0, last: last('до встречи', NOON - 5 * MIN, true),
    peerProfile: about({ avatar: avatar(320), online: true, state: 'online', about: 'Рисую котов. Пишите, если нужен кот' })
  }),
  usual({
    id: 'c2', peer: BORIS, peerName: 'Борис', contactName: 'Боря (работа)', peerJoined: true, state: 'ready', createdAt: NOON - 29 * DAY, size: 130, unread: 3,
    last: last('Длинное последнее сообщение, которое не помещается в строку списка чатов целиком', NOON - DAY, false),
    peerProfile: about({ seen: NOON - 2 * HOUR })
  }),
  usual({
    id: 'c3', peer: ALICE2, peerName: 'Алиса', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 28 * DAY, size: 2, unread: 12, last: last('Подпись к картинке', NOON - 3 * DAY, false, { image: true }),
    peerProfile: about({ seenBucket: 'week' })
  }),
  usual({ id: 'c4', peer: NONAME, peerName: '', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 27 * DAY, size: 1, unread: 1000, last: last('', NOON - 40 * DAY, true, { image: true }) }),
  usual({ id: 'c5', peer: VERA, peerName: '', contactName: 'Вера', peerJoined: false, state: 'waiting', createdAt: NOON - 26 * DAY, size: 0, unread: 0, last: null }),
  usual({ id: 'c6', peer: null, peerName: '', contactName: '', peerJoined: false, state: 'joining', createdAt: NOON - 25 * DAY, size: 0, unread: 0, last: null }),
  usual({ id: 'c7', peer: GLEB, peerName: 'Глеб', contactName: '', peerJoined: true, state: 'revoked', createdAt: NOON - 500 * DAY, size: 1, unread: 0, last: last('старое сообщение', NOON - 400 * DAY, false) })
]

/** @type {(width: number, height: number, state?: PictureInfo['state'], size?: number) => PictureInfo} */
const picture = (width, height, state = 'ready', size = 24000) => ({ mime: 'image/png', width, height, size, state })

// Лента: записи идут по порядку, место в ленте — номер по счёту
/** @type {(items: (Partial<FeedEntry> & { ts: number })[]) => FeedEntry[]} */
function feed(items) {
  return items.map((item, index) => ({
    pos: index + 1,
    id: 'log' + index,
    mine: false,
    text: '',
    image: null,
    file: null,
    voice: null,
    history: false,
    late: false,
    fixed: true,
    read: null,
    author: null,
    event: null,
    reply: null,
    preview: null,
    mentions: [],
    call: null,
    edited: null,
    removed: null,
    reactions: [],
    card: null,
    from: null,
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
    { mine: true, text: 'Мой ответ', ts: NOON - DAY - HOUR, read: { count: 1, at: NOON - DAY - 50 * MIN } },
    { mine: true, text: 'Ещё мой, порядок пока не закреплён', ts: NOON - DAY - HOUR + MIN, fixed: false },
    { text: '🔥👍', ts: NOON - 3 * HOUR },
    { mine: true, text: '😀', ts: NOON - 3 * HOUR + MIN, read: { count: 1, at: null } },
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

/** @type {(state: DeviceState, other?: DeviceState) => DeviceInfo['chats']} */
const deviceChats = (state, other = state) => [
  { id: 'c1', group: false, peer: ALICE, name: 'Алиса', state },
  { id: 'c2', group: false, peer: BORIS, name: 'Боря (работа)', state: other },
  { id: 'c4', group: false, peer: NONAME, name: '', state },
  { id: 'c6', group: false, peer: null, name: '', state: other }
]

/** @type {() => DeviceList} */
const devices = () => ({
  silentAfter: 14 * DAY,
  quiet: false,
  accountReady: true,
  moving: false,
  devices: [
    { device: DEVICES[0], via: [], name: 'Ноутбук', current: true, seen: NOON - HOUR, silent: false, account: 'active', chats: deviceChats('active'), revoke: null },
    { device: DEVICES[1], via: [DEVICES[0]], name: 'Телефон', current: false, seen: NOON - DAY, silent: false, account: 'active', chats: deviceChats('active', 'joining'), revoke: null },
    { device: DEVICES[2], via: [DEVICES[0]], name: 'Без имени', current: false, seen: NOON - 20 * DAY, silent: true, account: 'active', chats: deviceChats('active'), revoke: null },
    { device: DEVICES[3], via: [DEVICES[0]], name: 'Новый планшет', current: false, seen: null, silent: false, account: 'joining', chats: deviceChats('absent', 'joining'), revoke: null },
    { device: DEVICES[4], via: [DEVICES[0]], name: 'Старый телефон', current: false, seen: NOON - 60 * DAY, silent: true, account: 'revoked', chats: deviceChats('revoking', 'revoked'), revoke: 'pending' },
    { device: DEVICES[5], via: [DEVICES[0]], name: 'Потерянный', current: false, seen: NOON - 400 * DAY, silent: false, account: 'revoked', chats: deviceChats('revoked'), revoke: 'done' }
  ]
})

// Кого можно позвать в групповой звонок: остальные чаты ещё не готовы
/** @type {Reach[]} */
const REACH = [
  { chatId: 'c1', state: 'online' },
  { chatId: 'c2', state: 'outdated' },
  { chatId: 'c4', state: 'offline' }
]

// Что можно показать собеседнику. Экраны и окна выдуманы: настоящих стенд не снимает
/** @type {(id: string, kind: ScreenSource['kind'], name: string) => ScreenSource} */
const source = (id, kind, name) => ({ id, kind, name, thumbnail: 'data:image/png;base64,' + pictureData(320, 180), icon: kind === 'screen' ? '' : 'data:image/png;base64,' + pictureData(32, 32) })

// Чат «Сохранённые»: для ядра это группа, в которой только сам человек
/** @type {(more?: Partial<ChatInfo>) => ChatInfo} */
const savedChat = (more = {}) =>
  usual({
    id: 's1', key: 'gsaved', peer: null, peerName: '', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 20 * DAY, size: 0, unread: 0, last: null,
    group: groupOf({ key: 'saved', title: 'Сохранённые', people: [member(ME, 'Владимир', { me: true, admin: true })], leading: true, saved: true }),
    ...more
  })

// Состояние подставного ядра для одной сцены (State в core.js)
/** @returns {State} */
function base() {
  return {
    info: { name: 'a', version: '0.1.0' },
    // Язык окна: его задаёт запуск (language=en), а не сцена
    language: 'ru',
    shift: 0,
    setup: { stage: 'ready' },
    hang: false,
    profile: {
      address: ME, identity: 'identity' + ME, device: DEVICES[0], name: 'Владимир', deviceName: 'Ноутбук', accountReady: true, revoked: null,
      about: '', state: 'online', avatar: null, showSeen: true, showReads: true
    },
    peers: 2,
    chats: chats(),
    // Только готовые вкладки: «Все» первой, её в порядке нет
    tabs: { tabs: [], order: ['personal', 'groups'], hidden: [] },
    feeds: { c1: feedAlice(), c2: feedBoris(), c3: feed([{ text: 'привет', ts: NOON - 3 * DAY - MIN }, { text: 'Подпись к картинке', ts: NOON - 3 * DAY, image: picture(320, 200) }]), c4: feed([{ mine: true, ts: NOON - 40 * DAY, image: picture(640, 200) }]) },
    // «Сохранённых» ещё нет: в списке вместо них строка, и чат появится, когда на неё нажмут
    saved: savedChat(),
    due: [],
    gifs: [],
    stickers: [],
    known: null,
    readers: [],
    found: { total: 0, results: [] },
    devices: devices(),
    invite: INVITE,
    existing: false,
    guests: { invite: null, guests: [], asks: [] },
    asked: false,
    pairRequest: PAIR_REQUEST,
    attestResponse: PAIR_RESPONSE,
    call: null,
    going: [],
    reach: REACH,
    roomReach: [{ address: ALICE, state: 'online' }, { address: BORIS, state: 'online' }, { address: ZOYA, state: 'offline' }, { address: NONAME, state: 'outdated' }],
    candidates: REACH,
    sources: [source('screen:1', 'screen', 'Весь экран'), source('window:1', 'window', 'Письмо — Блокнот'), source('window:2', 'window', 'Окно с очень длинным названием, которое не помещается под картинкой целиком')],
    // Код-пароль: задан ли и через сколько блокироваться самому
    lock: { enabled: false, autoLock: HOUR, choices: [0, MIN, 5 * MIN, HOUR, 5 * HOUR], required: false },
    secrets: { enabled: false, until: null },
    secret: { password: 'kot-Murr-2026', note: 'Девичья фамилия кошки: Мурр' },
    // Что известно о новой версии приложения
    update: { state: 'none', version: null, notes: '', shell: false, done: 0, total: 0 },
    savedTo: { path: 'C:\\Документы\\файл' },
    page: null,
    banners: true,
    offered: { ticket: 'ticket1', name: 'Смета на ремонт.pdf', size: 1300000 },
    fail: {},
    slow: {}
  }
}

// Шаги сцены — код, который выполняется на странице. t.click, t.type, t.q и t.wait ставит стенд (shoot.js)
const click = (id, n = 0) => `t.click(${JSON.stringify(id)}, ${n})`
const type = (id, text, n = 0) => `t.type(${JSON.stringify(id)}, ${JSON.stringify(text)}, ${n})`
// Выбрать строку в выпадающем списке
const pick = (id, value) => `t.q(${JSON.stringify(id)}).value = ${JSON.stringify(value)}; t.q(${JSON.stringify(id)}).dispatchEvent(new Event('change', { bubbles: true }))`
const openChat = (n) => click('chat-item', n)
/** @type {(times: number) => Step} */
const tab = (times) => ({ key: 'Tab', times })
const lookAt = `document.hasFocus = () => true; window.dispatchEvent(new Event('focus'))`
// События прокрутки от самого окна стенд до страницы не допускает (см. shoot.js), и страница считает, что лента
// стоит, где стояла: внизу. Внизу она её и держит, поэтому о прокрутке надо сказать сразу: шаг scrolled
const scrolled = `t.q('feed').dispatchEvent(new Event('scroll'))`
const earlier = `Array.from(document.querySelectorAll('button')).find((el) => /Показать более ранние|Show earlier/.test(el.textContent)).click()`
// Нажатие мышью в левый нижний угол окна: там нет ни меню, ни диалога, ни панели смайликов
/** @type {Step} */
const outside = { mouse: [6, -6] }
// То же в правый нижний угол: меню выезжает слева и левый угол закрывает
/** @type {Step} */
const outsideRight = { mouse: [-6, -6] }
// Кнопка копирования пишет «Скопировано» полторы секунды, а снимок делается позже. Таймер возврата надписи не заводим
const holdTimer = (ms) => `const real = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => (ms === ${ms} ? 0 : real(fn, ms, ...rest))`
const holdCopied = holdTimer(1500)
// Часы страницы стоят на полудне: то, что окно считает от «сейчас», на снимках всегда одно и то же
const noon = `Date.now = () => ${NOON}`
const menu = click('menu-button')
// Настройки на нужном разделе. Сами они открываются на профиле, а если есть давно молчащее устройство, на устройствах
/** @type {(section: string) => Step[]} */
const settings = (section) => [menu, click('settings-button'), `document.querySelector('[data-testid="settings-tab"][data-section="${section}"]').click()`]
// Тёмная тема — тёмная тема системы (theme: 'dark' у сцены): так она одинаково включается в образце и в новой сборке,
// как бы ни был устроен выбор темы в меню. Темы «Манул» и «Буся» выбираются в меню: их нет в сборках до 0.14.0
const pickTheme = (n) => [menu, click('theme-button'), click('theme-option', n), `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`]
const manul = pickTheme(3)
const busya = pickTheme(4)
const feedTop = `t.q('feed').scrollTop = 0; ${scrolled}`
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
/** @type {Change} */
const locked = (s) => (s.setup = { stage: 'locked', ring: null })
const firstRun = (s) => (s.setup = { stage: 'choose' })
// Праздничный день: с 23 декабря по 9 января окно в новогоднем оформлении
const HOLIDAY = '2026-12-25T14:00'
/** @type {Change} */
const lockable = (s) => (s.lock.enabled = s.secrets.enabled = true)
// Событие от ядра
/** @type {(told: Told) => Step} */
const tell = (told) => ({ event: told })
// Звонок: весть ядра о его ходе
/** @type {(stage: CallInfo['stage'], more?: Partial<CallInfo>) => CallInfo} */
const call = (stage, more = {}) => ({ id: 'call1', chatId: 'c1', outgoing: true, stage, video: false, reason: null, at: NOON, canGroup: true, group: null, ...more })
/** @type {(stage: CallInfo['stage'], more?: Partial<CallInfo>) => Step} */
const callEvent = (stage, more) => tell({ event: 'call', data: call(stage, more) })
const incoming = { outgoing: false }
const video = { video: true }
const incomingVideo = { outgoing: false, video: true }
// Групповой звонок. Человек: номер, имя, стадия и чего у него отличается от обычного
/** @type {(n: number, name: string, stage?: CallMember['stage'], more?: Partial<CallMember>) => CallMember} */
const person = (n, name, stage = 'active', more = {}) => ({ n, me: false, chatId: null, address: null, name, stage, reason: null, session: 1, ...more })
/** @typedef {(stage?: CallMember['stage'], more?: Partial<CallMember>) => CallMember} Guest */
const me = (n) => person(n, 'Владимир', 'active', { me: true, address: ME })
/** @type {Guest} */
const alice = (stage, more) => person(1, 'Алиса', stage, { chatId: 'c1', address: ALICE, ...more })
/** @type {Guest} */
const boris = (stage, more) => person(2, 'Борис', stage, { chatId: 'c2', address: BORIS, ...more })
/** @type {Guest} */
const noname = (stage, more) => person(3, '', stage, { chatId: 'c4', address: NONAME, ...more })
/** @type {(reason: CallReason) => ['ended', Partial<CallMember>]} */
const absent = (reason) => ['ended', { reason }]
// Собрали мы: своего чата у звонка нет
/** @type {(...members: CallMember[]) => Partial<CallInfo>} */
const hosting = (...members) => ({ chatId: null, canGroup: false, group: { host: true, room: false, term: 0, members: [me(0), ...members] } })
// Собрала Алиса, а мы участвуем
/** @type {(...members: CallMember[]) => Partial<CallInfo>} */
const invited = (...members) => ({ outgoing: false, canGroup: false, group: { host: false, room: false, term: 0, members: [person(0, 'Алиса', 'active', { chatId: 'c1', address: ALICE }), ...members] } })
const trio = invited({ ...me(1) }, person(2, 'Борис', 'active', { chatId: 'c2' }), person(3, 'Глеб Незнакомов'), person(4, ''), person(5, 'Дарья', 'calling'))
const ten = Array.from({ length: 9 }, (unused, index) => person(index + 1, 'Участник с длинным именем № ' + (index + 1), 'active', { chatId: 'guest' + index }))
// Кто говорит и у кого выключен микрофон: так об этом пишет участникам окно организатора
/** @type {(speaking: number[], muted: number[], more?: { video?: boolean }) => Step} */
const voices = (speaking, muted, more = {}) => tell({ event: 'signal', data: { call: 'call1', member: 0, data: { type: 'voices', speaking, muted, ...more } } })
/** @type {(member: number) => Step} */
const muteOf = (member) => tell({ event: 'signal', data: { call: 'call1', member, data: { type: 'mic', on: false } } })
/** @type {(quiet: boolean) => Step} */
const goingEvent = (quiet) => tell({ event: 'going', data: [{ call: 'call1', chatId: 'c1', quiet }] })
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
  ${pick('call-mic', id)}
`
const noMic = (name) => `
  ${micList(name === 'NotFoundError' ? [] : MICS)}
  navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('нет', '${name}') }
`
const LONG = 'Очень длинное имя, которое не помещается ни в строку списка, ни в шапку чата, ни в карточку собеседника целиком'
/** @type {Change} */
const longNames = (s) => {
  s.profile.name = LONG
  s.profile.deviceName = LONG
  s.chats[0].contactName = LONG
  s.chats[1].peerName = LONG
  s.chats[1].contactName = ''
  s.devices.devices[0].name = LONG
  s.devices.devices[1].name = LONG
}
/** @type {Change} */
const pairing = (s) => (s.setup = { stage: 'pairing', request: PAIR_REQUEST })
// Через «Телефон» подключены другие: об одном это известно, о втором неизвестно, через кого оно подключено
/** @type {Change} */
const connected = (s) => {
  s.devices.devices[2].via = [DEVICES[0], DEVICES[1]]
  s.devices.devices[3].via = null
}

// Новая версия приложения: скачана, с текстом «что нового»
/** @type {UpdateInfo} */
const NEWS = { state: 'ready', version: '0.2.0', notes: 'Стикеры с манулом и выбор колонок в звонке.', shell: false, done: 0, total: 0 }
/** @type {(change?: Partial<UpdateInfo>) => Change} */
const updated = (change) => (s) => (s.update = { ...NEWS, ...change })

// Стикеры в ленте: свой, чужой, подряд, опоздавший (у него пузырь остаётся), незнакомый (показан словами)
const sticker = (title) => '\u{1F431} Стикер: ' + title
/** @type {Change} */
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
const stickers = [openChat(0), click('emoji-button'), click('panel-section', 1), click('sticker-tab')]
// Свои гифки (с 0.26.0): третий раздел панели
const gifs = [openChat(0), click('emoji-button'), click('panel-section', 2)]
const withGifs = (s) => {
  s.gifs = [[320, 240], [480, 270], [240, 240], [300, 400], [500, 280], [200, 150], [360, 360], [400, 300]].map(([width, height], n) => ({ chat: s.saved.id, pos: 40 + n, id: 'gif' + n, width, height }))
}
// Гифок и стикеров много: ряды прокручиваются, а не наезжают друг на друга
const withMany = (s) => {
  s.gifs = Array.from({ length: 40 }, (_, n) => ({ chat: s.saved.id, pos: 200 + n, id: 'much' + n, width: 320, height: 240 }))
  s.stickers = Array.from({ length: 60 }, (_, n) => ({ chat: s.saved.id, pos: 300 + n, id: 'own' + n, width: 256, height: 256 }))
}
// В переписке с Алисой гифка: её можно положить в свои
const withGifMessage = (s) => {
  s.feeds.c1 = feed([
    { text: 'Смотри, что нашла', ts: NOON - 30 * MIN },
    { image: { ...picture(320, 240), mime: 'image/gif' }, ts: NOON - 29 * MIN },
    { mine: true, text: 'Ахаха', ts: NOON - 10 * MIN }
  ])
  s.chats[0].last = last('Ахаха', NOON - 10 * MIN, true)
}
const stickerSet = [openChat(0), click('message-sticker', 1), `await t.wait('sticker-set')`]
// Свои стикеры (с 0.30.0): последняя вкладка раздела «Стикеры»
const ownStickers = [openChat(0), click('emoji-button'), click('panel-section', 1), click('sticker-tab', 2)]
const withOwnStickers = (s) => {
  s.stickers = [[256, 256], [200, 256], [256, 180], [512, 512], [300, 320], [256, 256], [120, 256], [256, 256], [320, 200], [256, 256]].map(([width, height], n) => ({ chat: s.saved.id, pos: 60 + n, id: 'own' + n, width, height }))
}
// В переписке с Алисой свои стикеры: её широкий и узкий, наш, ещё не пришедший, непрочитанный и дошедший позже
const withOwnFeed = (s) => {
  s.feeds.c1 = feed([
    { text: 'Нарисовала тебя', ts: NOON - 60 * MIN },
    { text: OWN_STICKER, image: picture(256, 256), ts: NOON - 59 * MIN },
    { text: OWN_STICKER, image: picture(60, 256), ts: NOON - 50 * MIN },
    { mine: true, text: OWN_STICKER, image: picture(512, 300), ts: NOON - 40 * MIN, reply: { id: 'log1', mine: false, author: ALICE, text: OWN_STICKER, image: true } },
    { text: OWN_STICKER, image: { ...picture(256, 256), state: 'wanted' }, ts: NOON - 30 * MIN },
    { text: OWN_STICKER, image: { ...picture(256, 200), state: 'bad' }, ts: NOON - 20 * MIN },
    { text: OWN_STICKER, image: picture(256, 256), ts: NOON - DAY, at: NOON - 10 * MIN, late: true }
  ])
  s.chats[0].last = { ...last(OWN_STICKER, NOON - 10 * MIN, false), image: true }
}

// Ссылки: в тексте, с превью (широкая картинка, маленькая, без картинки), вместе с цитатой, под чужой ссылкой
/** @type {Change} */
const withLinks = (s) => {
  s.feeds.c1 = feed([
    { text: 'Смотри habr.com/ru и ещё https://ya.ru/search?text=манул, а почта kot@mail.ru ссылкой не станет :)', ts: NOON - 60 * MIN },
    { text: 'https://www.instagram.com/p/DhKf7NKI1de/', ts: NOON - 50 * MIN, preview: { url: 'https://www.instagram.com/p/DhKf7NKI1de/', title: 'Манул Тимофей из Московского зоопарка завершил зажировку', text: 'Сейчас хищник весит 6,7 килограмма. Палласов кот питается два-три раза в день и всё чаще спит в домике', image: { width: 560, height: 294 } } },
    { mine: true, text: 'Код вот тут: github.com/holepunchto/hyperswarm', ts: NOON - 40 * MIN, preview: { url: 'github.com/holepunchto/hyperswarm', title: 'Hyperswarm', text: 'Поиск собеседников без сервера', image: { width: 120, height: 120 } } },
    { mine: true, text: 'И пример.рф', ts: NOON - 30 * MIN, reply: { id: 'log0', mine: false, author: ALICE, text: 'Смотри habr.com/ru', image: false }, preview: { url: 'пример.рф', title: 'Пример', text: '', image: null } },
    { text: 'Чужое превью не показываем: https://ya.ru/', ts: NOON - 10 * MIN, preview: { url: 'https://habr.com/', title: 'Хабр', text: '', image: null } }
  ])
}
/** @type {Change} */
const withPage = (s) => (s.page = { title: 'Манул Тимофей из Московского зоопарка завершил зажировку', text: 'Сейчас хищник весит 6,7 килограмма', picture: { mime: 'image/png', data: pictureData(640, 336) } })
const composed = [openChat(0), type('composer-input', 'Смотри: https://www.instagram.com/p/DhKf7NKI1de/')]

// Ответы, правка, удаление и реакции в чате с Алисой
/** @type {(cat: string, people: string[]) => ReactionInfo} */
const reacted = (cat, people) => ({ cat, count: people.length, mine: people.includes(ME), people })
/** @type {(id: string, author: string, text: string, image?: boolean) => ReplyInfo} */
const quoted = (id, author, text, image = false) => ({ id, mine: author === ME, author, text, image })
/** @type {Change} */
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
// Меню у n-го сообщения ленты, как от правой кнопки мыши. Сообщение, ушедшее за край, сначала прокручивается на
// место: нажать на то, чего не видно, нельзя
const messageMenu = (n) => `{
  const el = t.q('message', ${n})
  const feed = t.q('feed').getBoundingClientRect()
  if (el.getBoundingClientRect().top < feed.top) {
    el.scrollIntoView({ block: 'center' })
    ${scrolled}
  }
  const box = el.getBoundingClientRect()
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 40, clientY: box.top + 10 }))
  await t.wait('message-menu')
}`
// Рисунки страница грузит сама; снимок делаем, когда открылись все
const drawn = `await Promise.all([...document.querySelectorAll('img')].map((img) => img.decode().catch(() => {})))`
const notes = [openChat(0), drawn]

// Ключ чата с Алисой сменили сегодня в 11:30
/** @type {(change: Partial<ChatInfo>) => Change} */
const keys = (change) => (s) => Object.assign(s.chats[0], { changedAt: NOON - 30 * MIN, ...change })

// Группа. Встаёт в список первой; люди в ней — и знакомые, и те, с кем чата нет
const ZOYA = 'z7k2m4x9c1v5b8n3q6w8e2r4t7y9u1i3o5p7a9s1d3f5g7h9j1k3'
/** @type {(address: string, name: string, more?: Partial<GroupPerson>) => GroupPerson} */
const member = (address, name, more = {}) => ({ address, name, contactName: '', me: false, member: true, admin: false, helper: false, ready: true, joined: true, tag: more.member === false ? null : '@' + (name || address.slice(0, 6) + '…' + address.slice(-4)), ...more })
/** @type {(address: string, name: string, state: GroupInvite['state'], reach: GroupInvite['reach'], more?: Partial<GroupInvite>) => GroupInvite} */
const invitee = (address, name, state, reach, more = {}) => ({ address, name, contactName: '', state, reach, ...more })
// Группа, в которой ничего особенного: ведёт её кто-то другой
/** @type {(more: Pick<GroupInfo, 'key' | 'title' | 'people'> & Partial<GroupInfo>) => GroupInfo} */
const groupOf = (more) => ({
  by: null, askedAt: null, agreed: false, invites: [], leading: false, helping: false, vacant: false, heir: null, leaving: false, successor: null, outdated: false, saved: false, ...more
})
/** @type {(address: string, text: string, ts: number, more?: Partial<FeedEntry>) => Partial<FeedEntry> & { ts: number }} */
const said = (address, text, ts, more = {}) => ({ author: address, mine: address === ME, text, ts, ...more })
/** @type {(address: string, kind: GroupEvent['kind'], ts: number, more?: Partial<GroupEvent>) => Partial<FeedEntry> & { ts: number }} */
const happened = (address, kind, ts, more = {}) => ({ author: address, mine: address === ME, ts, event: { kind, who: null, title: null, ...more } })
/** @type {(admin: string) => GroupPerson[]} */
const crowd = (admin) => [
  member(ME, 'Владимир', { me: true, admin: admin === ME }),
  member(ALICE, 'Алиса', { admin: admin === ALICE }),
  member(BORIS, 'Борис', { contactName: 'Боря (работа)' }),
  member(ZOYA, 'Зоя'),
  member(NONAME, '', { joined: false }),
  member(GLEB, 'Глеб', { member: false })
]
/** @type {(admin: string) => GroupPerson[]} */
const longCrowd = (admin) => crowd(admin).map((person, at) => (at === 1 ? { ...person, contactName: LONG } : person))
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
/** @type {(more?: Partial<GroupInfo>, change?: Partial<ChatInfo>) => Change} */
const group = (more = {}, change = {}) => (s) => {
  const info = groupOf({ key: 'group1', title: 'Дача в субботу', people: crowd(ALICE), ...more })
  const entry = last('Жду всех', NOON - 5 * MIN, false, { author: ALICE })
  s.chats.unshift(usual({ id: 'g1', key: 'ggroup1', peer: null, peerName: '', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - 2 * DAY, size: 17, unread: 2, last: entry, group: info, ...change }))
  s.feeds.g1 = feedGroup()
}
// Упоминания: зовут самого человека, всех, тех, кто на связи, и другого; своё сообщение с упоминанием
/** @type {(text: string, tag: string, who: string) => FeedEntry['mentions'][number]} */
const called = (text, tag, who) => ({ start: text.indexOf(tag), end: text.indexOf(tag) + tag.length, who, me: who === ME })
/** @type {(address: string, text: string, ts: number, tags: [string, string][], more?: Partial<FeedEntry>) => Partial<FeedEntry> & { ts: number }} */
const calling = (address, text, ts, tags, more = {}) => said(address, text, ts, { mentions: tags.map(([tag, who]) => called(text, tag, who)), ...more })
/** @type {Change} */
const withMentions = (s) => {
  group()(s)
  s.feeds.g1 = feed([
    calling(ALICE, '@Владимир возьмёшь палатку? Вот такая: https://example.com/@Владимир', NOON - 60 * MIN, [['@Владимир', ME]], { call: 'me' }),
    calling(ME, '@Борис, она у тебя?', NOON - 55 * MIN, [['@Борис', BORIS]]),
    calling(BORIS, '@all выезжаем в девять от метро, кто опоздает — догоняет на электричке', NOON - 50 * MIN, [['@all', 'all']], { call: 'all' }),
    calling(ZOYA, '@here кто сейчас в магазине?', NOON - 40 * MIN, [['@here', 'here']]),
    calling(ALICE, '@Зоя и @Борис уже там 🔥', NOON - 30 * MIN, [['@Зоя', ZOYA], ['@Борис', BORIS]])
  ])
}
/** @type {(text: string) => Step[]} */
const calledFor = (text) => [openChat(0), type('composer-input', text), `await t.wait('mention-list')`]
// Человека звали выше видимого: лента в 40 сообщений, зовут во втором и в пятом
/** @type {Change} */
const withMissed = (s) => {
  group({}, { unread: 39, called: 2, calls: [2, 5] })(s)
  s.feeds.g1 = feed(Array.from({ length: 40 }, (unused, i) => (i === 1 || i === 4 ? calling(ALICE, '@Владимир, ответь, пожалуйста', NOON - (60 - i) * MIN, [['@Владимир', ME]], { call: 'me' }) : said(BORIS, 'Сообщение № ' + (i + 1), NOON - (60 - i) * MIN))))
}
// Чаты с разным выбором уведомлений: без звука; только когда зовут, и зовут; то же, но не зовут; без звука, и зовут
/** @type {Change} */
const withQuiet = (s) => {
  /** @type {(id: string, title: string, change: Partial<ChatInfo>) => ChatInfo} */
  const one = (id, title, change) => usual({ id, key: 'g' + id, peer: null, peerName: '', contactName: '', peerJoined: true, state: 'ready', createdAt: NOON - DAY, size: 17, unread: 0, last: last('Жду всех', NOON - 5 * MIN, false, { author: ALICE }), group: groupOf({ key: id, title, people: crowd(ALICE) }), ...change })
  s.chats[1].notify = 'none'
  s.chats[1].waits = 0
  s.chats.unshift(
    one('q1', 'Со звуком, и зовут', { unread: 7, called: 1, calls: [3] }),
    one('q2', 'Только когда зовут: зовут', { notify: 'mentions', unread: 12, waits: 2, called: 2, calls: [3, 4] }),
    one('q3', 'Только когда зовут: не зовут', { notify: 'mentions', unread: 5, waits: 0 }),
    one('q4', 'Без уведомлений, и зовут', { notify: 'none', unread: 1200, waits: 0, called: 1, calls: [3] }),
    one('q5', 'Без уведомлений, прочитано', { notify: 'none', pinned: NOON - DAY })
  )
}
const chatNotify = (n) => [...chatMenu(n), click('chat-menu-notify'), `await t.wait('notify-options')`]
const INVITES = [invitee(VERA, '', 'asked', 'online', { contactName: 'Вера' }), invitee(ALICE2, 'Алиса', 'asked', 'offline'), invitee(GLEB, 'Глеб', 'asked', 'outdated'), invitee(ZOYA, 'Зоя', 'no', 'online')]
/** @type {(more?: Partial<GroupInfo>, change?: Partial<ChatInfo>) => Change} */
const led = (more = {}, change) => group({ leading: true, people: crowd(ME), ...more }, change)
const ledWithInvites = led({ invites: INVITES, people: crowd(ME).slice(0, 3) })
// Приглашение: данных группы ещё нет, известно только, кто и куда зовёт
const asking = group({ by: { address: ALICE, name: 'Алиса', contactName: '' }, askedAt: NOON - 10 * MIN, people: [] }, { state: 'invited', peerJoined: false, last: null, size: 0, unread: 0 })
/** @type {(change: Change) => Change} */
const noFeed = (change) => (s) => (change(s), (s.feeds.g1 = []))
/** @type {Change} */
const alone = (s) => led({ people: crowd(ME).slice(0, 1) })(s)
const groupInfo = [openChat(0), click('chat-info')]
const groupNew = [menu, click('new-group-button'), `await t.wait('group-candidate')`]
const groupInvite = [...groupInfo, click('group-invite-open'), `await t.wait('group-candidate')`]

// Поиск по переписке: что ядро нашло. word — слово запроса, его места в тексте выделяются
/** @type {(chatId: string, pos: number, text: string, word: string, more?: Partial<FoundMessage>) => FoundMessage} */
const hit = (chatId, pos, text, word, more = {}) => {
  /** @type {[number, number][]} */
  const marks = []
  const low = text.toLowerCase().replace(/ё/g, 'е')
  for (let at = low.indexOf(word); at !== -1; at = low.indexOf(word, at + 1)) marks.push([at, at + word.length])
  return { chatId, pos, id: 'log' + (pos - 1), mine: false, author: null, ts: NOON, at: NOON, image: false, text, marks, ...more }
}
/** @type {(results: FoundMessage[], total?: number) => Change} */
const found = (results, total = results.length) => (s) => (s.found = { total, results })
const FOUND = [
  hit('c2', 130, 'Сообщение № 130', 'сообщ', { mine: true, at: NOON - 2 * HOUR }),
  hit('c1', 1, 'Привет! Это сообщение из истории', 'сообщ', { at: NOON - 2 * DAY - 3 * HOUR }),
  hit('c3', 2, 'Подпись к картинке и сообщение', 'сообщ', { image: true, at: NOON - 3 * DAY }),
  hit('c2', 5, '…в котором искомое сообщение стоит далеко от начала, а дальше текст не помещается в строку', 'сообщ', { at: NOON - 6 * DAY })
]
const findMessages = (word = 'сообщ') => [type('chat-search', word), `await t.wait('found-message')`]

// ---------------------------------------------------------------- то, что появилось в окне после 0.14.0

// Подождать столько миллисекунд: ответ ядра показан не сразу, а ждать нечего
const pause = (ms) => `await new Promise((resolve) => setTimeout(resolve, ${ms}))`
// Меню по правой кнопке мыши у элемента с такой меткой
const rightClick = (id, n = 0) => `{
  const el = t.q(${JSON.stringify(id)}, ${n})
  const box = el.getBoundingClientRect()
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + Math.min(40, box.width / 2), clientY: box.top + Math.min(20, box.height / 2) }))
}`
// Картинка в поле выбора файла: рисуется на странице, настоящего файла нет
const chooseFile = (id, width, height) => `
  const canvas = document.createElement('canvas')
  canvas.width = ${width}
  canvas.height = ${height}
  const ctx = canvas.getContext('2d')
  const fill = ctx.createLinearGradient(0, 0, ${width}, ${height})
  fill.addColorStop(0, '#f0a35e')
  fill.addColorStop(1, '#5a7fb0')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, ${width}, ${height})
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  const data = new DataTransfer()
  data.items.add(new File([blob], 'picture.png', { type: 'image/png' }))
  t.q(${JSON.stringify(id)}).files = data.files
  t.q(${JSON.stringify(id)}).dispatchEvent(new Event('change', { bubbles: true }))
`
// Несколько вложений разом через выбор файлов. Число — картинка с таким оттенком, строка — файл с таким именем;
// «Пусто» в имени — файл без единого байта, его Kot не возьмёт
/** @type {(what: (number | string)[]) => Step} */
const attachSeveral = (what) => `{
  const data = new DataTransfer()
  for (const [i, one] of ${JSON.stringify(what)}.entries()) {
    if (typeof one === 'string') {
      data.items.add(new File([new Uint8Array(one.includes('Пусто') ? 0 : 1300000)], one, { type: 'application/octet-stream' }))
      continue
    }
    const canvas = document.createElement('canvas')
    canvas.width = i % 3 === 1 ? 400 : 640
    canvas.height = i % 3 === 2 ? 640 : 480
    const ctx = canvas.getContext('2d')
    const fill = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
    fill.addColorStop(0, 'hsl(' + one + ' 70% 68%)')
    fill.addColorStop(1, 'hsl(' + (one + 60) + ' 60% 42%)')
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    data.items.add(new File([blob], 'IMG_' + String(i + 1).padStart(2, '0') + '.png', { type: 'image/png' }))
  }
  t.q('picture-input').files = data.files
  t.q('picture-input').dispatchEvent(new Event('change', { bubbles: true }))
  await t.wait('attach-drafts')
  while (t.q('attach-drafts').dataset.waiting !== '0') await new Promise((resolve) => setTimeout(resolve, 30))
}`
const MIXED = [205, 28, 120, 330, 'Договор аренды на 2027 год.pdf', 'Смета.xlsx']
const MANY = Array.from({ length: 33 }, (unused, i) => (i * 37) % 360)

// Файл, вставленный в поле сообщения: места на диске у него нет, окно читает его само
const pasteFile = `
  const data = new DataTransfer()
  data.items.add(new File([new Uint8Array(1300000)], 'Смета на ремонт.pdf', { type: 'application/pdf' }))
  t.q('composer-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  await t.wait('file-draft')
`

// Свои вкладки: «Работа» с двумя чатами и «Новое» — только непрочитанные. Первая стоит раньше готовых
/** @type {(id: string, name: string, more?: Partial<CustomTab>) => CustomTab} */
const customTab = (id, name, more = {}) => ({ id, name, chats: [], personal: false, groups: false, unread: false, ...more })
const WORK = 't00000000000000a1'
const FRESH = 't00000000000000b2'
/** @type {Change} */
const withTabs = (s) => {
  group()(s)
  s.tabs = { tabs: [customTab(WORK, 'Работа', { chats: ['pc2', 'ggroup1'] }), customTab(FRESH, 'Новое', { unread: true })], order: [WORK, 'personal', 'groups', FRESH], hidden: [] }
}
const tabById = (id) => `document.querySelector('[data-testid="chat-tab"][data-tab="${id}"]').click()`
const tabMenu = (n) => [rightClick('chat-tab', n), `await t.wait('tab-menu')`]
const tabList = [...tabMenu(0), click('tab-menu-list'), `await t.wait('tab-list-view')`]
const chatMenu = (n) => [rightClick('chat-item', n), `await t.wait('chat-menu')`]
const chatTabs = (n) => [...chatMenu(n), click('chat-menu-tabs'), `await t.wait('chat-tabs-done')`]

// Чат «Сохранённые»: стоит в списке первым. В ленте — заметка, сохранённое из чата и из группы и карточки всех видов
/** @type {(who: string, more?: Partial<KeptFrom>) => KeptFrom} */
const keptFrom = (who, more = {}) => ({ who, mine: false, chat: who, group: false, ts: NOON - 2 * DAY, ...more })
/** @type {(text: string, at: number, more?: Partial<RemindCard>) => RemindCard} */
const remind = (text, at, more = {}) => ({ kind: 'remind', text, at, plan: at, repeat: 'none', done: null, ...more })
const feedSaved = () =>
  feed([
    said(ME, 'Код домофона 12К34', NOON - DAY),
    said(ME, 'Встреча в среду в семь', NOON - DAY + MIN, { from: keptFrom('Боря (работа)') }),
    said(ME, 'Беру мангал', NOON - DAY + 2 * MIN, { from: keptFrom('Зоя', { chat: 'Дача в субботу', group: true }) }),
    said(ME, '', NOON - DAY + 3 * MIN, { image: picture(320, 200), from: keptFrom('Владимир', { mine: true, chat: 'Алиса' }) }),
    said(ME, '', NOON - 8 * HOUR, {
      card: {
        kind: 'todo',
        title: 'Покупки',
        items: [
          { id: 'i1', text: 'молоко', done: true },
          { id: 'i2', text: 'корм коту, тот же, что в прошлый раз: в синей пачке и обязательно большой', done: false },
          { id: 'i3', text: 'хлеб', done: false }
        ]
      }
    }),
    said(ME, '', NOON - 7 * HOUR, { card: { kind: 'todo', title: '', items: [{ id: 'i1', text: 'полить цветы', done: true }] } }),
    said(ME, '', NOON - 6 * HOUR, { card: remind('Забрать посылку', NOON - 2 * DAY, { done: NOON - 2 * DAY + HOUR }) }),
    said(ME, '', NOON - 5 * HOUR, { card: remind('Позвонить маме', NOON - DAY) }),
    said(ME, '', NOON - 4 * HOUR, { card: remind('Таблетка коту', NOON + 3 * DAY + 10 * MIN, { plan: NOON + 3 * DAY, repeat: 'day' }) }),
    said(ME, '', NOON - 3 * HOUR, { card: { kind: 'secret', title: 'Почта', login: 'vladimir@example.org', site: 'mail.example.org', noted: true } }),
    said(ME, '', NOON - 2 * HOUR, { card: { kind: 'secret', title: 'Домашний вай-фай', login: '', site: '', noted: false } })
  ])
/** @type {Change} */
const withSaved = (s) => {
  s.saved = savedChat({ size: 11, last: last('Пароль: Домашний вай-фай', NOON - 2 * HOUR, true, { author: ME }) })
  s.chats.unshift(s.saved)
  s.feeds.s1 = feedSaved()
}
/** @type {Change} */
const savedLocked = (s) => (withSaved(s), lockable(s))
/** @type {Change} */
const savedOpened = (s) => (savedLocked(s), (s.secrets.until = NOON + DAY))
// Прокрутить ленту к элементу с такой меткой
const lookTo = (id, n = 0) => `t.q(${JSON.stringify(id)}, ${n}).scrollIntoView({ block: 'center' }); ${scrolled}`
const newCard = (kind) => [openChat(0), click('card-new'), `await t.wait('card-menu')`, click('card-new-' + kind)]
const gate = [openChat(0), click('secret-show'), `await t.wait('secret-passcode')`]

// Сработавшие напоминания
/** @type {(n: number, text: string, more?: Partial<DueReminder>) => DueReminder} */
const dueOf = (n, text, more = {}) => ({ id: 's1', pos: 8, msg: 'log' + n, text, at: NOON - DAY - n * HOUR, repeat: 'none', missed: false, ...more })
/** @type {(count: number) => Change} */
const reminded = (count) => (s) => {
  withSaved(s)
  s.due = [
    dueOf(7, 'Позвонить маме', { missed: true }),
    dueOf(6, 'Очень длинное напоминание, которое не помещается в строку: забрать посылку, зайти в банк и купить корм коту'),
    dueOf(5, 'Таблетка коту 💊'),
    dueOf(4, 'Полить цветы'),
    dueOf(3, 'Счётчики')
  ].slice(0, count)
}

// Файлы и голосовые во всех состояниях
const MB = 1024 * 1024
/** @type {(name: string, size: number, state: TransferState, done?: number | null) => FileInfo} */
const fileOf = (name, size, state, done = null) => ({ name, mime: '', size, state, done })
const WAVE = Array.from({ length: 48 }, (unused, n) => Math.round(15.5 + 15.5 * Math.sin(n / 2.3) * Math.cos(n / 7)))
/** @type {(duration: number, state?: TransferState, wave?: number[]) => VoiceInfo} */
const voiceOf = (duration, state = 'ready', wave = WAVE) => ({ mime: 'audio/webm', size: duration * 4, duration, wave, state })
/** @type {Change} */
const withFiles = (s) => {
  s.feeds.c1 = feed([
    { text: 'Вот смета, посмотри', ts: NOON - 90 * MIN, file: fileOf('Смета на ремонт.pdf', 1300000, 'ready') },
    {
      mine: true, ts: NOON - 80 * MIN, read: { count: 1, at: NOON - 75 * MIN },
      file: fileOf('Очень длинное название файла, которое не помещается в пузырь сообщения целиком.docx', 48000, 'ready')
    },
    { ts: NOON - 70 * MIN, file: fileOf('заметки', 900, 'auto') },
    { ts: NOON - 60 * MIN, file: fileOf('Фотографии.zip', 18 * MB, 'auto', 7 * MB) },
    { ts: NOON - 50 * MIN, file: fileOf('Отпуск.mp4', 900 * MB, 'idle') },
    { ts: NOON - 40 * MIN, file: fileOf('Ещё отпуск.mp4', 700 * MB, 'asked', 0) },
    { ts: NOON - 30 * MIN, file: fileOf('Битый.txt', 5000, 'bad') }
  ])
  s.chats[0].last = last('', NOON - 30 * MIN, false, { file: 'Битый.txt' })
}
/** @type {Change} */
const withVoice = (s) => {
  s.feeds.c1 = feed([
    { ts: NOON - 90 * MIN, voice: voiceOf(7400) },
    { mine: true, ts: NOON - 80 * MIN, voice: voiceOf(184000), reply: quoted('log0', ALICE, '🎤 Голосовое сообщение'), reactions: [reacted('like', [ALICE])] },
    { ts: NOON - 70 * MIN, voice: voiceOf(62000, 'auto') },
    { ts: NOON - 60 * MIN, voice: voiceOf(3000, 'ready', []) }
  ])
  s.chats[0].last = last('', NOON - 60 * MIN, false, { voice: true })
}

// Группа, в которой прочитано своё: число читателей видно в подсказке у галочек, кто именно — в меню сообщения
/** @type {Change} */
const withReaders = (s) => {
  group()(s)
  s.feeds.g1 = feed([
    said(ALICE, 'Кто едет?', NOON - 50 * MIN),
    said(ME, 'Я еду и везу шахматы', NOON - 40 * MIN, { read: { count: 2, at: NOON - 35 * MIN } }),
    said(ME, 'А это ещё никто не прочитал', NOON - 30 * MIN)
  ])
  s.readers = [{ address: ALICE, at: NOON - 20 * MIN }, { address: BORIS, at: null }]
}
const readersMenu = [openChat(0), messageMenu(1), click('menu-readers'), `await t.wait('reader')`]

// Помощник — Борис, о нём известно чуть больше, чем об остальных
/** @type {(admin: string) => GroupPerson[]} */
const helped = (admin) => crowd(admin).map((one) => (one.address === BORIS ? { ...one, helper: true, online: false, seen: NOON - DAY, about: 'Мангал беру я' } : one))
// Помощники мы, а ведёт группу Алиса
/** @type {(more?: Partial<GroupInfo>) => Change} */
const helping = (more) => group({ helping: true, people: crowd(ALICE).map((one) => (one.me ? { ...one, helper: true } : one)), ...more })

// Что человек сказал о себе
/** @type {Change} */
const myself = (s) => Object.assign(s.profile, { about: 'Делаю Кота', state: 'busy', avatar: avatar(320) })

// Звонок из группы: держим его мы или Алиса, а Борис в это время переходит к ней из другого такого же звонка
/** @type {(host: boolean) => Partial<CallInfo>} */
const roomCall = (host) => ({
  chatId: 'g1', outgoing: host, canGroup: false,
  group: { host, room: true, term: 1, members: host ? [me(0), alice(), boris('calling')] : [person(0, 'Алиса', 'active', { address: ALICE, chatId: 'c1' }), me(1), boris('moving')] }
})
const roomDialog = [openChat(0), click('call-button'), `await t.wait('room-person')`]
// Показ экрана в звонке. Настоящий экран не снимается: вместо него рисунок
const fakeScreen = `
  navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const pen = canvas.getContext('2d')
    pen.fillStyle = '#dfe7ef'
    pen.fillRect(0, 0, 1280, 720)
    pen.fillStyle = '#31465c'
    pen.fillRect(80, 80, 700, 400)
    const stream = canvas.captureStream()
    setInterval(() => pen.fillRect(80, 80, 1, 1), 50)
    return stream
  }
`
// Показать экран можно, только если держащий звонок умеет видео в группе: об этом говорит его окно
const screenPicker = [...answered(trio), voices([], [], { video: true }), click('call-screen'), `await t.wait('screen-source')`]

// Рисование: линия мышью по холсту, в долях его ширины и высоты
const stroke = (...points) => `{
  const el = t.q('draw-canvas')
  const box = el.getBoundingClientRect()
  const points = ${JSON.stringify(points)}
  const send = (name, [x, y]) => el.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: box.left + box.width * x, clientY: box.top + box.height * y }))
  send('pointerdown', points[0])
  for (const point of points.slice(1)) send('pointermove', point)
  send('pointerup', points[points.length - 1])
}`
const sheet = [openChat(0), click('draw-button'), `await t.wait('draw-canvas')`]
const drawing = [...sheet, stroke([0.2, 0.3], [0.5, 0.7], [0.8, 0.3]), click('draw-color', 3), stroke([0.2, 0.8], [0.8, 0.8])]

// Запись голосового. Часы записи стоят: иначе на снимках каждый раз было бы своё время
const recording = [silentMic, openChat(0), `performance.now = () => 1000`, click('voice-record'), `await t.wait('voice-recording')`]
// Поиск в открытом чате: окно ищет не сразу, а когда перестали набирать
const findInChat = (word) => [openChat(1), click('chat-find-open'), type('chat-find-input', word), pause(600)]

// Ещё не с кем переписываться: первый запуск на первом устройстве
/** @type {Change} */
const noChats = (s) => {
  s.chats = []
  s.devices.devices = s.devices.devices.slice(0, 1)
}

/** @type {Scene[]} */
const SCENES = [
  { name: 'setup-passcode', state: (s) => (s.setup = { stage: 'passcode' }) },
  { name: 'setup-passcode-dark', state: (s) => (s.setup = { stage: 'passcode' }), theme: 'dark' },
  { name: 'setup-choose', state: (s) => (s.setup = { stage: 'choose' }) },
  { name: 'setup-pairing', state: (s) => (s.setup = { stage: 'pairing', request: PAIR_REQUEST }) },
  { name: 'setup-pairing-filled', state: (s) => (s.setup = { stage: 'pairing', request: PAIR_REQUEST }), steps: [type('pair-response', PAIR_RESPONSE)] },
  { name: 'setup-choose-error', state: (s) => ((s.setup = { stage: 'choose' }), (s.fail['setup.create'] = 'Не удалось создать личность: папка занята другим экземпляром')), steps: [click('setup-create')] },
  { name: 'setup-choose-dark', state: (s) => (s.setup = { stage: 'choose' }), theme: 'dark' },

  { name: 'main-empty' },
  { name: 'main-empty-dark', theme: 'dark', steps: [] },
  // Первый запуск: переписываться ещё не с кем, и справа стоит то, с чего начинают
  { name: 'main-no-chats', state: noChats },
  { name: 'main-no-chats-dark', state: noChats, theme: 'dark', steps: [] },
  { name: 'main-no-chats-manul', state: noChats, steps: manul },
  { name: 'main-no-chats-busya', state: noChats, steps: busya },
  { name: 'main-no-chats-min-size', size: [720, 480], state: noChats },
  { name: 'main-no-chats-saved', state: (s) => (withSaved(s), (s.chats = s.chats.slice(0, 1))) },
  { name: 'main-no-chats-join', state: noChats, steps: [click('start-join')] },
  { name: 'main-no-chats-invite', state: noChats, steps: [click('start-invite')] },
  { name: 'main-no-chats-address', state: noChats, steps: [holdCopied, click('start-address')] },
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
  {
    name: 'chat-lightbox-near',
    steps: [
      openChat(0),
      `t.q('message-picture').querySelector('img').click()`,
      `{
        const img = t.q('lightbox').querySelector('img')
        const box = img.getBoundingClientRect()
        for (let i = 0; i < 4; i++) img.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100, clientX: box.left + box.width / 4, clientY: box.top + box.height / 4 }))
      }`
    ]
  },
  { name: 'chat-contact', steps: [openChat(1), click('chat-info')] },
  { name: 'chat-contact-noname', steps: [openChat(3), click('chat-info')] },
  { name: 'chat-contact-joining', twin: 'chat-joining', steps: [openChat(5), click('chat-info')] },
  { name: 'chat-contact-dark', theme: 'dark', steps: [openChat(1), click('chat-info')] },

  { name: 'chat-notes', state: withNotes, steps: notes },
  { name: 'chat-notes-dark', state: withNotes, theme: 'dark', steps: [...notes] },
  { name: 'chat-notes-menu', state: withNotes, steps: [...notes, messageMenu(0)] },
  { name: 'chat-notes-menu-dark', state: withNotes, theme: 'dark', steps: [...notes, messageMenu(1)] },
  { name: 'chat-notes-reply', state: withNotes, steps: [...notes, messageMenu(0), click('menu-reply')] },
  { name: 'chat-notes-edit', state: withNotes, steps: [...notes, type('composer-input', 'черновик'), messageMenu(1), click('menu-edit')] },
  { name: 'chat-notes-remove-mine', state: withNotes, steps: [...notes, messageMenu(1), click('menu-remove')] },
  { name: 'chat-notes-remove-other', state: withNotes, steps: [...notes, messageMenu(0), click('menu-remove')] },
  { name: 'chat-notes-remove-dark', state: withNotes, theme: 'dark', steps: [...notes, messageMenu(1), click('menu-remove')] },
  { name: 'chat-notes-remove-min-size', state: withNotes, size: [720, 480], steps: [...notes, messageMenu(1), click('menu-remove')] },
  { name: 'chat-notes-remove-cancel', state: withNotes, steps: [...notes, messageMenu(1), click('menu-remove'), click('remove-cancel')] },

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
  { name: 'dialog-new-beside-search', twin: 'dialog-new', steps: [click('sidebar-new-chat')] },
  { name: 'dialog-new-filled', steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), type('new-chat-name', 'Боря')] },
  { name: 'dialog-new-created', steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), click('new-chat-submit')] },
  { name: 'dialog-new-error', state: (s) => (s.fail['chats.create'] = 'Это не адрес: в нём должно быть 52 знака'), steps: [menu, click('new-chat-button'), type('new-chat-address', 'abc'), click('new-chat-submit')] },
  { name: 'dialog-new-dark', theme: 'dark', steps: [menu, click('new-chat-button')] },
  { name: 'dialog-join', steps: [menu, click('join-button')] },
  { name: 'dialog-join-error', state: (s) => (s.fail['chats.join'] = 'Приглашение не разобрано'), steps: [menu, click('join-button'), type('join-invite', 'abc'), click('join-submit')] },
  { name: 'dialog-join-asked', state: (s) => (s.asked = true), steps: [menu, click('join-button'), type('join-invite', INVITE), click('join-submit')] },

  // «Пригласить в Kot» и просьбы о чате над списком
  { name: 'invite-off', steps: [menu, click('invite-button')] },
  { name: 'invite-on', state: (s) => (s.guests.invite = INVITE), steps: [menu, click('invite-button')] },
  { name: 'invite-on-dark', theme: 'dark', state: (s) => (s.guests.invite = INVITE), steps: [menu, click('invite-button')] },
  { name: 'invite-stop', state: (s) => (s.guests.invite = INVITE), steps: [menu, click('invite-button'), click('kot-invite-stop')] },
  { name: 'invite-qr', state: (s) => (s.guests.invite = INVITE), steps: [menu, click('invite-button'), click('kot-invite-qr')] },
  { name: 'guests-one', state: (s) => (s.guests.guests = GUESTS.slice(0, 1)) },
  { name: 'guests-many', state: (s) => (s.guests.guests = GUESTS), steps: [openChat(0)] },
  { name: 'guests-many-dark', theme: 'dark', state: (s) => (s.guests.guests = GUESTS) },
  { name: 'guests-min-size', size: [720, 480], state: (s) => (s.guests.guests = GUESTS) },
  { name: 'guests-error', state: (s) => ((s.guests.guests = GUESTS.slice(0, 1)), (s.fail['guests.accept'] = 'Этой просьбы больше нет')), steps: [click('guest-accept')] },
  { name: 'guests-accept', state: (s) => (s.guests.guests = GUESTS.slice(0, 1)), steps: [click('guest-accept'), `await t.wait('chat')`] },
  { name: 'asks', state: (s) => (s.guests.asks = [{ address: BORIS, at: NOON - HOUR, told: false }, { address: ZOYA, at: NOON, told: true }]) },
  { name: 'dialog-name', steps: [...settings('profile')] },
  { name: 'dialog-name-dark', theme: 'dark', steps: [...settings('profile')] },

  { name: 'devices', steps: [...settings('devices')] },
  { name: 'devices-bottom', steps: [...settings('devices'), `t.q('devices').lastElementChild.scrollIntoView({ block: 'end' })`] },
  { name: 'devices-dark', theme: 'dark', steps: [...settings('devices')] },
  { name: 'devices-rename', steps: [...settings('devices'), click('device-rename')] },
  { name: 'devices-revoke-confirm', steps: [...settings('devices'), click('device-revoke')] },
  { name: 'devices-revoke-error', state: (s) => (s.fail['devices.revoke'] = 'Отзыв не записан'), steps: [...settings('devices'), click('device-revoke'), click('device-revoke-confirm')] },
  { name: 'devices-attest', steps: [...settings('devices'), click('device-add'), `t.q('attest-request').scrollIntoView()`] },
  { name: 'devices-attest-done', steps: [...settings('devices'), click('device-add'), type('attest-request', PAIR_REQUEST), click('attest-submit'), `t.q('attest-response').scrollIntoView()`] },
  { name: 'devices-attest-error', state: (s) => (s.fail['devices.attest'] = 'Запрос не разобран'), steps: [...settings('devices'), click('device-add'), type('attest-request', 'abc'), click('attest-submit'), `t.q('attest-error').scrollIntoView()`] },
  { name: 'devices-quiet', state: (s) => (s.devices.quiet = true), steps: [...settings('devices')] },
  { name: 'devices-waiting', state: (s) => ((s.devices.accountReady = false), (s.devices.devices = []), (s.profile.accountReady = false), (s.chats = [])), steps: [...settings('devices')] },
  { name: 'devices-moving', state: (s) => (s.devices.moving = true), steps: [...settings('devices')] },
  { name: 'devices-new-key', state: (s) => ((s.devices.devices[1].account = 'waiting'), (s.devices.devices[3].account = 'waiting')), steps: [...settings('devices')] },
  { name: 'devices-revoke-connected', state: connected, steps: [...settings('devices'), click('device-revoke')] },
  { name: 'devices-revoke-connected-own', state: connected, steps: [...settings('devices'), click('device-revoke'), click('revoke-own', 1)] },
  { name: 'devices-revoke-connected-all', state: connected, steps: [...settings('devices'), click('device-revoke'), click('revoke-own', 0), click('revoke-own', 1)] },
  { name: 'devices-revoke-connected-dark', state: connected, theme: 'dark', steps: [...settings('devices'), click('device-revoke'), click('revoke-own', 0)] },
  { name: 'devices-from-reminder', twin: 'devices', steps: [click('reminder-open')] },

  { name: 'account-waiting', state: (s) => ((s.devices.accountReady = false), (s.devices.devices = []), (s.profile.accountReady = false), (s.chats = [])) },
  { name: 'revoked-done', state: (s) => ((s.profile.revoked = 'done'), (s.devices.devices[0].revoke = 'done'), (s.devices.devices[0].account = 'revoked')), steps: [openChat(0)] },
  { name: 'revoked-pending', state: (s) => ((s.profile.revoked = 'pending'), (s.devices.devices[0].revoke = 'pending'), (s.devices.devices[0].account = 'revoking')), steps: [openChat(0)] },
  { name: 'revoked-dark', state: (s) => (s.profile.revoked = 'done'), theme: 'dark', steps: [openChat(0)] },
  { name: 'fatal', steps: [openChat(0), tell({ event: 'fatal', data: { text: 'Ядро остановилось: диск переполнен' } })] },
  { name: 'fatal-dark', theme: 'dark', steps: [openChat(0), tell({ event: 'fatal', data: { text: 'Ядро остановилось: диск переполнен' } })] },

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
  { name: 'hover-menu-item', steps: [menu, { hover: ['settings-button'] }] },
  { name: 'hover-button', steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), { hover: ['new-chat-submit'] }] },
  { name: 'hover-device-revoke', steps: [...settings('devices'), { hover: ['device-revoke'] }] },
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
  { name: 'long-names-devices', state: longNames, steps: [...settings('devices')] },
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
  { name: 'dialog-name-error', state: (s) => (s.fail['profile.rename'] = 'Имя длиннее 64 знаков'), steps: [...settings('profile'), type('my-name-input', 'Новое имя'), click('my-name-submit')] },
  { name: 'contact-rename-error', state: (s) => (s.fail['contacts.rename'] = 'Подпись не записана'), steps: [openChat(1), click('chat-info'), type('contact-name-input', 'Борис Петрович'), click('contact-name-submit')] },
  { name: 'devices-min', size: [720, 480], steps: [...settings('devices')] },
  { name: 'devices-large', size: [1500, 900], steps: [...settings('devices')] },
  { name: 'devices-rename-dark', theme: 'dark', steps: [...settings('devices'), click('device-rename')] },
  { name: 'devices-rename-error', state: (s) => (s.fail['devices.rename'] = 'Имя не записано'), steps: [...settings('devices'), click('device-rename'), type('device-rename-input', 'Рабочий ноутбук'), click('device-rename-submit')] },
  { name: 'devices-revoke-confirm-dark', theme: 'dark', steps: [...settings('devices'), click('device-revoke')] },
  { name: 'devices-attest-done-dark', theme: 'dark', steps: [...settings('devices'), click('device-add'), type('attest-request', PAIR_REQUEST), click('attest-submit'), `t.q('attest-response').scrollIntoView()`] },
  { name: 'devices-revoked-self', state: (s) => ((s.profile.revoked = 'done'), (s.devices.devices[0].revoke = 'done'), (s.devices.devices[0].account = 'revoked')), steps: [...settings('devices')] },
  { name: 'account-waiting-dark', state: (s) => ((s.devices.accountReady = false), (s.devices.devices = []), (s.profile.accountReady = false), (s.chats = [])), theme: 'dark', steps: [] },
  { name: 'reminder-two', state: (s) => ((s.devices.devices[1].silent = true), (s.devices.devices[1].seen = NOON - 30 * DAY)) },
  { name: 'reminder-long-name', size: [720, 480], state: (s) => s.devices.devices.filter((device) => device.silent).forEach((device) => (device.name = 'Старый ноутбук на даче, второй этаж')) },
  { name: 'reminder-none', state: (s) => (s.devices.devices = s.devices.devices.filter((device) => !device.silent)) },

  // Чат готов, но собеседник ещё не вошёл: приглашение над лентой; и чат без сообщений
  { name: 'chat-peer-not-joined', state: (s) => Object.assign(s.chats[0], { peerJoined: false, last: null, size: 0 }) && (s.feeds.c1 = []), steps: [openChat(0)] },
  { name: 'chat-peer-not-joined-dark', state: (s) => Object.assign(s.chats[0], { peerJoined: false, last: null, size: 0 }) && (s.feeds.c1 = []), theme: 'dark', steps: [openChat(0)] },
  { name: 'chat-history-last', state: (s) => (s.chats[1].last = last('Сообщение из истории', NOON - 9 * DAY, false, { at: NOON - HOUR, history: true })) },
  { name: 'dialog-new-existing', state: (s) => (s.existing = true), steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), click('new-chat-submit')] },
  { name: 'dialog-join-filled', steps: [menu, click('join-button'), type('join-invite', INVITE)] },
  { name: 'dialog-name-filled', steps: [...settings('profile'), type('my-name-input', 'Владимир Петрович')] },
  { name: 'dialog-name-empty', state: (s) => (s.profile.name = ''), steps: [...settings('profile')] },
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
  { name: 'tab-main-1', focused: true, steps: [tab(1)] },
  { name: 'tab-main-2', focused: true, steps: [tab(2)] },
  { name: 'tab-main-4', focused: true, steps: [tab(4)] },
  { name: 'tab-main-dark-3', focused: true, theme: 'dark', steps: [tab(3)] },
  { name: 'tab-chat-1', focused: true, steps: [openChat(0), tab(1)] },
  { name: 'tab-chat-2', focused: true, steps: [openChat(0), tab(2)] },
  { name: 'tab-chat-back-1', focused: true, steps: [openChat(0), { key: 'Tab', times: 1, shift: true }] },
  { name: 'tab-menu-1', focused: true, steps: [menu, tab(1)] },
  { name: 'tab-menu-3', focused: true, steps: [menu, tab(3)] },
  { name: 'tab-dialog-new-1', focused: true, steps: [menu, click('new-chat-button'), tab(1)] },
  { name: 'tab-dialog-new-2', focused: true, steps: [menu, click('new-chat-button'), tab(2)] },
  { name: 'tab-devices-2', focused: true, steps: [...settings('devices'), tab(2)] },
  { name: 'tab-chat-row', focused: true, steps: [openChat(0), `t.q('chat-item', 1).focus()`, { key: 'Tab', shift: true }] },
  { name: 'tab-chat-row-dark', focused: true, theme: 'dark', steps: [openChat(0), `t.q('chat-item', 1).focus()`, { key: 'Tab', shift: true }] },
  { name: 'tab-setup-1', focused: true, state: (s) => (s.setup = { stage: 'choose' }), steps: [tab(1)] },
  { name: 'tab-setup-2', focused: true, state: (s) => (s.setup = { stage: 'choose' }), steps: [tab(2)] },
  // Запрос ещё выполняется: ядро не ответило, окно показывает ожидание
  { name: 'busy-setup-create', state: (s) => ((s.setup = { stage: 'choose' }), (s.slow['setup.create'] = true)), steps: [click('setup-create')] },
  { name: 'busy-setup-pair', state: (s) => ((s.setup = { stage: 'choose' }), (s.slow['setup.pair'] = true)), steps: [click('setup-pair')] },
  { name: 'busy-setup-finish', state: (s) => (pairing(s), (s.slow['setup.finish'] = true)), steps: [type('pair-response', 'abc'), click('pair-submit')] },
  { name: 'busy-send', state: (s) => (s.slow['msg.send'] = true), steps: [openChat(0), type('composer-input', 'ещё уходит'), click('composer-send')] },
  { name: 'busy-send-dark', state: (s) => (s.slow['msg.send'] = true), theme: 'dark', steps: [openChat(0), type('composer-input', 'ещё уходит'), click('composer-send')] },
  { name: 'busy-picture-send', state: (s) => (s.slow['picture.send'] = true), steps: [openChat(0), paste(320, 200), click('composer-send')] },
  { name: 'busy-new-chat', state: (s) => (s.slow['chats.create'] = true), steps: [menu, click('new-chat-button'), type('new-chat-address', BORIS), click('new-chat-submit')] },
  { name: 'busy-join', state: (s) => (s.slow['chats.join'] = true), steps: [menu, click('join-button'), type('join-invite', 'abc'), click('join-submit')] },
  { name: 'busy-name', state: (s) => (s.slow['profile.rename'] = true), steps: [...settings('profile'), type('my-name-input', 'Новое имя'), click('my-name-submit')] },
  { name: 'busy-contact', state: (s) => (s.slow['contacts.rename'] = true), steps: [openChat(1), click('chat-info'), type('contact-name-input', 'Борис Петрович'), click('contact-name-submit')] },
  { name: 'busy-revoke', state: (s) => (s.slow['devices.revoke'] = true), steps: [...settings('devices'), click('device-revoke'), click('device-revoke-confirm')] },
  { name: 'busy-attest', state: (s) => (s.slow['devices.attest'] = true), steps: [...settings('devices'), click('device-add'), type('attest-request', 'abc'), click('attest-submit')] },
  { name: 'busy-device-rename', state: (s) => (s.slow['devices.rename'] = true), steps: [...settings('devices'), click('device-rename'), type('device-rename-input', 'Рабочий ноутбук'), click('device-rename-submit')] },
  { name: 'busy-feed', state: (s) => (s.slow['feed.read'] = true), steps: [openChat(0)] },
  { name: 'busy-feed-dark', state: (s) => (s.slow['feed.read'] = true), theme: 'dark', steps: [openChat(0)] },
  { name: 'busy-chats', state: (s) => (s.slow['chats.list'] = true) },
  { name: 'busy-profile', state: (s) => (s.slow['profile'] = true), steps: [menu] },
  { name: 'busy-devices', state: (s) => (s.slow['devices.list'] = true), steps: [...settings('devices')] },
  { name: 'busy-invite', state: (s) => (Object.assign(s.chats[0], { peerJoined: false, last: null, size: 0 }), (s.feeds.c1 = []), (s.slow['chats.invite'] = true)), steps: [openChat(0)] },
  { name: 'busy-picture-read', state: (s) => (s.slow['picture.read'] = true), steps: [openChat(0)] },
  // Клавиши: что окно делает по Enter и Esc. Видно по снимку после нажатия и по запросам к ядру
  { name: 'key-enter-send', steps: [openChat(0), type('composer-input', 'по Enter'), `t.q('composer-input').focus()`, { key: 'Enter' }] },
  { name: 'key-shift-enter', steps: [openChat(0), type('composer-input', 'не уходит'), `t.q('composer-input').focus()`, { key: 'Enter', shift: true }] },
  { name: 'key-enter-empty', twin: 'focus-composer', steps: [openChat(0), `t.q('composer-input').focus()`, { key: 'Enter' }] },
  { name: 'key-escape-dialog', twin: 'main-empty', steps: [menu, click('new-chat-button'), { key: 'Escape' }] },
  { name: 'key-escape-menu', twin: 'main-empty', steps: [menu, { key: 'Escape' }] },
  { name: 'key-escape-lightbox', twin: 'chat-alice', steps: [openChat(0), `t.q('message-picture').querySelector('img').click()`, { key: 'Escape' }] },
  { name: 'key-escape-emoji', twin: 'focus-composer', steps: [openChat(0), click('emoji-button'), `t.q('composer-input').focus()`, { key: 'Escape' }] },
  { name: 'key-escape-search', steps: [type('chat-search', 'али'), `t.q('chat-search').focus()`, { key: 'Escape' }] },
  { name: 'key-escape-contact', twin: 'chat-boris-long', steps: [openChat(1), click('chat-info'), { key: 'Escape' }] },
  { name: 'key-escape-devices', twin: 'main-empty', steps: [...settings('devices'), { key: 'Escape' }] },
  { name: 'key-escape-revoke-confirm', twin: 'main-empty', steps: [...settings('devices'), click('device-revoke'), { key: 'Escape' }] },
  // С 0.30.0: стрелки в меню, Tab по кругу внутри окна и курсор, который возвращается туда, где был
  { name: 'key-menu-arrows', focused: true, steps: [openChat(0), `t.q('composer-input').focus()`, messageMenu(0), { key: 'Down', times: 2 }] },
  { name: 'key-menu-end', focused: true, steps: [openChat(0), `t.q('composer-input').focus()`, messageMenu(0), { key: 'End' }] },
  { name: 'key-menu-around', focused: true, twin: 'key-menu-end', steps: [openChat(0), `t.q('composer-input').focus()`, messageMenu(0), { key: 'Down' }, { key: 'Home' }, { key: 'Up' }] },
  { name: 'key-menu-back', twin: 'focus-composer', steps: [openChat(0), `t.q('composer-input').focus()`, messageMenu(0), { key: 'Down', times: 2 }, { key: 'Escape' }] },
  { name: 'key-main-menu-arrows', focused: true, steps: [menu, { key: 'Down', times: 2 }] },
  { name: 'key-dialog-around', focused: true, steps: [openChat(0), messageMenu(0), click('menu-remove'), tab(8)] },
  { name: 'key-dialog-back', twin: 'focus-composer', steps: [openChat(0), `t.q('composer-input').focus()`, messageMenu(0), click('menu-remove'), { key: 'Escape' }] },
  { name: 'key-enter-search', steps: [type('chat-search', 'али'), `t.q('chat-search').focus()`, { key: 'Enter' }] },
  // Более ранние сообщения: второй запрос ленты и вид после него. Место чтения держит сам браузер, но не у самого
  // верха ленты: оттуда показано начало подгруженного
  { name: 'chat-earlier', steps: [openChat(1), `t.q('feed').scrollTop = 40`, scrolled, earlier] },
  { name: 'chat-earlier-dark', theme: 'dark', steps: [openChat(1), `t.q('feed').scrollTop = 40`, scrolled, earlier] },
  { name: 'chat-earlier-top', steps: [openChat(1), feedTop, earlier] },
  // Нажатие мимо: закрывает меню, диалог, смайлики, крупную картинку
  { name: 'click-out-menu', twin: 'main-empty', steps: [menu, outsideRight] },
  { name: 'click-in-menu', twin: 'menu', steps: [menu, outside] },
  { name: 'click-out-dialog', twin: 'main-empty', steps: [menu, click('new-chat-button'), outsideRight] },
  { name: 'click-out-devices', twin: 'main-empty', steps: [...settings('devices'), outsideRight] },
  { name: 'click-out-emoji', steps: [openChat(0), click('emoji-button'), outside] },
  { name: 'click-out-lightbox', steps: [openChat(0), `t.q('message-picture').querySelector('img').click()`, outside] },
  // Отметка «прочитано»: окно ставит её, только когда в него смотрят. Скрытое окно так не считает,
  // поэтому страница получает ответ «в окно смотрят» и событие возврата в окно
  { name: 'seen-on-focus', steps: [openChat(0), lookAt] },
  { name: 'seen-unread-chat', steps: [openChat(1), lookAt] },
  { name: 'seen-before-open', twin: 'seen-unread-chat', steps: [lookAt, openChat(1)] },
  { name: 'seen-twice', twin: 'seen-on-focus', steps: [openChat(0), lookAt, lookAt] },
  { name: 'seen-two-chats', steps: [lookAt, openChat(0), openChat(1), openChat(0)] },
  { name: 'seen-not-at-bottom', twin: 'chat-boris-long-top', steps: [openChat(1), feedTop, lookAt] },
  { name: 'seen-back-at-bottom', twin: 'seen-unread-chat', steps: [openChat(1), feedTop, lookAt, `t.q('feed').scrollTop = 100000`, scrolled] },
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
  { name: 'video-expanded-back', twin: 'video-connecting', steps: [...videoCall, callEvent('active', video), click('call-collapse'), click('call-expand')] },
  { name: 'video-other-chat', steps: [...videoCall, callEvent('active', video), openChat(1)] },
  { name: 'video-menu-over', steps: [...videoCall, callEvent('active', video), menu] },
  { name: 'video-camera-off', steps: [...videoCall, callEvent('active', video), click('call-camera')] },
  { name: 'video-camera-on', steps: [withCamera, openChat(0), callEvent('incoming', incoming), click('call-accept'), callEvent('active', incoming), click('call-camera')] },
  { name: 'video-accept-voice', twin: 'call-connecting', steps: [withCamera, openChat(0), callEvent('incoming', incomingVideo), click('call-accept'), callEvent('active', incomingVideo)] },
  { name: 'video-accept', twin: 'video-camera-on', steps: [withCamera, openChat(0), callEvent('incoming', incomingVideo), click('call-accept-video'), callEvent('active', incomingVideo)] },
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
  { name: 'lock-ring', state: locked, steps: [tell({ event: 'ring', data: { ring: 'ringing' } })] },
  { name: 'lock-missed', state: (s) => (locked(s), (s.setup.ring = 'missed')) },
  { name: 'lock-wrong', state: (s) => (locked(s), (s.fail['lock.unlock'] = 'Неверный код-пароль')), steps: [type('unlock-input', '1234'), click('unlock-submit')] },
  { name: 'lock-busy', state: (s) => (locked(s), (s.slow['lock.unlock'] = true)), steps: [type('unlock-input', '1234'), click('unlock-submit')] },
  { name: 'lock-opened', state: locked, steps: [type('unlock-input', '1234'), { key: 'Enter', char: true }, `await t.wait('app')`] },
  { name: 'lock-forgot', state: locked, steps: [click('forgot')] },
  { name: 'lock-forgot-sure', state: locked, steps: [click('forgot'), click('erase')] },
  { name: 'lock-forgot-dark', state: locked, theme: 'dark', steps: [click('forgot'), click('erase')] },
  { name: 'lock-forgot-min-size', size: [720, 480], state: locked, steps: [click('forgot')] },
  { name: 'lock-erased', state: locked, steps: [click('forgot'), click('erase'), click('erase-confirm'), `await t.wait('setup')`] },
  { name: 'lock-fatal', state: locked, steps: [tell({ event: 'fatal', data: { text: 'Фоновый процесс завершился (код 1). Перезапустите приложение.' } })] },
  // Код-пароль в меню
  { name: 'passcode-off', steps: [...settings('passcode')] },
  { name: 'passcode-off-dark', theme: 'dark', steps: [...settings('passcode')] },
  { name: 'passcode-off-min-size', size: [720, 480], steps: [...settings('passcode')] },
  { name: 'passcode-mismatch', steps: [...settings('passcode'), type('passcode-new', '12345'), type('passcode-repeat', '1234'), click('passcode-submit')] },
  { name: 'passcode-set', steps: [...settings('passcode'), type('passcode-new', '12345'), type('passcode-repeat', '12345'), click('passcode-submit'), `await t.wait('passcode-on')`] },
  { name: 'passcode-on-dark', state: lockable, theme: 'dark', steps: [...settings('passcode')] },
  { name: 'passcode-required', state: (s) => (lockable(s), (s.lock.required = true)), steps: [...settings('passcode')] },
  { name: 'passcode-change', state: lockable, steps: [...settings('passcode'), click('passcode-change')] },
  { name: 'passcode-remove', state: lockable, steps: [...settings('passcode'), click('passcode-remove')] },
  { name: 'passcode-lock-button', state: lockable, steps: [openChat(0)] },
  { name: 'passcode-lock-button-min-size', size: [720, 480], state: lockable, steps: [openChat(0)] },
  { name: 'passcode-lock-refused', state: (s) => (lockable(s), (s.fail['lock.lock'] = 'Сначала завершите звонок')), steps: [openChat(0), click('lock-button')] },
  { name: 'update-ready', state: updated(), steps: [openChat(0)] },
  { name: 'update-ready-dark', state: updated(), theme: 'dark', steps: [openChat(0)] },
  { name: 'update-ready-min-size', size: [720, 480], state: updated({ notes: '' }) },
  { name: 'update-arrives', twin: 'update-ready', steps: [openChat(0), tell({ event: 'update', data: NEWS }), `await t.wait('update-notice')`] },
  { name: 'update-restart', state: updated(), steps: [click('update-restart')] },
  { name: 'update-restart-refused', state: (s) => (updated()(s), (s.fail['update.restart'] = 'Сначала завершите звонок')), steps: [click('update-restart'), `await t.wait('update-error')`] },
  { name: 'update-later', twin: 'main-empty', state: updated(), steps: [click('update-later')] },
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
  // С 0.26.0: нажатие на стикер открывает набор; ссылки нажимаются, у них бывает превью
  { name: 'sticker-set', state: withStickers, steps: stickerSet },
  { name: 'sticker-set-dark', state: withStickers, theme: 'dark', steps: stickerSet },
  { name: 'sticker-set-min-size', state: withStickers, size: [720, 480], steps: stickerSet },
  // С 0.26.0: в панели три раздела — эмодзи, стикеры и свои гифки
  { name: 'gif-panel-empty', steps: gifs },
  { name: 'gif-panel', state: withGifs, steps: [...gifs, drawn] },
  { name: 'gif-panel-dark', state: withGifs, theme: 'dark', steps: [...gifs, drawn] },
  { name: 'gif-panel-min-size', state: withGifs, size: [720, 480], steps: [...gifs, drawn] },
  { name: 'gif-panel-many', state: withMany, steps: [...gifs, drawn] },
  { name: 'gif-hover', state: withGifs, steps: [...gifs, drawn, { hover: ['gif-item', 1] }] },
  { name: 'gif-remove', state: withGifs, steps: [...gifs, drawn, click('gif-remove', 1), `await t.wait('gif-remove-question')`, drawn] },
  { name: 'gif-remove-dark', state: withGifs, theme: 'dark', steps: [...gifs, drawn, click('gif-remove', 1), `await t.wait('gif-remove-question')`, drawn] },
  { name: 'gif-remove-cancel', state: withGifs, steps: [...gifs, drawn, click('gif-remove', 1), `await t.wait('gif-remove-question')`, click('gif-remove-cancel'), drawn] },
  { name: 'gif-list-error', state: (s) => (s.fail['gifs.list'] = '«Сохранённые» ещё приходят с другого вашего устройства'), steps: gifs },
  { name: 'gif-sent', state: withGifs, steps: [...gifs, drawn, click('gif-item', 0)] },
  { name: 'gif-menu', state: withGifMessage, steps: [openChat(0), drawn, messageMenu(1)] },
  { name: 'gif-added', state: withGifMessage, steps: [openChat(0), drawn, messageMenu(1), click('menu-keep-gif'), `await t.wait('gif-added')`] },
  { name: 'gif-added-open', state: (s) => (withGifMessage(s), withGifs(s)), steps: [openChat(0), drawn, messageMenu(1), click('menu-keep-gif'), `await t.wait('gif-added')`, click('gif-added-open'), `await t.wait('gif-grid')`, drawn] },
  { name: 'gif-keep-error', state: (s) => (withGifMessage(s), (s.fail['gifs.keep'] = 'Эта гифка уже есть в ваших гифках')), steps: [openChat(0), drawn, messageMenu(1), click('menu-keep-gif')] },
  // С 0.30.0: свои стикеры — вкладка «Мои», стикер в переписке и окошко «Добавить к себе»
  { name: 'own-sticker-panel-empty', steps: ownStickers },
  { name: 'own-sticker-panel', state: withOwnStickers, steps: [...ownStickers, drawn] },
  { name: 'own-sticker-panel-dark', state: withOwnStickers, theme: 'dark', steps: [...ownStickers, drawn] },
  { name: 'own-sticker-panel-min-size', state: withOwnStickers, size: [720, 480], steps: [...ownStickers, drawn] },
  { name: 'own-sticker-panel-many', state: withMany, steps: [...ownStickers, drawn] },
  { name: 'own-sticker-hover', state: withOwnStickers, steps: [...ownStickers, drawn, { hover: ['own-sticker-item', 1] }] },
  { name: 'own-sticker-remove', state: withOwnStickers, steps: [...ownStickers, drawn, click('own-sticker-remove', 1), `await t.wait('own-sticker-remove-question')`, drawn] },
  { name: 'own-sticker-list-error', state: (s) => (s.fail['stickers.list'] = '«Сохранённые» ещё приходят с другого вашего устройства'), steps: ownStickers },
  { name: 'own-sticker-sent', state: withOwnStickers, steps: [...ownStickers, drawn, click('own-sticker-item', 0)] },
  { name: 'own-sticker-feed', state: withOwnFeed, steps: [openChat(0), drawn] },
  { name: 'own-sticker-feed-dark', state: withOwnFeed, theme: 'dark', steps: [openChat(0), drawn] },
  { name: 'own-sticker-feed-top', state: withOwnFeed, steps: [openChat(0), drawn, feedTop] },
  { name: 'own-sticker-feed-min-size', state: withOwnFeed, size: [720, 480], steps: [openChat(0), drawn, feedTop] },
  { name: 'own-sticker-take', state: (s) => (withOwnFeed(s), withOwnStickers(s)), steps: [openChat(0), drawn, click('message-sticker', 0), `await t.wait('take-sticker')`, drawn] },
  { name: 'own-sticker-take-dark', state: (s) => (withOwnFeed(s), withOwnStickers(s)), theme: 'dark', steps: [openChat(0), drawn, click('message-sticker', 0), `await t.wait('take-sticker')`, drawn] },
  { name: 'own-sticker-take-min-size', state: withOwnFeed, size: [720, 480], steps: [openChat(0), drawn, click('message-sticker', 0), `await t.wait('take-sticker')`, drawn] },
  { name: 'own-sticker-take-error', state: (s) => (withOwnFeed(s), (s.fail['stickers.keep'] = 'Своих стикеров уже 200: уберите ненужные')), steps: [openChat(0), drawn, click('message-sticker', 0), `await t.wait('take-sticker')`, click('take-sticker-add'), `await t.wait('take-sticker-error')`, drawn] },
  { name: 'own-sticker-added', state: (s) => (withOwnFeed(s), withOwnStickers(s)), steps: [openChat(0), drawn, click('message-sticker', 0), `await t.wait('take-sticker')`, click('take-sticker-add'), `await t.wait('own-sticker-added')`] },
  { name: 'own-sticker-added-open', state: (s) => (withOwnFeed(s), withOwnStickers(s)), steps: [openChat(0), drawn, click('message-sticker', 0), `await t.wait('take-sticker')`, click('take-sticker-add'), `await t.wait('own-sticker-added')`, click('own-sticker-added-open'), `await t.wait('own-sticker-grid')`, drawn] },
  { name: 'own-sticker-known', state: (s) => (withOwnFeed(s), withOwnStickers(s), (s.known = 'own3')), steps: [openChat(0), drawn, click('message-sticker', 0), `await t.wait('own-stickers')`, drawn] },
  { name: 'own-sticker-known-many', state: (s) => (withOwnFeed(s), withMany(s), (s.known = 'own3')), size: [720, 480], steps: [openChat(0), drawn, click('message-sticker', 0), `await t.wait('own-stickers')`, drawn] },
  { name: 'own-sticker-menu', state: withOwnFeed, steps: [openChat(0), drawn, messageMenu(1)] },
  { name: 'own-sticker-menu-mine', state: withOwnFeed, steps: [openChat(0), drawn, messageMenu(3)] },
  { name: 'own-sticker-reply', state: withOwnFeed, steps: [openChat(0), drawn, messageMenu(1), click('menu-reply'), drawn] },
  { name: 'emoji-sections-stickers', steps: [openChat(0), click('emoji-button'), click('panel-section', 1), drawn] },
  { name: 'sticker-set-send', state: withStickers, steps: [...stickerSet, click('sticker-set-item', 3)] },
  { name: 'links-feed', state: withLinks, steps: [openChat(0), `await t.wait('message-preview')`, drawn] },
  { name: 'links-feed-dark', state: withLinks, theme: 'dark', steps: [openChat(0), `await t.wait('message-preview')`, drawn] },
  { name: 'links-feed-min-size', state: withLinks, size: [720, 480], steps: [openChat(0), `await t.wait('message-preview')`, drawn] },
  { name: 'links-open', state: withLinks, steps: [openChat(0), click('message-link', 1)] },
  { name: 'links-draft', state: withPage, steps: [...composed, `await t.wait('link-preview')`, drawn] },
  { name: 'links-draft-dark', state: withPage, theme: 'dark', steps: [...composed, `await t.wait('link-preview')`, drawn] },
  { name: 'links-draft-refused', state: withPage, steps: [...composed, `await t.wait('link-preview')`, click('link-preview-refuse'), pause(900)] },
  { name: 'links-settings', steps: [...settings('look'), `t.q('link-previews-switch').scrollIntoView({ block: 'end' })`] },
  // Упоминания: подсказка имён, выделение в тексте, полоса «Вас здесь звали»; о чём уведомлять в чате
  { name: 'mention-feed', state: withMentions, steps: [openChat(0), drawn] },
  { name: 'mention-feed-dark', state: withMentions, theme: 'dark', steps: [openChat(0), drawn] },
  { name: 'mention-feed-manul', state: withMentions, steps: [...manul, openChat(0), drawn] },
  { name: 'mention-feed-busya', state: withMentions, steps: [...busya, openChat(0), drawn] },
  { name: 'mention-list', state: withMentions, steps: calledFor('Привет, @') },
  { name: 'mention-list-dark', state: withMentions, theme: 'dark', steps: calledFor('Привет, @') },
  { name: 'mention-list-min-size', state: group({ people: longCrowd(ALICE) }), size: [720, 480], steps: calledFor('@') },
  { name: 'mention-list-named', state: withMentions, steps: calledFor('Привет, @бо') },
  { name: 'mention-list-all', state: withMentions, steps: calledFor('Привет, @вс') },
  { name: 'mention-picked', state: withMentions, steps: [...calledFor('Привет, @бо'), click('mention-option')] },
  { name: 'mention-list-two', steps: [openChat(0), type('composer-input', 'Привет, @'), pause(200)] },
  { name: 'mention-missed', state: withMissed, steps: [openChat(0), `await t.wait('missed-calls')`] },
  { name: 'mention-missed-dark', state: withMissed, theme: 'dark', steps: [openChat(0), `await t.wait('missed-calls')`] },
  { name: 'mention-missed-shown', state: withMissed, steps: [openChat(0), `await t.wait('missed-calls')`, click('missed-calls-show'), pause(1200)] },
  { name: 'chat-list-quiet', state: withQuiet },
  { name: 'chat-list-quiet-dark', state: withQuiet, theme: 'dark' },
  { name: 'chat-list-quiet-active', state: withQuiet, steps: [openChat(3)] },
  { name: 'chat-notify-group', state: withMentions, steps: chatNotify(0) },
  { name: 'chat-notify-two', steps: chatNotify(0) },
  { name: 'chat-notify-refused', state: (s) => (withMentions(s), (s.fail['chats.notify'] = 'Выбор не сохранён: запись не прошла')), steps: [...chatNotify(0), click('notify-option', 1)] },
  // С 0.14.0: темы «Манул» и «Буся», список тем в меню, стикеры с Бусей
  { name: 'menu-themes', steps: [menu, click('theme-button')] },
  { name: 'menu-themes-busya', steps: [...busya, menu, click('theme-button')] },
  { name: 'chat-alice-manul', steps: [...manul, openChat(0)] },
  { name: 'chat-alice-busya', steps: [...busya, openChat(0)] },
  { name: 'chat-emoji-busya', steps: [...busya, openChat(0), click('emoji-button')] },
  { name: 'sticker-panel-busya', steps: [openChat(0), click('emoji-button'), click('panel-section', 1), click('sticker-tab', 1), drawn] },
  { name: 'sticker-feed-manul', state: withStickers, steps: [...manul, openChat(0), drawn] },
  { name: 'devices-busya', steps: [...busya, ...settings('devices')] },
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
  { name: 'key-device-behind', state: (s) => (s.devices.devices[1].chats = deviceChats('active', 'waiting')), steps: [...settings('devices')] },
  // Группы: список, лента, приглашение, сведения и всё, что делает тот, кто группу ведёт
  { name: 'groupchat-list', state: group() },
  { name: 'groupchat-list-event', state: (s) => (group()(s), (s.chats[0].last = last('', NOON - 5 * MIN, false, { author: ALICE, event: { kind: 'added', who: ZOYA, title: null } }))) },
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
  { name: 'groupchat-remove', state: group(), steps: [openChat(0), drawn, messageMenu(6), click('menu-remove')] },
  { name: 'groupchat-remove-alone', state: group({ people: [member(ME, 'Владимир', { me: true, admin: true })] }), steps: [openChat(0), drawn, messageMenu(6), click('menu-remove')] },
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
  { name: 'groupchat-left-dark', theme: 'dark', state: group({}, { state: 'left' }), steps: [openChat(0), drawn] },
  { name: 'groupchat-left-min-size', size: [720, 480], state: group({}, { state: 'left' }), steps: [openChat(0), drawn] },
  { name: 'groupchat-erase', state: group({}, { state: 'left' }), steps: [openChat(0), click('left-erase'), `await t.wait('group-erase-question')`] },
  { name: 'groupchat-erase-dark', theme: 'dark', state: group({}, { state: 'left' }), steps: [openChat(0), click('left-erase'), `await t.wait('group-erase-question')`] },
  { name: 'groupchat-erase-refused', state: (s) => (group({}, { state: 'removed' })(s), (s.fail['groups.erase'] = 'Группу не удалось удалить')), steps: [...groupInfo, click('group-erase'), click('group-erase-confirm'), `await t.wait('group-erase-error')`] },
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
  { name: 'groupchat-names-long', state: group({ title: LONG, people: longCrowd(ALICE) }), steps: [openChat(0), drawn, feedTop] },
  { name: 'groupchat-names-long-info', state: led({ title: LONG, people: longCrowd(ME) }), steps: [...groupInfo] },
  { name: 'groupchat-devices', state: (s) => (s.devices.devices[4].chats = [...deviceChats('revoked'), { id: 'g1', group: true, peer: null, name: 'Дача в субботу', state: 'revoking' }, { id: 'g2', group: true, peer: null, name: 'Соседи', state: 'revoked' }]), steps: [...settings('devices'), `t.q('device-groups').scrollIntoView({ block: 'center' })`] },
  // Вкладки над списком чатов: готовые и свои
  { name: 'tabs-own', state: withTabs },
  { name: 'tabs-own-dark', state: withTabs, theme: 'dark', steps: [tabById('personal')] },
  { name: 'tabs-own-min-size', size: [720, 480], state: withTabs, steps: [tabById(WORK)] },
  { name: 'tabs-groups', state: withTabs, steps: [tabById('groups')] },
  { name: 'tabs-groups-empty', steps: [tabById('groups')] },
  { name: 'tabs-work', state: withTabs, steps: [tabById(WORK)] },
  { name: 'tabs-fresh', state: withTabs, steps: [tabById(FRESH)] },
  { name: 'tabs-fresh-empty', state: (s) => (withTabs(s), s.chats.forEach((chat) => (chat.unread = 0))), steps: [tabById(FRESH)] },
  { name: 'tabs-hidden', state: (s) => (withTabs(s), (s.tabs.hidden = ['personal'])) },
  { name: 'tabs-menu', state: withTabs, steps: tabMenu(1) },
  { name: 'tabs-menu-ready', state: withTabs, steps: tabMenu(2) },
  { name: 'tabs-menu-remove', state: withTabs, steps: [...tabMenu(1), click('tab-menu-remove')] },
  { name: 'tabs-menu-refused', state: (s) => (withTabs(s), (s.fail['tabs.arrange'] = 'Вкладки не записаны')), steps: [...tabMenu(2), click('tab-menu-hide'), `await t.wait('tab-menu-error')`] },
  { name: 'tabs-menu-removed', state: withTabs, steps: [...tabMenu(1), click('tab-menu-remove'), click('tab-remove-confirm')] },
  { name: 'tabs-menu-remove-refused', state: (s) => (withTabs(s), (s.fail['tabs.remove'] = 'Такой вкладки нет')), steps: [...tabMenu(1), click('tab-menu-remove'), click('tab-remove-confirm'), `await t.wait('tab-remove-error')`] },
  { name: 'tabs-new', steps: [click('tab-new'), `await t.wait('tab-editor')`] },
  { name: 'tabs-new-dark', theme: 'dark', steps: [click('tab-new'), `await t.wait('tab-editor')`] },
  { name: 'tabs-new-filled', steps: [click('tab-new'), type('tab-name', 'Семья'), click('tab-chat', 1), click('tab-unread')] },
  { name: 'tabs-new-request', steps: [click('tab-new'), type('tab-name', 'Семья'), click('tab-chat', 1), click('tab-save')] },
  { name: 'tabs-new-refused', state: (s) => (s.fail['tabs.save'] = 'Вкладка с таким именем уже есть'), steps: [click('tab-new'), type('tab-name', 'Семья'), click('tab-chat', 1), click('tab-save'), `await t.wait('dialog-error')`] },
  { name: 'tabs-edit', state: withTabs, steps: [...tabMenu(1), click('tab-menu-edit'), `await t.wait('tab-editor')`] },
  { name: 'tabs-edit-remove', state: withTabs, theme: 'dark', steps: [...tabMenu(1), click('tab-menu-edit'), click('tab-remove'), `await t.wait('tab-remove-question')`] },
  // Во вкладке ничего не выбрано — она пустая. Чат из вкладки убирают меню чата: сразу или, если вкладка последняя, спросив
  { name: 'tabs-empty', state: (s) => (withTabs(s), (s.tabs.tabs[0].chats = [])), steps: [tabById(WORK)] },
  { name: 'tabs-untab', state: withTabs, steps: [tabById(WORK), ...chatMenu(0)] },
  { name: 'tabs-untab-last', state: withTabs, steps: [tabById(WORK), ...chatMenu(0), click('chat-menu-untab'), `await t.wait('tab-part-question')`] },
  { name: 'tabs-untab-opens', state: (s) => (withTabs(s), Object.assign(s.tabs.tabs[0], { chats: ['pc2'], unread: true })), theme: 'dark', steps: [tabById(WORK), ...chatMenu(0), click('chat-menu-untab'), `await t.wait('tab-part-question')`] },
  { name: 'tabs-untab-request', state: (s) => (withTabs(s), (s.tabs.tabs[1] = customTab(FRESH, 'Семья', { groups: true, chats: ['pc2'] }))), steps: [tabById(WORK), ...chatMenu(0), click('chat-menu-untab')] },
  { name: 'tabs-untab-flag', state: (s) => (withTabs(s), (s.tabs.tabs[0].groups = true)), steps: [tabById(WORK), ...chatMenu(0)] },
  { name: 'tabs-list', state: withTabs, steps: tabList },
  { name: 'tabs-list-min-size', size: [720, 480], state: withTabs, steps: tabList },
  { name: 'tabs-list-move', state: withTabs, steps: [...tabList, click('tab-list-down')] },
  { name: 'tabs-of-chat', state: withTabs, steps: chatTabs(2) },
  { name: 'tabs-of-chat-pick', state: withTabs, steps: [...chatTabs(2), click('chat-tab-pick'), click('chat-tabs-done')] },
  { name: 'tabs-of-chat-none', steps: chatTabs(0) },
  // Меню чата и закреплённые
  { name: 'chat-menu', steps: chatMenu(1) },
  { name: 'chat-menu-dark', theme: 'dark', steps: chatMenu(1) },
  { name: 'chat-menu-group', state: group(), steps: chatMenu(0) },
  // Под «Уведомления…» написано, что выбрано у этого чата
  { name: 'chat-menu-mentions-only', state: withQuiet, steps: chatMenu(1) },
  { name: 'chat-menu-min', size: [720, 480], state: withQuiet, steps: chatMenu(5) },
  { name: 'chat-menu-waiting', steps: chatMenu(4) },
  { name: 'chat-menu-pin', steps: [...chatMenu(1), click('chat-menu-pin')] },
  { name: 'chat-menu-pin-refused', state: (s) => (s.fail['chats.pin'] = 'Чат не закреплён: запись не прошла'), steps: [...chatMenu(1), click('chat-menu-pin'), `await t.wait('chat-menu-error')`] },
  { name: 'chat-menu-read', steps: [...chatMenu(1), click('chat-menu-read')] },
  { name: 'chat-menu-left', state: group({}, { state: 'left' }), steps: chatMenu(0) },
  { name: 'chat-menu-erase', twin: 'groupchat-erase', state: group({}, { state: 'left' }), steps: [...chatMenu(0), click('chat-menu-erase'), `await t.wait('group-erase-question')`] },
  { name: 'chat-menu-leave', twin: 'groupchat-info-leave', state: group(), steps: [...chatMenu(0), click('chat-menu-leave')] },
  { name: 'chat-pinned', state: (s) => (s.chats[0].pinned = NOON - DAY) },
  {
    name: 'chat-list-kinds',
    state: (s) => {
      s.chats[0].last = last('', NOON - MIN, true, { voice: true })
      s.chats[1].last = last('', NOON - HOUR, false, { file: 'Смета на ремонт.pdf' })
      s.chats[2].last = last('вот смета', NOON - 2 * HOUR, false, { file: 'Смета.pdf' })
    }
  },
  // Собеседник: на связи ли он, его состояние, строка о себе, аватарка
  { name: 'presence-busy', state: (s) => (s.chats[0].peerProfile = about({ online: true, state: 'busy' })), steps: [openChat(0)] },
  { name: 'presence-dnd', state: (s) => (s.chats[0].peerProfile = about({ online: true, state: 'dnd' })), steps: [openChat(0)] },
  { name: 'presence-away', state: (s) => (s.chats[0].peerProfile = about({ online: true, state: 'away' })), steps: [openChat(0)] },
  { name: 'presence-long-ago', state: (s) => (s.chats[0].peerProfile = about({ seenBucket: 'long' })), steps: [openChat(0)] },
  { name: 'contact-about', steps: [openChat(0), click('chat-info')] },
  { name: 'contact-about-dark', theme: 'dark', steps: [openChat(0), click('chat-info')] },
  { name: 'avatar-cropped', state: (s) => (s.chats[0].peerProfile = about({ avatar: avatar(640, 200, { x: 400, y: 0, side: 200 }), online: true })), steps: [openChat(0), click('chat-info')] },
  // Чат «Сохранённые»: список, лента, карточки
  { name: 'saved-first', steps: [click('saved-row'), `await t.wait('chat')`] },
  { name: 'saved-first-refused', state: (s) => (s.fail['saved.open'] = 'Чат не записан: диск переполнен'), steps: [click('saved-row'), `await t.wait('saved-error')`] },
  { name: 'saved-feed', state: withSaved, steps: [openChat(0), drawn] },
  { name: 'saved-feed-top', state: withSaved, steps: [openChat(0), drawn, feedTop] },
  { name: 'saved-feed-middle', state: withSaved, steps: [openChat(0), drawn, lookTo('card-remind')] },
  { name: 'saved-feed-dark', state: withSaved, theme: 'dark', steps: [openChat(0), drawn] },
  { name: 'saved-feed-dark-middle', state: withSaved, theme: 'dark', steps: [openChat(0), drawn, lookTo('card-todo')] },
  { name: 'saved-feed-manul', state: withSaved, steps: [...manul, openChat(0), drawn] },
  { name: 'saved-feed-busya', state: withSaved, steps: [...busya, openChat(0), drawn] },
  { name: 'saved-feed-min-size', size: [720, 480], state: withSaved, steps: [openChat(0), drawn] },
  { name: 'saved-waiting', state: (s) => (withSaved(s), Object.assign(s.chats[0], { state: 'waiting', last: null }), (s.feeds.s1 = [])), steps: [openChat(0)] },
  { name: 'saved-menu', state: withSaved, steps: chatMenu(0) },
  { name: 'saved-message-menu', state: withSaved, steps: [openChat(0), drawn, feedTop, messageMenu(0)] },
  { name: 'saved-todo-menu', state: withSaved, steps: [openChat(0), drawn, messageMenu(4)] },
  { name: 'saved-todo-remove', state: withSaved, steps: [openChat(0), drawn, messageMenu(4), click('menu-remove')] },
  { name: 'saved-todo-tick', state: withSaved, steps: [openChat(0), click('todo-item', 1)] },
  { name: 'saved-todo-refused', state: (s) => (withSaved(s), (s.fail['saved.tick'] = 'Отметка не записана')), steps: [openChat(0), drawn, click('todo-item', 1), `await t.wait('card-error')`, lookTo('card-error')] },
  { name: 'saved-new-menu', state: withSaved, steps: [openChat(0), click('card-new'), `await t.wait('card-menu')`] },
  { name: 'saved-todo-form', state: withSaved, steps: newCard('todo') },
  { name: 'saved-todo-form-dark', state: withSaved, theme: 'dark', steps: newCard('todo') },
  { name: 'saved-todo-form-filled', state: withSaved, steps: [...newCard('todo'), type('todo-title', 'Покупки'), type('todo-line', 'молоко'), type('todo-line', 'хлеб', 1)] },
  { name: 'saved-todo-form-request', state: withSaved, steps: [...newCard('todo'), type('todo-title', 'Покупки'), type('todo-line', 'молоко'), click('card-save')] },
  { name: 'saved-todo-edit', state: withSaved, steps: [openChat(0), messageMenu(4), click('menu-edit'), `await t.wait('card-form')`] },
  { name: 'saved-todo-edit-request', state: withSaved, steps: [openChat(0), messageMenu(4), click('menu-edit'), `await t.wait('card-form')`, type('todo-title', 'Покупки на среду'), click('card-save')] },
  { name: 'saved-remind-form', state: withSaved, steps: [noon, ...newCard('remind')] },
  { name: 'saved-remind-form-dark', state: withSaved, theme: 'dark', steps: [noon, ...newCard('remind')] },
  { name: 'saved-remind-form-refused', state: (s) => (withSaved(s), (s.fail['saved.add'] = 'Это время уже прошло')), steps: [noon, ...newCard('remind'), type('remind-text', 'Полить цветы'), click('remind-quick'), click('card-save'), `await t.wait('dialog-error')`] },
  { name: 'saved-remind-edit', state: withSaved, steps: [openChat(0), messageMenu(8), click('menu-edit'), `await t.wait('card-form')`] },
  { name: 'saved-remind-done', state: withSaved, steps: [openChat(0), click('remind-done')] },
  { name: 'saved-remind-snooze', state: withSaved, steps: [openChat(0), drawn, lookTo('remind-snooze'), click('remind-snooze'), `await t.wait('snooze-menu')`] },
  { name: 'saved-remind-snooze-request', state: withSaved, steps: [openChat(0), click('remind-snooze'), `await t.wait('snooze-menu')`, click('snooze-1h')] },
  // Пароли: их открывает код-пароль
  { name: 'saved-secret-no-passcode', state: withSaved, steps: [openChat(0), click('secret-show'), `await t.wait('secret-no-passcode')`] },
  { name: 'saved-secret-gate', state: savedLocked, steps: gate },
  { name: 'saved-secret-gate-dark', state: savedLocked, theme: 'dark', steps: gate },
  { name: 'saved-secret-gate-wrong', state: (s) => (savedLocked(s), (s.fail['secret.open'] = 'Неверный код-пароль')), steps: [...gate, type('secret-passcode', '1234'), click('secret-open'), `await t.wait('dialog-error')`] },
  { name: 'saved-secret-gate-passed', state: savedLocked, steps: [...gate, type('secret-passcode', '1234'), click('secret-open'), `await t.wait('secret-password')`] },
  { name: 'saved-secret-shown', state: savedOpened, steps: [openChat(0), click('secret-show'), `await t.wait('secret-password')`] },
  { name: 'saved-secret-shown-dark', state: savedOpened, theme: 'dark', steps: [openChat(0), click('secret-show'), `await t.wait('secret-password')`] },
  { name: 'saved-secret-copied', state: savedOpened, steps: [openChat(0), click('secret-copy'), `await t.wait('secret-copied')`] },
  { name: 'saved-secret-form', state: savedOpened, steps: [...newCard('secret'), `await t.wait('secret-title')`, type('secret-title', 'Почта'), type('secret-word', '12345'), click('secret-visible')] },
  // «В сохранённые» из меню сообщения. Строка «Сохранено» уходит сама через 6 секунд: держим её
  { name: 'kept-notice', steps: [openChat(0), holdTimer(6000), messageMenu(0), click('menu-keep'), `await t.wait('kept-notice')`] },
  { name: 'kept-notice-dark', theme: 'dark', steps: [openChat(0), holdTimer(6000), messageMenu(0), click('menu-keep'), `await t.wait('kept-notice')`] },
  { name: 'kept-open', state: withSaved, steps: [openChat(1), holdTimer(6000), messageMenu(0), click('menu-keep'), `await t.wait('kept-notice')`, click('kept-open'), drawn] },
  // Сработавшие напоминания: полоса над любым чатом
  { name: 'reminders-one', state: reminded(1), steps: [openChat(1)] },
  { name: 'reminders-many', state: reminded(5), steps: [openChat(1)] },
  { name: 'reminders-many-dark', state: reminded(5), theme: 'dark', steps: [openChat(1)] },
  { name: 'reminders-min-size', size: [720, 480], state: reminded(2) },
  { name: 'reminders-arrive', state: withSaved, steps: [openChat(1), tell({ event: 'reminders', data: { due: [dueOf(5, 'Таблетка коту')], next: null } }), `await t.wait('reminder')`] },
  { name: 'reminders-snooze', state: reminded(2), steps: [click('reminder-snooze'), `await t.wait('snooze-menu')`] },
  { name: 'reminders-done', state: reminded(2), steps: [click('reminder-done')] },
  // Метка reminder-open есть и у кнопки «Мои устройства» над списком чатов: она первая
  { name: 'reminders-open', state: reminded(1), steps: [openChat(1), click('reminder-open', 1), `await t.wait('card-remind')`, drawn] },
  { name: 'reminders-from-notice', state: withSaved, steps: [tell({ event: 'remind', data: { id: 's1', pos: 8 } }), `await t.wait('card-remind')`, drawn] },
  // Прочитано ли своё
  { name: 'readers-feed', state: withReaders, steps: [openChat(0)] },
  { name: 'readers-message-menu', state: withReaders, steps: [openChat(0), messageMenu(1)] },
  { name: 'readers', state: withReaders, steps: readersMenu },
  { name: 'readers-dark', state: withReaders, theme: 'dark', steps: readersMenu },
  { name: 'readers-refused', state: (s) => (withReaders(s), (s.fail['feed.readers'] = 'Сообщения на этом месте уже нет')), steps: [openChat(0), messageMenu(1), click('menu-readers'), `await t.wait('readers')`] },
  { name: 'read-in-pair', steps: [openChat(0), drawn, messageMenu(4)] },
  // Что шлют пункты меню сообщения
  { name: 'reaction-request', state: withNotes, steps: [...notes, messageMenu(0), click('menu-reaction', 1)] },
  { name: 'remove-request', state: withNotes, steps: [...notes, messageMenu(1), click('menu-remove'), click('remove-others')] },
  { name: 'edit-request', state: withNotes, steps: [...notes, messageMenu(1), click('menu-edit'), type('composer-input', 'В семь, у входа'), click('composer-send')] },
  { name: 'message-copied', steps: [openChat(0), messageMenu(0), click('menu-copy')] },
  { name: 'quote-jump', state: withNotes, steps: [...notes, click('message-quote')] },
  // Картинка: меню, копия, сохранение
  { name: 'picture-message-menu', state: withNotes, steps: [...notes, messageMenu(3)] },
  { name: 'picture-message-save', state: withNotes, steps: [...notes, messageMenu(3), click('menu-save-picture'), pause(300)] },
  { name: 'picture-message-copy', state: withNotes, steps: [...notes, messageMenu(3), click('menu-copy-picture'), pause(500)] },
  {
    name: 'picture-view-menu',
    state: withNotes,
    steps: [
      ...notes,
      `t.q('message-picture').querySelector('img').click()`,
      `{
        const img = t.q('lightbox').querySelector('img')
        const box = img.getBoundingClientRect()
        img.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 60, clientY: box.top + 60 }))
        await t.wait('picture-menu')
      }`
    ]
  },
  { name: 'picture-view-refused', state: (s) => (withNotes(s), (s.fail['files.savePicture'] = 'Картинку не удалось записать')), steps: [...notes, `t.q('message-picture').querySelector('img').click()`, click('picture-view-save'), `await t.wait('picture-view-note')`] },
  // Файлы и голосовые
  { name: 'files-feed', state: withFiles, steps: [openChat(0)] },
  { name: 'files-feed-top', state: withFiles, steps: [openChat(0), feedTop] },
  { name: 'files-feed-dark', state: withFiles, theme: 'dark', steps: [openChat(0), feedTop] },
  { name: 'files-feed-manul', state: withFiles, steps: [...manul, openChat(0), feedTop] },
  { name: 'files-feed-min-size', size: [720, 480], state: withFiles, steps: [openChat(0)] },
  { name: 'files-progress', state: withFiles, steps: [openChat(0), tell({ event: 'transfer', data: { id: 'c1', pos: 6, done: 350 * MB, total: 700 * MB } })] },
  { name: 'files-open', state: withFiles, steps: [openChat(0), feedTop, click('file-open')] },
  { name: 'files-show', state: withFiles, steps: [openChat(0), feedTop, click('file-show')] },
  { name: 'files-save', state: withFiles, steps: [openChat(0), feedTop, click('file-save')] },
  { name: 'files-save-refused', state: (s) => (withFiles(s), (s.fail['files.save'] = 'Файл не записан: диск переполнен')), steps: [openChat(0), feedTop, click('file-save')] },
  { name: 'files-fetch', state: withFiles, steps: [openChat(0), click('file-fetch')] },
  { name: 'files-stop', state: withFiles, steps: [openChat(0), click('file-stop')] },
  { name: 'files-draft', steps: [openChat(0), pasteFile] },
  { name: 'files-draft-dark', theme: 'dark', steps: [openChat(0), pasteFile, type('composer-input', 'Вот смета')] },
  { name: 'files-send', steps: [openChat(0), pasteFile, type('composer-input', 'Вот смета'), click('composer-send')] },
  {
    name: 'files-drop',
    steps: [
      openChat(0),
      `{
        const data = new DataTransfer()
        data.items.add(new File(['1'], 'Смета.pdf', { type: 'application/pdf' }))
        t.q('feed').dispatchEvent(new DragEvent('dragenter', { dataTransfer: data, bubbles: true, cancelable: true }))
        await t.wait('picture-drop-text')
      }`
    ]
  },
  { name: 'picture-chosen', steps: [openChat(0), chooseFile('picture-input', 320, 200), `await t.wait('picture-draft')`] },
  // Несколько вложений сразу
  { name: 'attach-several', steps: [openChat(0), attachSeveral(MIXED), type('composer-input', 'Фото с объекта и бумаги')] },
  { name: 'attach-several-dark', theme: 'dark', steps: [openChat(0), attachSeveral(MIXED)] },
  { name: 'attach-several-manul', steps: [...manul, openChat(0), attachSeveral(MIXED)] },
  { name: 'attach-several-hover', steps: [openChat(0), attachSeveral(MIXED), { hover: ['attach-draw', 1] }] },
  { name: 'attach-several-min-size', size: [720, 480], steps: [openChat(0), attachSeveral(MANY)] },
  { name: 'attach-several-many', steps: [openChat(0), attachSeveral(MANY)] },
  { name: 'attach-several-refused', steps: [openChat(0), attachSeveral([205, 28, 'Пусто.txt', 'Пустой отчёт с очень длинным именем файла.docx', 'Смета.xlsx'])] },
  { name: 'attach-several-cleared', twin: 'chat-alice', steps: [openChat(0), attachSeveral(MIXED), click('attach-clear')] },
  { name: 'attach-several-one-left', steps: [openChat(0), attachSeveral([205, 28]), click('attach-remove', 0)] },
  {
    name: 'attach-several-drop',
    steps: [
      openChat(0),
      `{
        const data = new DataTransfer()
        for (const name of ['Смета.pdf', 'Договор.pdf', 'План.png']) data.items.add(new File(['1'], name, { type: name.endsWith('png') ? 'image/png' : 'application/pdf' }))
        t.q('feed').dispatchEvent(new DragEvent('dragenter', { dataTransfer: data, bubbles: true, cancelable: true }))
        await t.wait('picture-drop-text')
      }`
    ]
  },
  { name: 'voice-feed', state: withVoice, steps: [openChat(0)] },
  { name: 'voice-feed-dark', state: withVoice, theme: 'dark', steps: [openChat(0)] },
  { name: 'voice-feed-busya', state: withVoice, steps: [...busya, openChat(0)] },
  { name: 'voice-speed', state: withVoice, steps: [openChat(0), click('voice-speed')] },
  { name: 'voice-not-here', state: withVoice, steps: [openChat(0), `t.q('message-voice').querySelector('button').click()`, pause(300)] },
  { name: 'voice-recording', steps: recording },
  { name: 'voice-recording-dark', theme: 'dark', steps: recording },
  { name: 'voice-cancelled', twin: 'chat-alice', steps: [...recording, click('voice-cancel')] },
  { name: 'voice-too-short', steps: [...recording, click('voice-send'), `await t.wait('chat-error')`] },
  { name: 'voice-no-mic', steps: [noMic('NotAllowedError'), openChat(0), click('voice-record'), `await t.wait('chat-error')`] },
  // Рисование
  { name: 'draw-sheet', steps: sheet },
  { name: 'draw-sheet-dark', theme: 'dark', steps: sheet },
  { name: 'draw-sheet-min-size', size: [720, 480], steps: sheet },
  { name: 'draw-strokes', steps: drawing },
  { name: 'draw-eraser', steps: [...drawing, click('draw-eraser'), stroke([0.5, 0.2], [0.5, 0.9])] },
  { name: 'draw-undo', steps: [...drawing, click('draw-undo')] },
  { name: 'draw-fill', steps: [...sheet, click('draw-color', 2), click('draw-fill')] },
  { name: 'draw-asking', steps: [...drawing, click('draw-cancel'), `await t.wait('draw-asking')`] },
  { name: 'draw-done', steps: [...drawing, click('draw-done'), `await t.wait('picture-draft')`] },
  { name: 'draw-on-picture', state: withNotes, steps: [...notes, messageMenu(3), click('menu-draw'), `await t.wait('draw-canvas')`] },
  // Поиск в открытом чате
  { name: 'chat-find', steps: [openChat(1), click('chat-find-open')] },
  { name: 'chat-find-found', steps: findInChat('подлиннее') },
  { name: 'chat-find-found-dark', theme: 'dark', steps: findInChat('подлиннее') },
  { name: 'chat-find-older', steps: [...findInChat('подлиннее'), click('chat-find-older')] },
  { name: 'chat-find-nothing', steps: findInChat('такого нет') },
  { name: 'chat-find-min-size', size: [720, 480], steps: findInChat('подлиннее') },
  // Своё состояние и настройки: разделы, которых раньше не было
  { name: 'menu-presence', steps: [menu, click('menu-presence'), `await t.wait('menu-presence-options')`] },
  { name: 'menu-presence-request', steps: [menu, click('menu-presence'), `await t.wait('menu-presence-options')`, click('menu-presence-option', 2)] },
  { name: 'menu-myself', state: myself, steps: [menu] },
  { name: 'menu-myself-dark', state: myself, theme: 'dark', steps: [menu] },
  { name: 'settings-profile', state: myself, steps: settings('profile') },
  { name: 'settings-profile-dark', state: myself, theme: 'dark', steps: settings('profile') },
  { name: 'settings-profile-min-size', size: [720, 480], state: myself, steps: settings('profile') },
  { name: 'settings-profile-bottom', state: (s) => Object.assign(s.profile, { showSeen: false, showReads: false }), steps: [...settings('profile'), `t.q('reads-switch').scrollIntoView()`] },
  { name: 'settings-about', steps: [...settings('profile'), type('about-input', 'Делаю Кота'), click('about-submit')] },
  { name: 'settings-reads', steps: [...settings('profile'), click('reads-switch'), `t.q('reads-switch').scrollIntoView()`] },
  { name: 'settings-reads-refused', state: (s) => (s.fail['profile.update'] = 'Профиль не записан'), steps: [...settings('profile'), click('reads-switch'), `await t.wait('dialog-error')`, `t.q('dialog-error').scrollIntoView()`] },
  { name: 'settings-avatar', steps: [...settings('profile'), chooseFile('avatar-file', 600, 400), `await t.wait('avatar-stage')`] },
  { name: 'settings-avatar-save', steps: [...settings('profile'), chooseFile('avatar-file', 600, 400), `await t.wait('avatar-stage')`, pause(300), click('avatar-save'), pause(300)] },
  { name: 'settings-avatar-clear', state: myself, steps: [...settings('profile'), click('avatar-clear')] },
  { name: 'settings-look', steps: settings('look') },
  { name: 'settings-look-dark', theme: 'dark', steps: settings('look') },
  { name: 'settings-look-min-size', size: [720, 480], steps: settings('look') },
  { name: 'settings-wallpaper', steps: [openChat(0), ...settings('look'), click('wallpaper', 2), click('dialog-close')] },
  { name: 'settings-wallpaper-own', steps: [openChat(0), ...settings('look'), chooseFile('wallpaper-file', 800, 600), pause(500), click('dialog-close')] },
  { name: 'settings-calls', steps: [micList([...MICS, ...CAMERAS]), ...settings('calls')] },
  { name: 'settings-calls-none', steps: [micList([]), ...settings('calls')] },
  { name: 'settings-sounds', steps: settings('sounds') },
  { name: 'settings-sounds-dark', theme: 'dark', steps: settings('sounds') },
  { name: 'settings-update', steps: settings('update') },
  { name: 'settings-update-check', steps: [noon, ...settings('update'), click('update-check')] },
  { name: 'settings-update-ready', state: updated(), steps: settings('update') },
  { name: 'settings-update-skip', state: updated(), steps: [...settings('update'), `t.q('update-settings').querySelector('[data-testid="update-skip"]').click()`] },
  { name: 'settings-update-skipped', state: updated({ state: 'skipped' }), steps: settings('update') },
  { name: 'settings-update-unskip', state: updated({ state: 'skipped' }), steps: [...settings('update'), click('update-unskip')] },
  { name: 'settings-update-loading', state: updated({ state: 'loading' }), steps: settings('update') },
  { name: 'settings-update-manual', state: updated({ state: 'manual' }), steps: settings('update') },
  // С версией пришёл новый Electron; или версия уже работает, а ждёт только он (shell)
  { name: 'settings-update-loading-electron', state: updated({ state: 'loading', done: 48 * MB, total: 120 * MB }), steps: settings('update') },
  { name: 'settings-update-loading-shell', state: updated({ state: 'loading', shell: true, done: 48 * MB, total: 120 * MB }), steps: settings('update') },
  { name: 'settings-update-ready-shell', state: updated({ shell: true }), steps: settings('update') },
  { name: 'settings-update-skipped-shell', state: updated({ state: 'skipped', shell: true }), steps: settings('update') },
  { name: 'update-ready-shell', state: updated({ shell: true }) },
  { name: 'settings-passcode-changed', state: lockable, steps: [...settings('passcode'), click('passcode-change'), type('passcode-current', '1234'), type('passcode-new', '12345'), type('passcode-repeat', '12345'), click('passcode-submit')] },
  { name: 'settings-passcode-removed', state: lockable, steps: [...settings('passcode'), click('passcode-remove'), type('passcode-current', '1234'), click('passcode-submit')] },
  { name: 'setup-pairing-cancelled', state: pairing, steps: [click('pair-cancel'), `await t.wait('setup-create')`] },
  { name: 'settings-autolock', state: lockable, steps: [...settings('passcode'), pick('auto-lock', String(5 * MIN))] },
  { name: 'update-skip', state: updated(), steps: [click('update-skip')] },
  { name: 'my-address-qr', steps: [menu, click('my-address-qr'), `await t.wait('qr-show')`] },
  { name: 'my-address-qr-dark', theme: 'dark', steps: [menu, click('my-address-qr'), `await t.wait('qr-show')`] },
  // Помощники в группе, давно молчащий ведущий, выход с передачей
  { name: 'groupchat-helped', state: led({ people: helped(ME) }), steps: [...groupInfo, click('person-open', 1)] },
  { name: 'groupchat-helped-dark', state: led({ people: helped(ME) }), theme: 'dark', steps: [...groupInfo, click('person-open', 1)] },
  { name: 'groupchat-help', state: led(), steps: [...groupInfo, click('person-open', 1), click('person-help')] },
  { name: 'groupchat-help-outdated', state: led({ people: crowd(ME).map((one) => (one.address === ZOYA ? { ...one, ready: false } : one)) }), steps: [...groupInfo, click('person-open', 1), click('person-help')] },
  { name: 'groupchat-help-request', state: led(), steps: [...groupInfo, click('person-open', 1), click('person-help'), click('person-confirm')] },
  { name: 'groupchat-help-remove', state: led({ people: helped(ME) }), steps: [...groupInfo, click('person-open', 1), click('person-help')] },
  { name: 'groupchat-helping', state: helping(), steps: [...groupInfo, click('person-open', 3)] },
  { name: 'groupchat-vacant', state: helping({ vacant: true }), steps: groupInfo },
  { name: 'groupchat-vacant-ask', state: helping({ vacant: true }), steps: [...groupInfo, click('group-takeover')] },
  { name: 'groupchat-vacant-refused', state: (s) => (helping({ vacant: true })(s), (s.fail['groups.takeover'] = 'Тот, кто ведёт группу, недавно был на связи')), steps: [...groupInfo, click('group-takeover'), click('group-takeover-confirm'), `await t.wait('group-takeover-error')`] },
  { name: 'groupchat-leave-to', state: led({ people: helped(ME), successor: BORIS }), steps: [...groupInfo, click('group-leave'), `t.q('group-leave-question').scrollIntoView()`] },
  { name: 'groupchat-leave-nobody', state: led(), steps: [...groupInfo, click('group-leave'), `t.q('group-leave-question').scrollIntoView()`] },
  { name: 'groupchat-leave-request', state: led({ people: helped(ME), successor: BORIS }), steps: [...groupInfo, click('group-leave'), click('group-leave-confirm')] },
  { name: 'groupchat-leaving', state: led({ leaving: true }), steps: [...groupInfo, `t.q('group-leaving').scrollIntoView()`] },
  { name: 'groupchat-stay', state: led({ leaving: true }), steps: [...groupInfo, click('group-stay')] },
  {
    name: 'groupchat-events',
    state: (s) => {
      group()(s)
      s.feeds.g1 = feed([
        happened(ALICE, 'helper', NOON - 90 * MIN, { who: BORIS }),
        happened(ALICE, 'helper', NOON - 80 * MIN, { who: ME }),
        happened(ALICE, 'unhelper', NOON - 70 * MIN, { who: BORIS }),
        happened(ALICE, 'heir', NOON - 60 * MIN, { who: ZOYA }),
        happened(ME, 'took', NOON - 50 * MIN, { who: ZOYA }),
        happened(ME, 'removed', NOON - 40 * MIN, { who: GLEB })
      ])
    },
    steps: [openChat(0)]
  },
  { name: 'groupchat-invite-again', state: ledWithInvites, size: [1000, 900], steps: [...groupInfo, click('invited-again')] },
  { name: 'groupchat-invite-cancel', state: ledWithInvites, size: [1000, 900], steps: [...groupInfo, click('invited-cancel')] },
  { name: 'groupchat-rename-request', state: led(), steps: [...groupInfo, click('group-rename'), type('group-rename-input', 'Дача в воскресенье'), click('group-rename-submit')] },
  { name: 'groupchat-hand-request', state: led(), steps: [...groupInfo, click('person-open', 1), click('person-hand'), click('person-confirm')] },
  // Звонок из группы и показ экрана
  { name: 'room-dialog', state: group(), steps: roomDialog },
  { name: 'room-dialog-dark', state: group(), theme: 'dark', steps: roomDialog },
  { name: 'room-dialog-min-size', size: [720, 480], state: group(), steps: roomDialog },
  { name: 'room-request', state: group(), steps: [silentMic, ...roomDialog, click('room-submit')] },
  { name: 'room-hosting', state: group(), steps: [silentMic, instantLines, ...roomDialog, click('room-submit'), `await t.wait('call-panel')`, callEvent('active', roomCall(true))] },
  { name: 'room-moving', state: group(), steps: [silentMic, openChat(0), callEvent('incoming', roomCall(false)), click('call-accept'), callEvent('active', roomCall(false))] },
  { name: 'screen-picker', steps: screenPicker },
  { name: 'screen-picker-dark', theme: 'dark', steps: screenPicker },
  { name: 'screen-picker-no-windows', state: (s) => (s.sources = s.sources.slice(0, 1)), steps: screenPicker },
  { name: 'screen-sharing', steps: [fakeScreen, ...screenPicker, click('screen-source', 1), `await t.wait('call-sharing')`] },
  { name: 'screen-refused', state: (s) => (s.fail['screen.choose'] = 'Этого окна или экрана больше нет'), steps: [fakeScreen, ...screenPicker, click('screen-source', 1), `await t.wait('call-error')`] },
  // Новогоднее оформление. Анимаций на снимках нет: снег стоит, салюта не видно
  { name: 'newyear-main', day: HOLIDAY },
  { name: 'newyear-main-dark', day: HOLIDAY, theme: 'dark' },
  { name: 'newyear-main-min-size', day: HOLIDAY, size: [720, 480] },
  { name: 'newyear-main-come', day: '2027-01-02T14:00' },
  { name: 'newyear-start', day: HOLIDAY, state: noChats },
  { name: 'newyear-start-min-size', day: HOLIDAY, size: [720, 480], state: noChats },
  { name: 'newyear-chat', day: HOLIDAY, steps: [openChat(0)] },
  { name: 'newyear-chat-dark', day: HOLIDAY, theme: 'dark', steps: [openChat(0)] },
  { name: 'newyear-chat-manul', day: HOLIDAY, steps: [...pickTheme(3), openChat(0)] },
  { name: 'newyear-chat-busya', day: HOLIDAY, steps: [...pickTheme(4), openChat(0)] },
  { name: 'newyear-chat-large', day: HOLIDAY, size: [1600, 900], steps: [openChat(0)] },
  { name: 'newyear-lock', day: HOLIDAY, state: locked },
  { name: 'newyear-lock-dark', day: HOLIDAY, theme: 'dark', state: locked },
  { name: 'newyear-lock-min-size', day: HOLIDAY, size: [720, 480], state: locked },
  { name: 'newyear-setup', day: HOLIDAY, state: firstRun },
  { name: 'newyear-settings', day: HOLIDAY, steps: settings('look') },
  { name: 'newyear-settings-dry', day: HOLIDAY, steps: [openChat(0), ...settings('look'), click('new-year-snow')] },
  { name: 'newyear-settings-off', day: HOLIDAY, steps: [openChat(0), ...settings('look'), click('new-year-switch')] },
  { name: 'newyear-wallpaper', day: HOLIDAY, steps: [openChat(0), ...settings('look'), click('wallpaper', 1), click('dialog-close')] }
]

module.exports = { SCENES, NOW, base }
