// Модель чата: одна Autobase на чат. Перенесена из пробы (messenger-spike/lib/chat.js).
//
// Личность, устройства, вход по справке, отзыв и правило «голосует каждое устройство»
// лежат в общей части (core/base.js). Здесь то, что есть только у чата: участники и сообщения.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const base = require('./base')
const { t } = require('./lang')

const { hex, unhex, isKey, putName, verifyProof, proofChain } = base

// Длиннее этого сообщение не принимается никем. Проверка стоит в apply, поэтому одинакова у всех
const MAX_TEXT = 16 * 1024

// Картинка в базу чата не попадает: её байты лежат в отдельном журнале (core/pictures.js),
// а в сообщении стоит только ссылка на них. Границы ссылки проверяет apply, поэтому они одинаковы у всех
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif']
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
// Картинка режется на блоки такого размера; последний может быть короче
const IMAGE_BLOCK = 64 * 1024
const MAX_IMAGE_SIDE = 16384

const isCount = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max

// Ссылка на картинку: в каком журнале и в каких его блоках она лежит, и что о ней заявил автор.
//   core                      ключ журнала картинок (hex)
//   blockOffset, blockLength  первый блок и число блоков
//   byteOffset, byteLength    то же в байтах
//   mime, width, height       вид и размеры в точках: окну нужно место под картинку ещё до загрузки
// Возвращает ссылку только с этими полями или null, если она составлена неверно
function imageRef(image) {
  if (image === null || typeof image !== 'object') return null
  const { core, blockOffset, blockLength, byteOffset, byteLength, mime, width, height } = image
  if (!isKey(core)) return null
  if (!isCount(byteLength, 1, MAX_IMAGE_BYTES)) return null
  // Число блоков однозначно следует из размера: лишних блоков ссылка захватить не может
  if (blockLength !== Math.ceil(byteLength / IMAGE_BLOCK)) return null
  if (!isCount(blockOffset, 0, Number.MAX_SAFE_INTEGER) || !isCount(byteOffset, 0, Number.MAX_SAFE_INTEGER)) return null
  if (!IMAGE_TYPES.includes(mime)) return null
  if (!isCount(width, 1, MAX_IMAGE_SIDE) || !isCount(height, 1, MAX_IMAGE_SIDE)) return null
  return { core, blockOffset, blockLength, byteOffset, byteLength, mime, width, height }
}

// Ключ сообщения в виде: номер в общем порядке, с нулями слева, чтобы строки шли по порядку
const msgKey = (n) => 'msg/' + String(n).padStart(10, '0')

// Следующая запись переписки: встаёт в конец общего порядка.
//   node, writer, identity   кто её сделал и в каком журнале она лежит
//   fields                   что в ней: у сообщения text, ts и image, у события группы — event (core/groupbase.js)
async function putEntry(view, { node, writer, identity }, fields) {
  const count = await view.get('meta/count')
  const n = count === null ? 0 : count.value
  // id — постоянное имя сообщения: журнал устройства и номер записи в нём.
  // Номер в общем порядке (ключ) может измениться, а это имя нет
  await view.put(msgKey(n), { id: writer + ':' + node.length, identity, writer, ...fields })
  await view.put('meta/count', n + 1)
}

// Сообщение. Что в него годится, одинаково и для чата, и для группы
async function putMessage(op, { view, node, writer, identity }) {
  if (typeof op.text !== 'string' || op.text.length > MAX_TEXT) return
  // Сообщение с неверной ссылкой на картинку не принимается целиком, даже если текст в порядке
  const image = op.image === undefined ? null : imageRef(op.image)
  if (op.image !== undefined && image === null) return
  // Текст может быть пустым, только если есть картинка
  if (op.text.length === 0 && image === null) return
  if (!Number.isSafeInteger(op.ts) || op.ts < 0) return
  const message = { text: op.text, ts: op.ts }
  if (image !== null) message.image = image
  await putEntry(view, { node, writer, identity }, message)
}

// Вид чата, сверх общих записей (core/base.js):
//   meta/count           сколько сообщений
//   msg/<номер>          { id, identity, writer, text, ts } и image, если в сообщении картинка
//   profile/<личность>   { name, ts } как участник называет себя
const apply = base.createApply({
  'add-member': async (op, { view, identity }) => {
    const me = await view.get('member/' + identity)
    if (me === null || me.value.role !== 'admin') return
    if (!isKey(op.identity)) return
    if ((await view.get('member/' + op.identity)) !== null) return
    await view.put('member/' + op.identity, { role: 'member', devices: 0 })
  },

  // Как участник называет себя. Назвать можно только себя: чьё имя, решает не запись, а её автор.
  // Имя ничего не доказывает — назваться можно как угодно; отличает человека только его личность
  profile: (op, { view, identity }) => putName(view, 'profile/' + identity, op),

  msg: putMessage
})

// Открывает чат. key = null создаёт новый. Параметры — как у openBase (core/base.js)
const openChat = (store, opts = {}) => base.openBase(store, { ...opts, apply })

// С чего началась база чата. Чат переживает смену ключа: для него заводится новая база (core/lineage.js),
// и в её первую запись создатель кладёт сведения о прежних. В виде базы их нет, поэтому вид одинаков
// и у сборок, которые о смене ключа не знают: для них это обычный чат.
//   identity, device, chain   кто создал базу и через кого подключено его устройство
//   after    ключи всех прежних баз чата, какие знал создатель; у первой базы пусто
//   from     последние из них: [{ key, count }], count — сколько в ней было сообщений
//   gone     отозванные устройства, о которых знал создатель: [{ device, identity, logs }]; logs — сколько записей
//            их журналов он видел в прежних базах: { ключ журнала: число }
//   at       когда создана, по часам создателя; у первой базы null
// null — первой записи на этом диске ещё нет; wait — ждать её из сети
async function readOrigin(chat, opts) {
  const op = await base.readFirst(chat, hex(chat.key), opts)
  if (op === null) return null
  const who = op && op.type === 'init' ? verifyProof(op.proof, chat.key) : null
  if (who === null) throw new Error(t('база чата начинается не с записи о создателе'))
  const list = (value) => (Array.isArray(value) ? value : [])
  return {
    ...who,
    chain: proofChain(op.proof),
    after: list(op.after).filter(isKey),
    from: list(op.from).filter((b) => b && isKey(b.key) && isCount(b.count, 0, Number.MAX_SAFE_INTEGER)).map(({ key, count }) => ({ key, count })),
    gone: list(op.gone)
      .filter((d) => d && isKey(d.device) && isKey(d.identity))
      .map(({ device, identity, logs }) => ({
        device,
        identity,
        logs: Object.fromEntries(Object.entries(logs || {}).filter(([key, n]) => isKey(key) && isCount(n, 0, Number.MAX_SAFE_INTEGER)))
      })),
    at: isCount(op.at, 1, Number.MAX_SAFE_INTEGER) ? op.at : null
  }
}

// Сколько в чате сообщений
async function countMessages(chat) {
  const entry = await base.readOne(chat, 'meta/count')
  return entry === null ? 0 : entry.value
}

const ops = {
  ...base.ops,
  // Первая запись базы, которая продолжает прежние (см. readOrigin)
  next: (chat, device, { after, from, gone, at }) => ({ ...base.ops.init(chat, device), after, from, gone, at }),
  addMember: (identityPublicKey) => ({ type: 'add-member', identity: hex(identityPublicKey) }),
  // image — ссылка на картинку (см. imageRef); без картинки поля в записи нет.
  // extra — лишние поля ответа или заметки (core/notes.js). apply их не читает: в вид базы они не попадают
  msg: (text, ts = Date.now(), image = null, extra = null) => {
    const op = { ...extra, type: 'msg', text, ts }
    if (image !== null) op.image = image
    return op
  },
  // ts — когда человек задал это имя (см. putName в core/base.js); name = '' снимает имя
  profile: (name, ts) => ({ type: 'profile', name, ts })
}

// Все сообщения в общем порядке базы. Нужна проверкам; приложение читает ленту (core/feed.js).
// fixed = порядок этого сообщения уже закреплён большинством голосующих и больше не изменится
const messages = (chat) => base.readAll(chat, 'msg')

// Как называют себя участники: [{ key: личность, name, ts }]
const profiles = (chat) => base.readAll(chat, 'profile')

module.exports = {
  openChat,
  putEntry,
  putMessage,
  join: base.join,
  ops,
  readOrigin,
  countMessages,
  messages,
  profiles,
  devices: base.devices,
  members: base.members,
  deviceState: base.deviceState,
  msgKey,
  imageRef,
  hex,
  unhex,
  MAX_TEXT,
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  IMAGE_BLOCK,
  MAX_IMAGE_SIDE
}
