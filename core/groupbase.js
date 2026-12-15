// Модель базы группы: кто в ней состоит, кто её ведёт и что в ней пишут.
//
// Общая часть та же, что у чата на двоих: личность, устройства, вход по справке (core/base.js), сообщения и
// имена (core/chat.js). Отличий три:
//   - голосует одно устройство, создавшее базу. Если бы голосовали все, порядок в группе не закреплялся бы:
//     большинство устройств редко бывает в сети разом (опыт и числа — в docs/decisions.md);
//   - админ в базе один — её создатель. Добавляет, исключает и называет группу только он;
//   - участники в базе только прибавляются. Ушёл человек, отозвали устройство, сменился админ — значит, нужна
//     новая база с новым ключом. Что случилось, записано в прежней, а заводит новую админ (core/groupchat.js).
//
// Вид базы, сверх общих записей:
//   meta/init                  ещё и { version, group }: вид базы и ключ первой базы группы — её имя навсегда
//   meta/title                 { name, ts }                 название группы
//   meta/heir                  { identity }                 кому админ передал группу; следующую базу заведёт он
//   meta/count, msg/<номер>    как в чате. У события вместо text — event: { kind, who?, title? }
//   profile/<личность>         как в чате
//   out/<личность>             { id, reason }               больше не участник: left — вышел сам, removed — исключён
//   gone/<личность>/<устр.>    { keep }                     отозванное устройство участника; keep — кого из подключённых
//                                                           через него человек оставил своими (core/account.js)
//
// События (kind): created, added, removed, left, renamed, heir.
//
// Версия. Незнакомую запись сборка пропускает, и вид базы у неё вышел бы не таким, как у остальных. Поэтому
// всё новое, что меняет вид, требует новой базы с большим номером: базу старше своей сборка не применяет вовсе
// и просит обновиться (newer в readStart).
const base = require('./base')
const chat = require('./chat')
const { barred } = require('./account')

const { putEntry, putMessage, countMessages } = chat
const { hex, isKey, isName, putName, proofChain, verifyProof } = base

const VERSION = 1
// Больше людей в группу не принимается. Опыт: 50 устройств база выдерживает, а у человека их бывает по два
const MAX_PEOPLE = 30

const isTime = (ts) => Number.isSafeInteger(ts) && ts >= 0
const isCount = (n) => Number.isSafeInteger(n) && n >= 0
const keysOf = (list) => (Array.isArray(list) ? [...new Set(list.filter(isKey))] : [])
const listOf = (value) => (Array.isArray(value) ? value : [])

async function readRange(view, prefix) {
  const out = []
  for await (const { key, value } of view.createReadStream({ gte: prefix + '/', lt: prefix + '0' })) {
    out.push({ key: key.slice(prefix.length + 1), value })
  }
  return out
}

// Отозванные устройства человека в этой базе: Map «устройство -> keep»
async function goneOf(view, identity) {
  return new Map((await readRange(view, 'gone/' + identity)).map(({ key, value }) => [key, value.keep]))
}

// Устройство больше не пишет. Голосующее из голосования не убираем: другого нет, а новую базу, где его не будет,
// всё равно заведут
async function mute(view, host, writer, record) {
  if (record.revoked) return
  if (!record.indexer) await host.removeWriter(base.unhex(writer))
  await view.put('device/' + writer, { ...record, revoked: true })
}

const putEvent = (view, ctx, ts, event) => putEntry(view, ctx, { text: '', ts, event })

// Человек больше не участник
async function putOut(view, ctx, target, reason) {
  for (const { key, value } of await readRange(view, 'device')) {
    if (value.identity === target) await mute(view, ctx.host, key, value)
  }
  await view.del('member/' + target)
  await view.put('out/' + target, { id: ctx.writer + ':' + ctx.node.length, reason })
}

const isAdmin = async (view, identity) => {
  const member = await view.get('member/' + identity)
  return member !== null && member.value.role === 'admin'
}

const rules = {
  silent: true,

  async init(view, op, { who, chain, node, writer }) {
    if (op.version !== VERSION || !isName(op.title) || !isTime(op.titled) || !isTime(op.at)) return null
    const first = op.group === undefined
    if (!first && !isKey(op.group)) return null
    const people = keysOf(op.people).filter((key) => key !== who.identity)
    if (people.length >= MAX_PEOPLE) return null
    for (const key of people) await view.put('member/' + key, { role: 'member', devices: 0 })
    for (const d of listOf(op.gone)) {
      if (d && isKey(d.identity) && isKey(d.device)) await view.put('gone/' + d.identity + '/' + d.device, { keep: keysOf(d.keep) })
    }
    await view.put('meta/title', { name: op.title, ts: op.titled })
    if (first) await putEvent(view, { node, writer, identity: who.identity }, op.at, { kind: 'created', title: op.title })
    return { meta: { version: VERSION, group: first ? writer : op.group } }
  },

  // Отозванное устройство и те, кого подключило оно, в базу не входят
  async join(view, { who, chain }) {
    return barred(chain, await goneOf(view, who.identity)) ? null : {}
  },

  // Отзыв в группе — своя запись (gone): она бывает и об устройстве, которое в базу не входило, но ключ знает
  revokes: async () => false
}

const apply = base.createApply(
  {
    'add-member': async (op, { view, node, writer, identity }) => {
      if (!isKey(op.identity) || !isTime(op.ts) || !(await isAdmin(view, identity))) return
      // Ушедший вернётся только в следующую базу: ключ этой сейчас сменят из-за его ухода
      if ((await view.get('member/' + op.identity)) !== null || (await view.get('out/' + op.identity)) !== null) return
      if ((await readRange(view, 'member')).length >= MAX_PEOPLE) return
      await view.put('member/' + op.identity, { role: 'member', devices: 0 })
      // Молча — когда о добавлении уже записано в другой базе группы (core/groupchat.js)
      if (op.quiet !== true) await putEvent(view, { node, writer, identity }, op.ts, { kind: 'added', who: op.identity })
    },

    remove: async (op, { view, host, node, writer, identity }) => {
      if (!isKey(op.identity) || !isTime(op.ts) || op.identity === identity || !(await isAdmin(view, identity))) return
      if ((await view.get('member/' + op.identity)) === null) return
      await putOut(view, { host, node, writer }, op.identity, 'removed')
      await putEvent(view, { node, writer, identity }, op.ts, { kind: 'removed', who: op.identity })
    },

    // Админ выходит, только передав группу: иначе её некому было бы вести
    leave: async (op, { view, host, node, writer, identity }) => {
      if (!isTime(op.ts) || (await view.get('member/' + identity)) === null) return
      if ((await isAdmin(view, identity)) && (await view.get('meta/heir')) === null) return
      await putOut(view, { host, node, writer }, identity, 'left')
      await putEvent(view, { node, writer, identity }, op.ts, { kind: 'left' })
    },

    // Передать группу можно один раз: кто поверил первой передаче, не должен разойтись с тем, кто увидел вторую
    heir: async (op, { view, node, writer, identity }) => {
      if (!isKey(op.identity) || !isTime(op.ts) || op.identity === identity || !(await isAdmin(view, identity))) return
      if ((await view.get('member/' + op.identity)) === null || (await view.get('meta/heir')) !== null) return
      await view.put('meta/heir', { identity: op.identity })
      await putEvent(view, { node, writer, identity }, op.ts, { kind: 'heir', who: op.identity })
    },

    title: async (op, { view, node, writer, identity }) => {
      if (!isName(op.name) || !isTime(op.ts) || !(await isAdmin(view, identity))) return
      const before = (await view.get('meta/title')).value.name
      await putName(view, 'meta/title', op)
      const after = (await view.get('meta/title')).value.name
      if (after !== before) await putEvent(view, { node, writer, identity }, op.ts, { kind: 'renamed', title: after })
    },

    // Отзыв своего устройства. Чужое отозвать нельзя, и себя самого тоже
    gone: async (op, { view, host, identity, device }) => {
      if (!isKey(op.device) || op.device === device) return
      const key = 'gone/' + identity + '/' + op.device
      if ((await view.get(key)) !== null) return
      await view.put(key, { keep: keysOf(op.keep) })
      for (const { key: writer, value } of await readRange(view, 'device')) {
        if (value.device === op.device && value.identity === identity) await mute(view, host, writer, value)
      }
    },

    profile: (op, { view, identity }) => putName(view, 'profile/' + identity, op),
    msg: putMessage
  },
  rules
)

// Открывает базу группы. key = null создаёт новую. Параметры — как у openBase (core/base.js)
const openGroup = (store, opts = {}) => base.openBase(store, { ...opts, apply })

// С чего началась база группы. Поля те же, что у чата (readOrigin в core/chat.js), кроме:
//   group    ключ первой базы группы
//   newer    база новее, чем знает эта сборка
//   gone     отозванные устройства, о которых знал создатель: [{ identity, device, keep, logs }]
//   outs     уходы, которые он учёл: [{ id, identity, logs }]; id — запись об уходе (out/<личность>)
// logs — сколько записей журналов ушедшего или отозванного он видел: { ключ журнала: число }
async function readStart(chat, opts) {
  const key = hex(chat.key)
  const op = await base.readFirst(chat, key, opts)
  if (op === null) return null
  const who = op && op.type === 'init' ? verifyProof(op.proof, chat.key) : null
  if (who === null) throw new Error('база группы начинается не с записи о создателе')
  const logsOf = (logs) => Object.fromEntries(Object.entries(logs || {}).filter(([writer, n]) => isKey(writer) && isCount(n)))
  return {
    ...who,
    chain: proofChain(op.proof),
    group: isKey(op.group) ? op.group : key,
    newer: Number.isSafeInteger(op.version) && op.version > VERSION,
    after: listOf(op.after).filter(isKey),
    from: listOf(op.from).filter((b) => b && isKey(b.key) && isCount(b.count)).map(({ key, count }) => ({ key, count })),
    gone: listOf(op.gone)
      .filter((d) => d && isKey(d.identity) && isKey(d.device))
      .map(({ identity, device, keep, logs }) => ({ identity, device, keep: keysOf(keep), logs: logsOf(logs) })),
    outs: listOf(op.outs)
      .filter((o) => o && typeof o.id === 'string' && isKey(o.identity))
      .map(({ id, identity, logs }) => ({ id, identity, logs: logsOf(logs) })),
    at: isTime(op.at) ? op.at : null
  }
}

// Всё, что нужно знать о базе, кроме сообщений
// Что readGroup отдаёт о базе, которую ещё не читали: никого и ничего. Новая база попадает в список баз группы
// раньше, чем её прочтут, а список в это время могут читать другие (info в core/groupchat.js)
function blankGroup() {
  return { admin: null, heir: null, title: null, people: [], devices: [], outs: [], gone: [], profiles: [] }
}

async function readGroup(chat) {
  const title = await base.readOne(chat, 'meta/title')
  const heir = await base.readOne(chat, 'meta/heir')
  const people = await base.members(chat)
  const admin = people.find((person) => person.role === 'admin')
  const init = await base.readOne(chat, 'meta/init')
  return {
    // Создатель; он же админ, даже если сам уже вышел: об этом говорит out
    admin: admin === undefined ? (init === null ? null : init.value.by) : admin.key,
    heir: heir === null ? null : heir.value.identity,
    title: title === null ? null : title.value,
    people,
    devices: await base.devices(chat),
    outs: (await base.readAll(chat, 'out')).map(({ key, id, reason, fixed }) => ({ identity: key, id, reason, fixed })),
    gone: (await base.readAll(chat, 'gone')).map(({ key, keep, fixed }) => ({ identity: key.slice(0, 64), device: key.slice(65), keep, fixed })),
    profiles: await base.readAll(chat, 'profile')
  }
}

const ops = {
  ...base.ops,
  msg: chat.ops.msg,
  profile: chat.ops.profile,
  // Первая запись первой базы группы. title — название
  create: (chat, device, { title, at }) => ({ ...base.ops.init(chat, device), version: VERSION, title, titled: at, at }),
  // Первая запись базы, которая продолжает прежние. people — участники без создателя; остальное — в readStart
  next: (chat, device, { group, title, people, after, from, gone, outs, at }) => ({
    ...base.ops.init(chat, device),
    version: VERSION,
    group,
    title: title.name,
    titled: title.ts,
    people,
    after,
    from,
    gone,
    outs,
    at
  }),
  addMember: (identity, ts, quiet = false) => (quiet ? { type: 'add-member', identity, ts, quiet } : { type: 'add-member', identity, ts }),
  remove: (identity, ts) => ({ type: 'remove', identity, ts }),
  leave: (ts) => ({ type: 'leave', ts }),
  heir: (identity, ts) => ({ type: 'heir', identity, ts }),
  title: (name, ts) => ({ type: 'title', name, ts }),
  gone: (device, keep) => ({ type: 'gone', device, keep })
}

module.exports = { openGroup, readStart, readGroup, blankGroup, countMessages, join: base.join, ops, VERSION, MAX_PEOPLE }
