// Модель базы группы: кто в ней состоит, кто её ведёт и что в ней пишут.
//
// Общая часть та же, что у чата на двоих: личность, устройства, вход по справке (core/base.js), сообщения и
// имена (core/chat.js). Отличий три:
//   - голосует одно устройство, создавшее базу. Если бы голосовали все, порядок в группе не закреплялся бы:
//     большинство устройств редко бывает в сети разом (опыт и числа — в docs/decisions.md);
//   - админ в базе один: он ведёт группу. С 0.22.0 у него бывают помощники (база вида 2, см. ниже);
//   - участники в базе только прибавляются. Ушёл человек, отозвали устройство, сменился админ — значит, нужна
//     новая база с новым ключом. Что случилось, записано в прежней, а заводит новую админ или помощник
//     (core/groupchat.js).
//
// Вид базы, сверх общих записей:
//   meta/init                  ещё и { version, group }: вид базы и ключ первой базы группы — её имя навсегда.
//                              В базе вида 2 — ещё { lead, term }
//   meta/title                 { name, ts }                 название группы
//   meta/heir                  { identity }                 кому админ передал группу; следующую базу заведёт он
//   meta/count, msg/<номер>    как в чате. У события вместо text — event: { kind, who?, title? }
//   profile/<личность>         как в чате
//   out/<личность>             { id, reason }               больше не участник: left — вышел сам, removed — исключён
//   gone/<личность>/<устр.>    { keep }                     отозванное устройство участника; keep — кого из подключённых
//                                                           через него человек оставил своими (core/account.js)
//   helper/<личность>          { id }                       помощник; id — номер назначения (вид 2)
//   fired/<id>                 { identity }                 назначение больше не действует (вид 2)
//
// События (kind): created, added, removed, left, renamed, heir; в базе вида 2 — ещё helper, unhelper, took.
//
// Версия. Незнакомую запись сборка пропускает, и вид базы у неё вышел бы не таким, как у остальных. Поэтому
// всё новое, что меняет вид, требует новой базы с большим номером: базу старше своей сборка не применяет вовсе
// и просит обновиться (newer в readStart).
//
// Вид 2: помощники (с 0.22.0). Группа переходит на него, когда ведущий назначает первого помощника, и обратно
// не возвращается; у остальных групп вид прежний, и сборки до 0.22.0 в них работают. Что умеет помощник:
//   - добавить человека, исключить обычного участника, сменить название, завести следующую базу;
//   - назначить или снять помощника, исключить другого помощника, передать группу — не может: это дело ведущего.
// Базу вида 2 заводит и помощник, поэтому её создатель (он голосует) и тот, кто ведёт группу, — не всегда одно
// лицо: ведущий назван в первой записи, поле lead. Роли в member/<личность>: admin — ведёт, helper, member.
// У каждого назначения свой номер. Снятие записывают по номеру, и человека можно назначить снова: старые решения,
// принятые после снятия, от этого силы не получат (valid в core/groupline.js).
// Сборкам, которые такой базы не читают, её ключ не дают. Прочли бы они её без единой записи, и такой её вид остался
// бы у них на диске и после обновления: заново Autobase уже прочитанное не применяет. Вместо неё им дают ключ
// «таблички» — базы из одной записи с тем же номером вида (ops.notice). В ней пусто, но по номеру сборка видит, что
// группа ушла вперёд, и просит обновиться. Где табличка, сказано в первой записи базы: поле notice.
// term — какой по счёту это ведущий в группе: растёт на единицу, когда ведущий сменился. Из двух баз, которые не
// знают друг о друге, верна та, где срок больше: иначе группу мог бы забрать прежний ведущий.
const base = require('./base')
const chat = require('./chat')
const { barred } = require('./account')
const { t } = require('./lang')

const { putEntry, putMessage, countMessages } = chat
const { hex, isKey, isName, putName, proofChain, verifyProof } = base

// Вид базы, у которой есть помощники, — он же последний, который знает эта сборка
const VERSION = 2
// Вид базы без помощников
const PLAIN = 1
// Больше людей в группу не принимается. Опыт: 50 устройств база выдерживает, а у человека их бывает по два
const MAX_PEOPLE = 30

const isTime = (ts) => Number.isSafeInteger(ts) && ts >= 0
const isCount = (n) => Number.isSafeInteger(n) && n >= 0
const isStamp = (text) => typeof text === 'string' && /^[0-9a-f]{32}$/.test(text)
const keysOf = (list) => (Array.isArray(list) ? [...new Set(list.filter(isKey))] : [])
const listOf = (value) => (Array.isArray(value) ? value : [])
// Назначения: [{ identity, id }]. Одному человеку — не больше одного
const helpersOf = (list) => {
  const out = new Map()
  for (const h of listOf(list)) if (h && isKey(h.identity) && isStamp(h.id) && !out.has(h.identity)) out.set(h.identity, { identity: h.identity, id: h.id })
  return [...out.values()]
}
const noticeOf = (notice) => {
  if (notice === true) return true
  return notice && isKey(notice.key) && isKey(notice.encryptionKey) ? { key: notice.key, encryptionKey: notice.encryptionKey } : null
}
const firedOf = (list) => listOf(list).filter((h) => h && isKey(h.identity) && isStamp(h.id)).map(({ identity, id }) => ({ identity, id }))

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
  await fire(view, target)
  await view.put('out/' + target, { id: ctx.writer + ':' + ctx.node.length, reason })
}

// Назначение больше не действует. Возвращает, было ли оно
async function fire(view, identity) {
  const helper = await view.get('helper/' + identity)
  if (helper === null) return false
  await view.del('helper/' + identity)
  await view.put('fired/' + helper.value.id, { identity })
  return true
}

const roleOf = async (view, identity) => {
  const member = await view.get('member/' + identity)
  return member === null ? null : member.value.role
}
const isAdmin = async (view, identity) => (await roleOf(view, identity)) === 'admin'
// Ведёт группу или помогает её вести. В базе вида 1 помощников нет
const isManager = async (view, identity) => ['admin', 'helper'].includes(await roleOf(view, identity))
// Бывают ли в этой базе помощники
const isHelped = async (view) => (await view.get('meta/init')).value.version >= VERSION

const rules = {
  silent: true,

  async init(view, op, { who, chain, node, writer }) {
    if (op.version !== PLAIN && op.version !== VERSION) return null
    if (!isName(op.title) || !isTime(op.titled) || !isTime(op.at)) return null
    const first = op.group === undefined
    if (!first && !isKey(op.group)) return null
    const people = keysOf(op.people).filter((key) => key !== who.identity)
    if (people.length >= MAX_PEOPLE) return null
    if (op.version === VERSION) return rules.helped(view, op, { who, people, node, writer })
    for (const key of people) await view.put('member/' + key, { role: 'member', devices: 0 })
    await rules.begin(view, op)
    if (first) await putEvent(view, { node, writer, identity: who.identity }, op.at, { kind: 'created', title: op.title })
    return { meta: { version: PLAIN, group: first ? writer : op.group } }
  },

  // База вида 2. Ведущий и помощники — из участников, а завёл её кто-то из них. Имел ли он на это право и мог ли
  // назвать ведущим этого человека, проверяют по прежним базам (authorized в core/groupline.js)
  async helped(view, op, { who, people, node, writer }) {
    if (op.notice === true || op.group === undefined || !isKey(op.lead) || !isCount(op.term)) return null
    const helpers = helpersOf(op.helpers)
    const inside = new Set([who.identity, ...people])
    if (!inside.has(op.lead) || helpers.some(({ identity }) => identity === op.lead || !inside.has(identity))) return null
    const roles = new Map([[op.lead, 'admin'], ...helpers.map(({ identity }) => [identity, 'helper'])])
    if (!roles.has(who.identity)) return null
    for (const key of people) await view.put('member/' + key, { role: roles.get(key) || 'member', devices: 0 })
    for (const { identity, id } of helpers) await view.put('helper/' + identity, { id })
    for (const { identity, id } of firedOf(op.fired)) await view.put('fired/' + id, { identity })
    await rules.begin(view, op)
    // Помощник стал вести группу сам: прежнего ведущего давно не видно
    if (op.took === true && op.lead === who.identity) {
      await putEvent(view, { node, writer, identity: who.identity }, op.at, isKey(op.former) ? { kind: 'took', who: op.former } : { kind: 'took' })
    }
    return { meta: { version: VERSION, group: op.group, lead: op.lead, term: op.term }, role: roles.get(who.identity) }
  },

  // Общее для обоих видов: кто отозван и как группа называется
  async begin(view, op) {
    for (const d of listOf(op.gone)) {
      if (d && isKey(d.identity) && isKey(d.device)) await view.put('gone/' + d.identity + '/' + d.device, { keep: keysOf(d.keep) })
    }
    await view.put('meta/title', { name: op.title, ts: op.titled })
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
      if (!isKey(op.identity) || !isTime(op.ts) || !(await isManager(view, identity))) return
      // Ушедший вернётся только в следующую базу: ключ этой сейчас сменят из-за его ухода
      if ((await view.get('member/' + op.identity)) !== null || (await view.get('out/' + op.identity)) !== null) return
      if ((await readRange(view, 'member')).length >= MAX_PEOPLE) return
      await view.put('member/' + op.identity, { role: 'member', devices: 0 })
      // Молча — когда о добавлении уже записано в другой базе группы (core/groupchat.js)
      if (op.quiet !== true) await putEvent(view, { node, writer, identity }, op.ts, { kind: 'added', who: op.identity })
    },

    // Ведущий исключает кого угодно, кроме себя, помощник — только обычного участника
    remove: async (op, { view, host, node, writer, identity }) => {
      if (!isKey(op.identity) || !isTime(op.ts) || op.identity === identity || !(await isManager(view, identity))) return
      const role = await roleOf(view, op.identity)
      if (role === null || (role !== 'member' && !(await isAdmin(view, identity)))) return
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

    // Назначить и снять помощника может только ведущий. Номер нового назначения — всегда новый
    helper: async (op, { view, node, writer, identity }) => {
      if (!isKey(op.identity) || !isStamp(op.id) || !isTime(op.ts) || !(await isHelped(view)) || !(await isAdmin(view, identity))) return
      if ((await roleOf(view, op.identity)) !== 'member' || (await view.get('fired/' + op.id)) !== null) return
      const member = (await view.get('member/' + op.identity)).value
      await view.put('member/' + op.identity, { ...member, role: 'helper' })
      await view.put('helper/' + op.identity, { id: op.id })
      if (op.quiet !== true) await putEvent(view, { node, writer, identity }, op.ts, { kind: 'helper', who: op.identity })
    },

    unhelper: async (op, { view, node, writer, identity }) => {
      if (!isKey(op.identity) || !isTime(op.ts) || !(await isHelped(view)) || !(await isAdmin(view, identity))) return
      if ((await roleOf(view, op.identity)) !== 'helper') return
      const member = (await view.get('member/' + op.identity)).value
      await view.put('member/' + op.identity, { ...member, role: 'member' })
      await fire(view, op.identity)
      if (op.quiet !== true) await putEvent(view, { node, writer, identity }, op.ts, { kind: 'unhelper', who: op.identity })
    },

    title: async (op, { view, node, writer, identity }) => {
      if (!isName(op.name) || !isTime(op.ts) || !(await isManager(view, identity))) return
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
//   version  вид базы; newer — она новее, чем знает эта сборка
//   lead     кто ведёт группу; в базе вида 1 это создатель
//   term     какой это по счёту ведущий; в базе вида 1 — 0
//   helpers  помощники и номера их назначений: [{ identity, id }]
//   notice   true — это табличка для прежних сборок; { key, encryptionKey } — где она; null — её нет
//   gone     отозванные устройства, о которых знал создатель: [{ identity, device, keep, logs }]
//   outs     уходы, которые он учёл: [{ id, identity, logs }]; id — запись об уходе (out/<личность>)
// logs — сколько записей журналов ушедшего или отозванного он видел: { ключ журнала: число }
async function readStart(chat, opts) {
  const key = hex(chat.key)
  const op = await base.readFirst(chat, key, opts)
  if (op === null) return null
  const who = op && op.type === 'init' ? verifyProof(op.proof, chat.key) : null
  if (who === null) throw new Error(t('база группы начинается не с записи о создателе'))
  const logsOf = (logs) => Object.fromEntries(Object.entries(logs || {}).filter(([writer, n]) => isKey(writer) && isCount(n)))
  return {
    ...who,
    chain: proofChain(op.proof),
    group: isKey(op.group) ? op.group : key,
    version: isCount(op.version) ? op.version : PLAIN,
    newer: Number.isSafeInteger(op.version) && op.version > VERSION,
    lead: op.version >= VERSION && isKey(op.lead) ? op.lead : who.identity,
    term: op.version >= VERSION && isCount(op.term) ? op.term : 0,
    helpers: op.version >= VERSION ? helpersOf(op.helpers) : [],
    notice: noticeOf(op.notice),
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

// Что readGroup отдаёт о базе, которую ещё не читали: никого и ничего. Новая база попадает в список баз группы
// раньше, чем её прочтут, а список в это время могут читать другие (info в core/groupchat.js)
function blankGroup() {
  return { admin: null, heir: null, title: null, people: [], late: [], devices: [], outs: [], gone: [], helpers: [], fired: [], profiles: [] }
}

// Всё, что нужно знать о базе, кроме сообщений.
//
// Ушедший участником не считается, даже если в списке участников он есть. Таблица под базой (Hyperbee 2.27.3) порой
// снова находит удалённую запись, когда её спрашивают по ключу. Устройство, вошедшее после исключения, база тогда
// принимает, а человека вписывает в участники ещё раз. До 0.31.0 его из-за этого считали своим, пока заводили
// следующую базу, и отдавали ему её ключ. Отвечать иначе при записи нельзя: вид базы обязан выйти одинаковым у всех,
// и у прежних сборок тоже. А вернуться в ту же базу человек не может (add-member), поэтому верен уход. Уходы читаем
// позже участников: о том, кто уже в списке, они знают не меньше
async function readGroup(chat) {
  const title = await base.readOne(chat, 'meta/title')
  const heir = await base.readOne(chat, 'meta/heir')
  const listed = await base.members(chat)
  const helpers = await base.readAll(chat, 'helper')
  const admin = listed.find((person) => person.role === 'admin')
  const init = await base.readOne(chat, 'meta/init')
  const outs = (await base.readAll(chat, 'out')).map(({ key, id, reason, fixed }) => ({ identity: key, id, reason, fixed }))
  const away = new Set(outs.map((out) => out.identity))
  return {
    // Кто ведёт группу. Он же, даже если сам уже вышел: об этом говорит out
    admin: admin === undefined ? (init === null ? null : init.value.lead || init.value.by) : admin.key,
    heir: heir === null ? null : heir.value.identity,
    title: title === null ? null : title.value,
    people: listed.filter((person) => !away.has(person.key)),
    late: listed.filter((person) => away.has(person.key)).map((person) => person.key),
    devices: await base.devices(chat),
    outs,
    gone: (await base.readAll(chat, 'gone')).map(({ key, keep, fixed }) => ({ identity: key.slice(0, 64), device: key.slice(65), keep, fixed })),
    helpers: helpers.filter(({ key }) => !away.has(key)).map(({ key, id }) => ({ identity: key, id })),
    fired: (await base.readAll(chat, 'fired')).map(({ key, identity }) => ({ identity, id: key })),
    profiles: await base.readAll(chat, 'profile')
  }
}

// Кто принял решение: автор последнего события базы, которое подходит (fits), или её создатель, если так было
// с первой записи (start). null — неизвестно: так бывает, когда записали молча (quiet), а решение — в другой базе
async function decidedBy(chat, fits, start) {
  const author = await base.readView(chat, async (view) => {
    for await (const { value } of view.createReadStream({ gte: 'msg/', lt: 'msg0' }, { reverse: true })) {
      if (value.event !== undefined && fits(value.event)) return value.identity
    }
    return null
  })
  if (author !== null) return author
  const op = await base.readFirst(chat, hex(chat.key))
  const init = await base.readOne(chat, 'meta/init')
  return op !== null && init !== null && start(op) ? init.value.by : null
}
// Кто добавил человека в эту базу
const adderOf = (chat, identity) => decidedBy(chat, ({ kind, who }) => kind === 'added' && who === identity, (op) => keysOf(op.people).includes(identity))
// Кто дал группе название, которое стоит в этой базе
const namerOf = (chat, name) => decidedBy(chat, ({ kind, title }) => kind === 'renamed' && title === name, (op) => op.title === name)

const ops = {
  ...base.ops,
  msg: chat.ops.msg,
  profile: chat.ops.profile,
  // Первая запись первой базы группы. title — название
  create: (chat, device, { title, at }) => ({ ...base.ops.init(chat, device), version: PLAIN, title, titled: at, at }),
  // Первая запись базы, которая продолжает прежние. people — участники без создателя; остальное — в readStart.
  // helped — для базы вида 2: { lead, term, helpers, fired, took, former, notice }
  next: (chat, device, { group, title, people, after, from, gone, outs, at, helped = null }) => ({
    ...base.ops.init(chat, device),
    version: helped === null ? PLAIN : VERSION,
    ...helped,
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
  // Единственная запись таблички
  notice: (chat, device, { group, after, at }) => ({ ...base.ops.init(chat, device), version: VERSION, notice: true, group, after, from: after.map((key) => ({ key, count: 0 })), at }),
  addMember: (identity, ts, quiet = false) => (quiet ? { type: 'add-member', identity, ts, quiet } : { type: 'add-member', identity, ts }),
  remove: (identity, ts) => ({ type: 'remove', identity, ts }),
  leave: (ts) => ({ type: 'leave', ts }),
  heir: (identity, ts) => ({ type: 'heir', identity, ts }),
  helper: (identity, id, ts, quiet = false) => (quiet ? { type: 'helper', identity, id, ts, quiet } : { type: 'helper', identity, id, ts }),
  unhelper: (identity, ts, quiet = false) => (quiet ? { type: 'unhelper', identity, ts, quiet } : { type: 'unhelper', identity, ts }),
  title: (name, ts) => ({ type: 'title', name, ts }),
  gone: (device, keep) => ({ type: 'gone', device, keep })
}

module.exports = { openGroup, readStart, readGroup, blankGroup, adderOf, namerOf, countMessages, join: base.join, ops, VERSION, PLAIN, MAX_PEOPLE }
