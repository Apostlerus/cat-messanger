// Стенд сверки окна: подставное ядро — что окно получает в ответ на каждый свой запрос.
// Отвечает и за ядро, и за главный процесс: окну всё равно, кто из них ответил. Electron здесь не нужен: каналы
// к этим ответам подключает shoot.js, а данные задают сцены (scenes.js).
//
// Типы ответов взяты из кода окна, и check.js сверяет с ними каждую строку таблиц: появилась в окне новая команда
// или новое поле — проверка скажет об этом раньше, чем на стенд понадобится положиться.
// Настоящих диска, буфера обмена, микрофона, камеры и экрана ответы не касаются
const zlib = require('zlib')

/**
 * @import { AppInfo, OfferedFile } from '../../renderer/src/shared/api'
 * @import { ChatInfo } from '../../renderer/src/entities/chat/model/types'
 * @import { TabLayout } from '../../renderer/src/entities/chat/model/tabs'
 * @import { CallInfo, GoingCall, Reach, RoomReach, ScreenSource } from '../../renderer/src/entities/call/model/types'
 * @import { DeviceList } from '../../renderer/src/entities/device/model/types'
 * @import { LockSettings, SetupState } from '../../renderer/src/entities/identity/model/types'
 * @import { DueReminder, FeedEntry, FeedPage, FoundPage, MessageReader } from '../../renderer/src/entities/message/model/types'
 * @import { SecretState } from '../../renderer/src/entities/message/api/savedApi'
 * @import { GuestsState } from '../../renderer/src/entities/guest/model/types'
 * @import { Profile } from '../../renderer/src/entities/viewer/model/types'
 * @import { UpdateInfo } from '../../renderer/src/features/apply-update/model/types'
 */

/**
 * Состояние подставного ядра: своё у каждого окна каждой сцены. Начальное даёт base() в scenes.js, сцена его правит.
 *
 * @typedef {object} State
 * @property {AppInfo} info
 * @property {'ru' | 'en'} language  язык окна
 * @property {number} shift  на сколько миллисекунд часы страницы не совпадают с настоящими: сцена живёт в свой день
 * @property {SetupState} setup
 * @property {boolean} hang  главный процесс не отвечает: окно остаётся на экране запуска
 * @property {Profile} profile
 * @property {number} peers
 * @property {ChatInfo[]} chats
 * @property {TabLayout} tabs
 * @property {Record<string, FeedEntry[]>} feeds  ленты по id чата
 * @property {ChatInfo} saved  чат «Сохранённые», который ядро заведёт, когда его откроют впервые
 * @property {DueReminder[]} due  сработавшие напоминания
 * @property {import('../../renderer/src/entities/message').OwnPicture[]} gifs  свои гифки, новые первыми
 * @property {import('../../renderer/src/entities/message').OwnPicture[]} stickers  свои стикеры, новые первыми
 * @property {string | null} known  id своего стикера, который и есть нажатый в переписке; null — такого у себя нет
 * @property {MessageReader[]} readers  кто прочитал сообщение
 * @property {FoundPage} found  что нашёл поиск по переписке
 * @property {string} invite
 * @property {boolean} existing  чат с этим человеком уже был
 * @property {GuestsState} guests  приглашение в Kot и просьбы о чате
 * @property {boolean} asked  вставили приглашение в Kot: о чате пока только попросили
 * @property {string} pairRequest
 * @property {string} attestResponse
 * @property {DeviceList} devices
 * @property {CallInfo | null} call  звонок, который уже идёт, когда окно открылось
 * @property {GoingCall[]} going  групповые звонки, которые идут без нас
 * @property {Reach[]} reach  кого можно позвать в свой звонок
 * @property {RoomReach[]} roomReach  то же в звонок из группы
 * @property {Reach[]} candidates  кого можно позвать в группу
 * @property {ScreenSource[]} sources  что можно показать собеседнику
 * @property {LockSettings} lock
 * @property {SecretState} secrets
 * @property {{ password: string, note: string }} secret  пароль под карточкой
 * @property {UpdateInfo} update
 * @property {import('../../renderer/src/shared/api').PageInfo | null} page  что нашлось на странице по ссылке; null — ничего
 * @property {boolean} banners  включены ли уведомления системы о сообщениях
 * @property {{ path: string } | null} savedTo  куда человек сохранил файл; null — передумал
 * @property {OfferedFile} offered  ярлык выбранного файла
 * @property {Record<string, string>} fail  какие запросы отклоняются и с каким текстом. У запроса к ядру имя — сама
 *   команда, у остальных — канал и действие: 'setup.create', 'lock.unlock', 'files.save'
 * @property {Record<string, boolean>} slow  на какие запросы ответа ещё нет
 */

// ---------------------------------------------------------------- картинки

const CRC = Array.from({ length: 256 }, (unused, n) => {
  let c = n
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const chunk = (kind, body) => {
  const out = Buffer.alloc(body.length + 12)
  out.writeUInt32BE(body.length, 0)
  out.write(kind, 4, 'latin1')
  body.copy(out, 8)
  let crc = 0xffffffff
  for (const byte of out.subarray(4, body.length + 8)) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8)
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 8)
  return out
}

// Подпись, с которой уходит свой стикер (core/stickertext.js)
const OWN_STICKER = '\u{1F431} Свой стикер'

// Картинка-образец нужного размера: плавный переход цвета, чтобы было видно, как она обрезана
const pictures = new Map()
/** @returns {string} PNG строкой base64 */
function pictureData(width, height) {
  const key = width + 'x' + height
  if (!pictures.has(key)) {
    // Строка точек PNG: байт вида сжатия (0 — без него), дальше красный, зелёный, синий
    const rows = Buffer.alloc(height * (width * 3 + 1))
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * (width * 3 + 1) + 1 + x * 3
        rows[i] = Math.round(90 + (120 * x) / width)
        rows[i + 1] = Math.round(120 + (60 * x) / width)
        rows[i + 2] = Math.round(236 - (150 * y) / height)
      }
    }
    pictures.set(key, png(width, height, 2, rows))
  }
  return pictures.get(key)
}

// Файл PNG строкой base64. kind — вид точки: 2 — три цвета, 6 — ещё и прозрачность
/** @returns {string} */
function png(width, height, kind, rows) {
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, kind, 0, 0, 0], 8)
  const parts = [Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]
  return Buffer.concat(parts).toString('base64')
}

// Стикер-образец: голова кота на прозрачном, чтобы было видно, что фон у него не закрашен
/** @returns {string} PNG строкой base64 */
function stickerData(width, height) {
  const key = 'кот ' + width + 'x' + height
  if (!pictures.has(key)) {
    const rows = Buffer.alloc(height * (width * 4 + 1))
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Место точки в квадрате от -1 до 1
        const u = (2 * x) / width - 1
        const v = (2 * y) / height - 1
        const head = (u / 0.86) ** 2 + ((v - 0.18) / 0.74) ** 2 < 1
        const ear = v > -0.94 && v < -0.1 && Math.abs(Math.abs(u) - 0.56) < (v + 0.94) * 0.42
        const eye = (Math.abs(u) - 0.32) ** 2 + (v - 0.08) ** 2 < 0.012
        const nose = v > 0.3 && v < 0.42 && Math.abs(u) < 0.42 - v
        if (!head && !ear) continue
        const [red, green, blue] = eye || nose ? [40, 34, 30] : head ? [242, 171 - 40 * v, 70] : [214, 138, 52]
        rows.set([red, Math.round(green), blue, 255], y * (width * 4 + 1) + 1 + x * 4)
      }
    }
    pictures.set(key, png(width, height, 6, rows))
  }
  return pictures.get(key)
}

// ---------------------------------------------------------------- ответы

/**
 * Таблица ответов: имя команды -> ответ по состоянию и параметрам. Бросить ошибку — отказать с её текстом
 *
 * @typedef {Record<string, (state: State, params: any) => unknown>} Answers
 */

/** @returns {FeedEntry | undefined} */
const entryAt = (state, { id, pos }) => (state.feeds[id] || []).find((entry) => entry.pos === pos)

// Звонок, каким ядро отдаёт его в ответ на «позвонить»: дальше его ведут события сцены
/** @returns {CallInfo} */
const dialled = (state, more) => ({ id: 'call1', chatId: 'c1', outgoing: true, video: false, stage: 'calling', reason: null, at: Date.now() + state.shift, canGroup: true, group: null, ...state.call, ...more })

// Команды ядра: те же, что главный процесс пропускает из окна (WINDOW_METHODS в electron/methods.js)
/** @satisfies {Answers} */
const RPC = {
  profile: (state) => state.profile,
  'profile.rename': () => null,
  'profile.update': (state, change) => (Object.assign(state.profile, change), state.profile),
  'profile.avatar': (state) => state.profile,
  'profile.avatarClear': (state) => Object.assign(state.profile, { avatar: null }),
  // Отпечаток подставной аватарки — её размер: «320x320»
  'avatar.read': (state, { hash }) => {
    const [width, height] = String(hash).split('x').map(Number)
    return { mime: 'image/png', data: pictureData(width, height) }
  },
  'contacts.rename': () => null,
  peers: (state) => ({ count: state.peers }),

  'chats.list': (state) => state.chats,
  'chats.pin': () => null,
  'chats.notify': () => null,
  'chats.create': (state) => ({ id: 'c2', invite: state.invite, existing: state.existing }),
  'chats.join': (state) => ({ id: state.asked ? null : 'c1', existing: false }),
  'chats.invite': (state) => state.invite,
  'chats.rekey': () => null,

  guests: (state) => state.guests,
  'guests.invite': (state) => state.invite,
  'guests.stop': () => null,
  'guests.accept': () => ({ id: 'c1' }),
  'guests.decline': () => null,
  'guests.cancel': () => null,

  'tabs.list': (state) => state.tabs,
  'tabs.save': (state, { tab }) => String(tab.id === null ? 't0123456789abcdef' : tab.id),
  'tabs.remove': () => null,
  'tabs.arrange': () => null,

  'groups.create': () => ({ id: 'c1' }),
  'groups.reach': (state) => state.candidates,
  'groups.invite': () => null,
  'groups.uninvite': () => null,
  'groups.answer': () => null,
  'groups.remove': () => null,
  'groups.hand': () => null,
  'groups.help': () => null,
  'groups.takeover': () => null,
  'groups.rename': () => null,
  'groups.leave': () => null,
  'groups.stay': () => null,
  'groups.erase': () => null,

  'saved.open': (state) => {
    if (!state.chats.some(({ id }) => id === state.saved.id)) state.chats.unshift(state.saved)
    return { id: state.saved.id }
  },
  'saved.keep': () => null,
  'saved.add': (state) => ({ id: state.saved.id }),
  'saved.edit': () => null,
  'saved.tick': () => null,
  'saved.done': () => null,
  'saved.snooze': () => null,
  'saved.reminders': (state) => ({ due: state.due, next: null }),

  'gifs.list': (state) => state.gifs,
  'gifs.keep': () => null,
  'gifs.add': () => null,
  'gifs.send': () => null,
  'gifs.remove': () => null,

  'stickers.list': (state) => state.stickers,
  'stickers.find': (state) => state.stickers.find((one) => one.id === state.known) ?? null,
  'stickers.keep': () => null,
  'stickers.add': () => null,
  'stickers.send': () => null,
  'stickers.remove': () => null,

  /** @returns {FeedPage} */
  'feed.read': (state, { id, limit, before }) => {
    const all = state.feeds[id] || []
    const upto = before === null || before === undefined ? all : all.filter((entry) => entry.pos < before)
    return { size: all.length, earlier: upto.length > limit, entries: upto.slice(-limit) }
  },
  'feed.seen': () => null,
  'feed.readers': (state) => state.readers,
  'feed.locate': (state, { id, msg }) => {
    const entry = (state.feeds[id] || []).find((one) => one.id === msg)
    return entry === undefined ? null : entry.pos
  },

  // Поиск по всей переписке: найденное задаёт сцена. Поиск в одном чате ищет в его выдуманной ленте
  'search.messages': (state) => state.found,
  'search.chat': (state, { id, query }) => {
    const word = String(query).trim().toLowerCase()
    const positions = (state.feeds[id] || []).filter(({ text }) => text.toLowerCase().includes(word)).map(({ pos }) => pos)
    return { total: positions.length, positions: positions.reverse() }
  },

  'msg.send': () => null,
  'msg.edit': () => null,
  'msg.remove': () => null,
  'msg.react': () => null,
  'picture.send': () => null,
  'picture.read': (state, params) => {
    // Картинка своей коллекции: её записи в ленте «Сохранённых» нет. Гифку стенд рисует неподвижной
    const gif = state.gifs.find((one) => one.chat === params.id && one.pos === params.pos)
    if (gif !== undefined) return { mime: 'image/png', data: pictureData(gif.width, gif.height) }
    const own = state.stickers.find((one) => one.chat === params.id && one.pos === params.pos)
    if (own !== undefined) return { mime: 'image/png', data: stickerData(own.width, own.height) }
    const entry = entryAt(state, params)
    if (!entry || entry.image === null || entry.image.state !== 'ready') return null
    const draw = entry.text === OWN_STICKER ? stickerData : pictureData
    return { mime: 'image/png', data: draw(entry.image.width, entry.image.height) }
  },
  'preview.read': (state, params) => {
    const size = entryAt(state, params)?.preview?.image ?? null
    return size === null ? null : pictureData(size.width, size.height)
  },
  'file.send': () => null,
  'file.sendBytes': () => null,
  'file.fetch': () => null,
  'file.stop': () => null,
  'voice.send': () => null,
  // Записи у стенда нет: окно отвечает «Голосовое ещё не пришло»
  'voice.read': () => null,

  'call.state': (state) => state.call,
  'call.going': (state) => state.going,
  'call.reach': (state) => state.reach,
  'call.roomReach': (state) => state.roomReach,
  'call.start': (state, { id, video }) => dialled(state, { chatId: id, video }),
  'call.accept': (state) => dialled(state, { outgoing: false }),
  'call.gather': (state) => dialled(state, { chatId: null }),
  'call.join': (state) => dialled(state, { outgoing: false }),
  'call.room': (state, { id }) => dialled(state, { chatId: id }),
  'call.end': () => null,
  'call.signal': () => null,

  'devices.list': (state) => state.devices,
  'devices.attest': (state) => state.attestResponse,
  'devices.revoke': () => null,
  'devices.rename': () => null
}

// Дальше — то, за что в приложении отвечает главный процесс (electron/main.js), по каналам electron/preload.js

// Первый запуск
/** @satisfies {Answers} */
const SETUP = {
  state: (state) => state.setup,
  passcode: (state) => (state.setup = { stage: 'choose' }),
  create: (state) => (state.setup = { stage: 'ready' }),
  pair: (state) => (state.setup = { stage: 'pairing', request: state.pairRequest }),
  finish: (state) => (state.setup = { stage: 'ready' }),
  cancel: (state) => (state.setup = { stage: 'choose' })
}

// Код-пароль и блокировка
/** @satisfies {Answers} */
const LOCK = {
  state: (state) => state.lock,
  set: (state) => {
    state.secrets.enabled = true
    return Object.assign(state.lock, { enabled: true })
  },
  change: (state) => state.lock,
  remove: (state) => {
    state.secrets = { enabled: false, until: null }
    return Object.assign(state.lock, { enabled: false })
  },
  autolock: (state, { autoLock }) => Object.assign(state.lock, { autoLock: Number(autoLock) }),
  lock: (state) => state.lock,
  unlock: (state) => (state.setup = { stage: 'ready' }),
  erase: (state) => (state.setup = { stage: 'choose' })
}

// Пароли чата «Сохранённые»
/** @satisfies {Answers} */
const SECRET = {
  state: (state) => state.secrets,
  open: (state) => Object.assign(state.secrets, { until: Date.now() + state.shift + 5 * 60 * 1000 }),
  read: (state) => state.secret,
  copy: () => ({ wipe: 30000 })
}

// Новая версия приложения
/** @satisfies {Answers} */
const UPDATE = {
  state: (state) => state.update,
  check: (state) => state.update,
  skip: (state) => Object.assign(state.update, { state: 'skipped' }),
  unskip: (state) => Object.assign(state.update, { state: 'ready' }),
  restart: () => null,
  // Только у телефона
  fetch: (state) => state.update,
  allow: (state) => state.update
}

// Показ экрана в звонке
/** @satisfies {Answers} */
const SCREEN = {
  sources: (state) => state.sources,
  choose: (state, { id }) => {
    const source = state.sources.find((one) => one.id === id)
    if (source === undefined) throw new Error('Этого окна или экрана больше нет')
    return { name: source.name }
  }
}

// Файлы сообщений: сохранить, открыть, показать в папке
/** @satisfies {Answers} */
const FILES = {
  save: (state) => state.savedTo,
  open: () => ({ opened: true, shown: false }),
  show: () => ({ opened: false, shown: true }),
  savePicture: (state) => state.savedTo,
  copyPicture: () => null
}

// Ссылки в сообщениях: что нашлось на странице. Браузера у стенда нет
/** @satisfies {Answers} */
const LINKS = {
  open: () => null,
  preview: (state) => state.page
}

// Уведомления системы о сообщениях: включены ли
/** @satisfies {Answers} */
const NOTICES = {
  state: (state) => ({ on: state.banners }),
  set: (state, { on }) => ((state.banners = on === true), { on: state.banners })
}

// Запросы без действия: о себе, ярлык выбранного файла и язык
/** @satisfies {Answers} */
const SINGLE = {
  info: (state) => state.info,
  'files-offer': (state) => state.offered,
  language: (state) => ({ now: state.language, choice: 'system' })
}

// Каналы, у запросов которых есть действие. rpc — команды ядра
const CHANNELS = { rpc: RPC, setup: SETUP, lock: LOCK, secret: SECRET, update: UPDATE, screen: SCREEN, files: FILES, links: LINKS, notices: NOTICES }

// Как запрос назван в fail и slow сцены
const nameOf = (channel, action) => (channel === 'rpc' ? action : channel + '.' + action)
const NAMES = Object.entries(CHANNELS).flatMap(([channel, table]) => Object.keys(table).map((action) => nameOf(channel, action)))

// Окно просит то, чего стенд не знает. Отличается от отказа, задуманного сценой: такая сцена не проходит,
// даже если оба окна повели себя одинаково
class Unknown extends Error {}

// Ответ на запрос окна. Отказ — исключение с его текстом
/**
 * @param {State} state
 * @param {keyof typeof CHANNELS} channel
 * @param {string} action
 * @param {any} payload
 */
function answer(state, channel, action, payload) {
  /** @type {Answers} */
  const table = CHANNELS[channel]
  if (!Object.hasOwn(table, action)) throw new Unknown('Неизвестная команда: ' + nameOf(channel, action))
  const refusal = state.fail[nameOf(channel, action)]
  if (refusal) throw new Error(refusal)
  return table[action](state, payload || {})
}

module.exports = { RPC, CHANNELS, SINGLE, NAMES, Unknown, nameOf, answer, pictureData, OWN_STICKER }
