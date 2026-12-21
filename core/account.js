// Личная база человека: то, что его устройства знают сообща.
//
// Это ещё одна Autobase по той же модели, что чат (core/base.js), только участник в ней один —
// сама личность. Устройства входят в неё по справке так же, как в чат, и голосует каждое.
// Собеседникам эта база не выдаётся никогда.
//
// Вид личной базы, сверх общих записей (core/base.js):
//   chat/<ключ чата>        { encryptionKey, createdAt, by }   чаты человека
//   name/<устройство>       { name }                            как устройство себя назвало
//   seen/<устройство>       { ts }                              когда устройство отмечалось в сети
//   profile                 { name, ts }                        как человек называет себя; это видят собеседники
//   contact/<личность>      { name, ts }                        как человек подписал собеседника; это видят только его устройства
//
// Имена человека и подписи меняют с любого своего устройства. Побеждает самая поздняя запись
// по времени ts, а не последняя в общем порядке (см. putName в core/base.js).
//
// «Устройство» в ключах — открытый ключ устройства (hex), а не ключ его журнала.
//
// Смена ключа. Отозванное устройство знает ключ базы и читало бы её дальше, поэтому при отзыве человек
// получает новую базу с новым ключом (core/keyring.js). Она начинается с содержимого прежней и устроена
// строже; в записи meta/init у неё стоит version: 3. Прибавляются записи:
//   gone/<устройство>       { keep }       отозвано до создания этой базы. keep — устройства, которые
//                                          отозванное подключило, а человек подтвердил как свои
//   known/<устройство>      { chain }      своё устройство; chain — через кого оно подключено
//   meta/init               { past }       ключи прежних баз: по ним находят отставшие устройства
// и { chain } в записи об устройстве. Список отозванных у базы не меняется никогда: следующий отзыв —
// это следующая база. На этом держится сравнение двух баз (core/keyring.js).
// Ещё в записи chat/<ключ> бывает { leaked }: какие из отозванных устройств знают ключ этого чата. Чат
// перенесён из базы, которую они читали. По этой отметке меняют ключи чатов (core/lineage.js).
//
// База, в которой ключ не меняли, остаётся прежней, без version: её вид обязан совпадать
// с тем, что строят сборки до 0.4.0. Сборка 0.4.0 писала version: 2, без отметки leaked; такую базу
// нынешняя сборка читает и сразу меняет на новую.
const base = require('./base')

const { hex, unhex, isKey, putName, MAX_NAME } = base

const RENEWED = 3
// Все виды баз, созданных при смене ключа
const VERSIONS = [2, RENEWED]

const isChain = (chain) => Array.isArray(chain) && chain.length > 0 && chain.every(isKey)
const isTime = (ts) => Number.isSafeInteger(ts) && ts >= 0
const isDeviceName = (name) => typeof name === 'string' && name.length > 0 && name.length <= MAX_NAME
const keysOf = (list) => (Array.isArray(list) ? [...new Set(list.filter(isKey))] : [])

// Доверять ли устройству с такой цепочкой справок (см. proofChain в core/base.js).
//   gone    отозванные: Map «устройство -> keep»
//   known   свои неотозванные устройства: Set
// Отозванное устройство лишает доверия всех, кого подключило: справку оно могло выписать уже в руках вора.
// Исключение — те, кого человек при отзыве подтвердил, и те, кого подключили уже они.
// Одной верной справки мало: её выпишет и тот, кто украл фразу личности. Поэтому в цепочке должно
// быть хотя бы одно устройство, которое здесь уже знают
function trusts(chain, gone, known) {
  return !barred(chain, gone) && chain.some((device) => known.has(device))
}

function barred(chain, gone) {
  return chain.some((device, i) => gone.has(device) && !chain.slice(i + 1).some((next) => gone.get(device).includes(next)))
}

// Вид базы: 1 — первая, остальные созданы при смене ключа
const versionOf = (init) => (init !== null && VERSIONS.includes(init.value.version) ? init.value.version : 1)
const renewed = async (view) => versionOf(await view.get('meta/init')) !== 1

// То же по записям вида, для apply
async function admitted(view, chain) {
  const gone = new Map()
  const known = new Set()
  for (const device of chain) {
    const out = await view.get('gone/' + device)
    if (out !== null) gone.set(device, out.value.keep)
    if ((await view.get('known/' + device)) !== null) known.add(device)
  }
  return trusts(chain, gone, known)
}

// Сведения об устройстве, перенесённые из другой базы. То, что устройство уже сообщило о себе само, главнее
async function carry(view, { device, name, seen }) {
  if (isDeviceName(name) && (await view.get('name/' + device)) === null) await view.put('name/' + device, { name })
  if (isTime(seen) && (await view.get('seen/' + device)) === null) await view.put('seen/' + device, { ts: seen })
}

const rules = {
  async init(view, op, { who, chain }) {
    if (!VERSIONS.includes(op.version)) return {}
    for (const d of Array.isArray(op.devices) ? op.devices : []) {
      if (!d || !isKey(d.device)) continue
      await carry(view, d)
      if (Array.isArray(d.keep)) await view.put('gone/' + d.device, { keep: keysOf(d.keep) })
      else await view.put('known/' + d.device, { chain: isChain(d.chain) ? d.chain : null })
    }
    await view.put('known/' + who.device, { chain })
    return { meta: { version: op.version, past: keysOf(op.past) }, device: { chain } }
  },

  async join(view, { who, chain }) {
    if (!(await renewed(view))) return {}
    if (!(await admitted(view, chain))) return null
    await view.put('known/' + who.device, { chain })
    return { chain }
  },

  // После смены ключа отзыв — это новая база, а не запись в прежней
  revokes: async (view) => !(await renewed(view))
}

const apply = base.createApply(
  {
    // Чат человека: создан на этом устройстве или принят по приглашению.
    // Остальные устройства по этой записи открывают чат у себя и входят в него по справке
    chat: async (op, { view, device }) => {
      if (!isKey(op.key) || !isKey(op.encryptionKey)) return
      if (!Number.isSafeInteger(op.createdAt) || op.createdAt < 0) return
      const marked = versionOf(await view.get('meta/init')) === RENEWED
      const leaked = marked ? keysOf(op.leaked) : []
      const old = await view.get('chat/' + op.key)
      if (old !== null) {
        // Чат уже записан. Прибавиться могут только те, кто знает его ключ
        const all = [...new Set([...(old.value.leaked || []), ...leaked])]
        if (marked && all.length > (old.value.leaked || []).length) await view.put('chat/' + op.key, { ...old.value, leaked: all })
        return
      }
      const record = { encryptionKey: op.encryptionKey, createdAt: op.createdAt, by: device }
      if (leaked.length > 0) record.leaked = leaked
      await view.put('chat/' + op.key, record)
    },

    // Имя устройство даёт себе само
    name: async (op, { view, device }) => {
      if (!isDeviceName(op.name)) return
      await view.put('name/' + device, { name: op.name })
    },

    // Отметка «я в сети». Время ставит само устройство; назад отметка не двигается
    seen: async (op, { view, device }) => {
      if (!isTime(op.ts)) return
      const old = await view.get('seen/' + device)
      if (old !== null && old.value.ts >= op.ts) return
      await view.put('seen/' + device, { ts: op.ts })
    },

    // Как человек называет себя. В чаты это имя дописывают его устройства (core/messenger.js)
    profile: (op, { view }) => putName(view, 'profile', op),

    // Подпись собеседника. Себя так подписать нельзя: своё имя — запись profile
    contact: async (op, { view, identity }) => {
      if (!isKey(op.identity) || op.identity === identity) return
      await putName(view, 'contact/' + op.identity, op)
    },

    // Своё устройство, о котором эта база ещё не знает: его подключили к прежней, пока ключ меняли.
    // Бывает только после смены ключа
    known: async (op, { view }) => {
      if (!(await renewed(view)) || !isKey(op.device) || !isChain(op.chain)) return
      if ((await view.get('known/' + op.device)) !== null || (await view.get('gone/' + op.device)) !== null) return
      if (op.chain[op.chain.length - 1] !== op.device || !(await admitted(view, op.chain))) return
      await view.put('known/' + op.device, { chain: op.chain })
      await carry(view, op)
    },

    // Ещё одно устройство, которое подключило отозванное, человек подтвердил как своё. Нужна, когда
    // одно и то же устройство отозвали сразу с двух и видели при этом разные списки
    keep: async (op, { view }) => {
      const gone = isKey(op.device) ? await view.get('gone/' + op.device) : null
      if (gone === null) return
      const keep = new Set(gone.value.keep)
      for (const device of keysOf(op.own)) {
        if ((await view.get('gone/' + device)) === null) keep.add(device)
      }
      if (keep.size > gone.value.keep.length) await view.put('gone/' + op.device, { ...gone.value, keep: [...keep] })
    }
  },
  rules
)

// Открывает личную базу. key = null создаёт новую. Параметры — как у openBase (core/base.js). Готовому виду здесь
// верим: голосуют только свои устройства, а отозванное в новую базу не попадает
const openAccount = (store, opts = {}) => base.openBase(store, { fastForward: true, ...opts, apply })

const ops = {
  ...base.ops,
  // leaked — какие из отозванных устройств знают ключ этого чата; без них поля в записи нет
  chat: ({ key, encryptionKey, createdAt, leaked = [] }) => {
    const op = { type: 'chat', key: hex(key), encryptionKey: hex(encryptionKey), createdAt }
    return leaked.length === 0 ? op : { ...op, leaked }
  },
  name: (name) => ({ type: 'name', name }),
  seen: (ts) => ({ type: 'seen', ts }),
  // name = '' снимает имя
  profile: (name, ts) => ({ type: 'profile', name, ts }),
  contact: (identityPublicKey, name, ts) => ({ type: 'contact', identity: hex(identityPublicKey), name, ts }),
  // Первая запись базы с новым ключом. devices — все устройства прежней: у отозванных есть keep
  renew: (account, device, { devices, past }) => ({ ...base.ops.init(account, device), version: RENEWED, devices, past }),
  known: ({ device, chain, name, seen }) => ({ type: 'known', device, chain, name, seen }),
  keep: (device, own) => ({ type: 'keep', device, own })
}

// Через кого подключены устройства базы, в которой ключ не меняли: в её записях этого нет,
// а из журналов читать долго. Цепочка устройства не меняется, поэтому прочитанная запоминается
const chains = new WeakMap()
async function chainsOf(account, devices) {
  if (!chains.has(account)) chains.set(account, new Map())
  const cache = chains.get(account)
  const fresh = devices.filter((d) => !cache.has(d.key))
  if (fresh.length > 0) for (const [writer, chain] of await base.readChains(account, fresh)) cache.set(writer, chain)
  return cache
}

// Всё содержимое личной базы разом: она маленькая
async function read(account) {
  const names = new Map()
  for (const entry of await base.readAll(account, 'name')) names.set(entry.key, entry.name)
  const seen = new Map()
  for (const entry of await base.readAll(account, 'seen')) seen.set(entry.key, entry.ts)
  const profile = await base.readOne(account, 'profile')
  // Подписи собеседников: личность -> { name, ts }. Снятая подпись остаётся записью с пустым именем
  const contacts = new Map()
  for (const entry of await base.readAll(account, 'contact')) contacts.set(entry.key, { name: entry.name, ts: entry.ts })
  const init = await base.readOne(account, 'meta/init')
  const members = await base.members(account)
  const devices = await base.devices(account)
  const version = versionOf(init)
  return {
    // Записана ли в базе сама личность: до этого устройству входить рано
    ready: members.length > 0,
    identity: members.length === 1 ? members[0].key : null,
    // Меняли ли ключ: 1 — база первая, больше — создана при смене ключа
    version,
    past: version !== 1 ? init.value.past : [],
    devices,
    own: await ownDevices(account, version, devices),
    chats: await base.readAll(account, 'chat'),
    names,
    seen,
    // Как человек называет себя: { name, ts } или null, если имя ни разу не задавали
    profile: profile === null ? null : profile.value,
    contacts
  }
}

// Все устройства человека, какие знает база: Map «устройство -> { state, chain, keep }».
//   state   состояние в этой базе (deviceState в core/base.js) и ещё одно: waiting — ключ сменился,
//           а устройство нового ещё не получило
//   chain   через кого подключено; null — неизвестно
//   keep    у отозванного: какие из подключённых им устройств человек оставил. У остальных null
async function ownDevices(account, version, devices) {
  const out = new Map()
  if (version === 1) {
    const cache = await chainsOf(account, devices)
    for (const d of devices) {
      const state = base.deviceState(devices, d.device)
      const off = state === 'revoking' || state === 'revoked'
      const chain = cache.get(d.key) || (out.has(d.device) ? out.get(d.device).chain : null)
      out.set(d.device, { state, chain, keep: off ? [] : null })
    }
    return out
  }
  for (const { key, chain } of await base.readAll(account, 'known')) {
    const state = base.deviceState(devices, key)
    out.set(key, { state: state === 'absent' ? 'waiting' : state, chain, keep: null })
  }
  for (const { key, keep } of await base.readAll(account, 'gone')) out.set(key, { state: 'revoked', chain: null, keep })
  return out
}

// Отозванные устройства снимка: Map «устройство -> keep»
const goneOf = (snap) => new Map([...snap.own].filter(([, d]) => d.keep !== null).map(([device, d]) => [device, d.keep]))
// Свои неотозванные устройства снимка
const knownOf = (snap) => new Set([...snap.own].filter(([, d]) => d.keep === null).map(([device]) => device))

// Устройство в том виде, в каком его переносят в другую базу
const carried = (snap, device) => ({
  device,
  chain: snap.own.get(device).chain,
  name: snap.names.get(device),
  seen: snap.seen.get(device)
})

const chatOp = (chat, leaked) => ops.chat({ key: unhex(chat.key), encryptionKey: unhex(chat.encryptionKey), createdAt: chat.createdAt, leaked })

// Кто из отозванных gone читал базу снимка snap и потому знает ключи всех чатов в ней. У базы с отметками
// это те, кого отозвали уже после неё; первую и базу сборки 0.4.0 читали все
const readersOf = (snap, gone) => {
  const before = snap.version === RENEWED ? goneOf(snap) : new Map()
  return [...gone].filter((device) => !before.has(device))
}

// С чего начинается база с новым ключом: содержимое прежней (снимок snap), кроме доступа для отозванных.
//   account, device   новая база и это устройство
//   gone              все отозванные: Map «устройство -> { keep, name }»
//   past              ключи прежних баз
function renewal(account, device, snap, { gone, past }) {
  const devices = [...gone].map(([key, { keep, name }]) => ({
    device: key,
    keep,
    name: snap.names.has(key) ? snap.names.get(key) : name,
    seen: snap.seen.get(key)
  }))
  for (const key of knownOf(snap)) if (!gone.has(key)) devices.push(carried(snap, key))
  const readers = readersOf(snap, gone.keys())
  const chats = snap.chats.map((chat) => chatOp(chat, [...new Set([...(chat.leaked || []), ...readers])]))
  const out = [ops.renew(account, device, { devices, past }), ...chats]
  if (snap.profile !== null) out.push(ops.profile(snap.profile.name, snap.profile.ts))
  for (const [identity, { name, ts }] of snap.contacts) out.push(ops.contact(unhex(identity), name, ts))
  return out
}

// Чего из прежней базы (снимок old) нет в новой (снимок now): это записали, пока о новой не знали.
// Имена сравниваются по времени записи, остальное — по наличию
function missing(old, now) {
  const readers = readersOf(old, goneOf(now).keys())
  const there = new Map(now.chats.map((chat) => [chat.key, chat.leaked || []]))
  const out = []
  for (const chat of old.chats) {
    const leaked = [...new Set([...(chat.leaked || []), ...readers])]
    const known = there.get(chat.key)
    if (known === undefined || leaked.some((device) => !known.includes(device))) out.push(chatOp(chat, leaked))
  }
  const newer = (a, b) => a !== null && (b === null || b === undefined || base.nameNewer(a, b))
  if (newer(old.profile, now.profile)) out.push(ops.profile(old.profile.name, old.profile.ts))
  for (const [identity, record] of old.contacts) {
    if (newer(record, now.contacts.get(identity))) out.push(ops.contact(unhex(identity), record.name, record.ts))
  }
  for (const [device, { keep }] of old.own) {
    const there = now.own.get(device)
    if (keep === null) {
      if (there === undefined && old.own.get(device).chain !== null) out.push(ops.known(carried(old, device)))
    } else if (there !== undefined && there.keep !== null) {
      const more = keep.filter((key) => !there.keep.includes(key))
      if (more.length > 0) out.push(ops.keep(device, more))
    }
  }
  return out
}

module.exports = {
  openAccount,
  join: base.join,
  ops,
  read,
  deviceState: base.deviceState,
  trusts,
  barred,
  goneOf,
  knownOf,
  renewal,
  missing,
  RENEWED,
  MAX_NAME
}
