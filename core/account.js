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
const base = require('./base')

const { hex, isKey, putName, MAX_NAME } = base

const apply = base.createApply({
  // Чат человека: создан на этом устройстве или принят по приглашению.
  // Остальные устройства по этой записи открывают чат у себя и входят в него по справке
  chat: async (op, { view, device }) => {
    if (!isKey(op.key) || !isKey(op.encryptionKey)) return
    if (!Number.isSafeInteger(op.createdAt) || op.createdAt < 0) return
    if ((await view.get('chat/' + op.key)) !== null) return
    await view.put('chat/' + op.key, { encryptionKey: op.encryptionKey, createdAt: op.createdAt, by: device })
  },

  // Имя устройство даёт себе само
  name: async (op, { view, device }) => {
    if (typeof op.name !== 'string' || op.name.length === 0 || op.name.length > MAX_NAME) return
    await view.put('name/' + device, { name: op.name })
  },

  // Отметка «я в сети». Время ставит само устройство; назад отметка не двигается
  seen: async (op, { view, device }) => {
    if (!Number.isSafeInteger(op.ts) || op.ts < 0) return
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
  }
})

// Открывает личную базу. key = null создаёт новую. Параметры — как у openBase (core/base.js)
const openAccount = (store, opts = {}) => base.openBase(store, { ...opts, apply })

const ops = {
  ...base.ops,
  chat: ({ key, encryptionKey, createdAt }) => ({ type: 'chat', key: hex(key), encryptionKey: hex(encryptionKey), createdAt }),
  name: (name) => ({ type: 'name', name }),
  seen: (ts) => ({ type: 'seen', ts }),
  // name = '' снимает имя
  profile: (name, ts) => ({ type: 'profile', name, ts }),
  contact: (identityPublicKey, name, ts) => ({ type: 'contact', identity: hex(identityPublicKey), name, ts })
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
  return {
    // Записана ли в базе сама личность: до этого устройству входить рано
    ready: (await base.members(account)).length > 0,
    devices: await base.devices(account),
    chats: await base.readAll(account, 'chat'),
    names,
    seen,
    // Как человек называет себя: { name, ts } или null, если имя ни разу не задавали
    profile: profile === null ? null : profile.value,
    contacts
  }
}

module.exports = { openAccount, join: base.join, ops, read, deviceState: base.deviceState, MAX_NAME }
