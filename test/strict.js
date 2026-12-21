// Проверка «Чужие записи в журналах» (core/strict.js).
//
// Журнал участника ведёт его программа, а она бывает переделанной. До 0.24.2 одна негодная запись роняла Kot на
// компьютере при каждом запуске. Здесь участник чата или группы входит честно, а потом дописывает в свой журнал то, чего
// Kot сам не пишет: не JSON, мусор вместо узла, ссылки в никуда, сбитые пачки. Kot должен работать дальше, писать
// и читать, и после перезапуска тоже.
//
// Ещё здесь: значения пишутся байт в байт как прежде (иначе прежние переписки не прочлись бы), и готовому виду базы
// группы, подписанному одним ведущим, новичок не верит (fastForward в core/base.js).
const b4a = require('b4a')
const crypto = require('hypercore-crypto')
const c = require('compact-encoding')
const messages = require('autobase/lib/messages')
const { VALUE, guarded } = require('../core/strict')
const base = require('../core/base')
const chat = require('../core/chat')
const groupbase = require('../core/groupbase')
const h = require('./helpers')

const WAIT = 3000

function encoding(report) {
  report.step('1. Как пишутся значения')
  const plain = c.from('json')
  const samples = [null, 0, 'строка', { type: 'msg', text: 'привет', ts: 1 }, [1, { a: [] }], { deep: { x: 'я'.repeat(100) } }]
  report.check('байт в байт как обычный JSON у Autobase: прежние переписки читаются', samples.every((v) => b4a.equals(c.encode(VALUE, v), c.encode(plain, v))))
  report.check('и читается так же', samples.every((v) => JSON.stringify(c.decode(VALUE, c.encode(plain, v))) === JSON.stringify(v)))
  report.check('негодное читается как null, без ошибки', [b4a.from('{не json'), b4a.alloc(0), b4a.from([255])].every((bytes) => c.decode(VALUE, bytes) === null))
  report.check('защита журналов встала: методы Autobase, которые она подменяет, на месте', guarded)
}

// Узел журнала, как его пишет Autobase. value — значение записи или null
const node = (value, over = {}) => ({ version: 2, maxSupportedVersion: 2, checkpoint: null, digest: null, optimistic: false, trace: null, node: { heads: [], batch: 1, value: value === null ? null : c.encode(c.from('json'), value) }, ...over })
const encode = (m) => c.encode(messages.OplogMessage, m)
let deep = '1'
for (let i = 0; i < 20000; i++) deep = '[' + deep + ']'

// Что дописывает переделанная программа: (её база, база жертвы) => блоки или функция, которая их вернёт
const CASES = {
  'не JSON': () => [encode({ ...node(1), node: { heads: [], batch: 1, value: b4a.from('{не json') } })],
  'вложенность 20 000': () => [encode({ ...node(1), node: { heads: [], batch: 1, value: b4a.from(deep) } })],
  'мусор вместо узла': () => [b4a.from([255]), crypto.randomBytes(100)],
  'дважды одна ссылка': (e) => {
    const head = { key: e.key, length: 1 }
    return [encode(node(null, { node: { heads: [head, head], batch: 1, value: null } }))]
  },
  'сбитая пачка': () => [encode(node(1, { node: { heads: [], batch: 5, value: null } })), encode(node(1))],
  'огромная пачка': () => [encode(node(1, { node: { heads: [], batch: 4000000000, value: null } })), encode(node(1))],
  'ссылка на неведомый журнал': () => [encode(node(1, { node: { heads: [{ key: crypto.randomBytes(32), length: 3 }], batch: 1, value: null } }))],
  'ссылка огромной длины': (e) => [encode(node(1, { node: { heads: [{ key: e.key, length: 2 ** 40 }], batch: 1, value: null } }))],
  'следы мимо вида': () => [encode(node({ type: 'msg', text: 'a', ts: 1 }, { trace: { system: [1, 2, 99999], encryption: [5], user: [{ view: 9, blocks: [1] }] } }))],
  'странные значения': () =>
    [5, 'строка', [], {}, { type: 5 }, { type: '__proto__' }, { type: 'msg', text: { a: 1 }, ts: 1 }, { type: 'join', proof: 'zz' }, { type: 'revoke', writer: 5 }, { type: 'add-member', identity: {} }, { type: 'title' }, { type: 'gone', device: 5 }].map((v) => encode(node(v))),
  'ссылка длины 0': (e) => [encode(node(1, { node: { heads: [{ key: e.key, length: 0 }], batch: 1, value: null } })), encode(node({ type: 'msg', text: 'после нуля', ts: 1 }))],
  'ссылка на середину пачки': (e, a) => async () => {
    const at = a.local.length + 1
    await a.append([chat.ops.msg('раз', 1), chat.ops.msg('два', 1)])
    return [encode(node(1, { node: { heads: [{ key: a.local.key, length: at }], batch: 1, value: null } })), encode(node({ type: 'msg', text: 'после середины', ts: 1 }))]
  }
}

const texts = async (x) => (await chat.messages(x)).map((m) => m.text)

// Что Autobase без защиты принимает и сам: защита должна принять так же, иначе прежние сборки и новые разойдутся.
// Имя случая -> сообщение, которое переделанная программа пишет следом
const ACCEPTED = { 'ссылка длины 0': 'после нуля', 'ссылка на середину пачки': 'после середины' }

// Жертва (a) — создатель базы, злоумышленник (e) входит честно и дописывает своё
async function poisoned(kind, make) {
  const root = h.tmpRoot('strict')
  const [A, E] = [await h.newPerson(), await h.newPerson()]
  const encryptionKey = crypto.randomBytes(32)
  const sa = await h.makeStore(root, 'a')
  const se = await h.makeStore(root, 'e')
  const open = (store, key) => (kind === 'группа' ? groupbase.openGroup : chat.openChat)(store.namespace('x'), { key, encryptionKey, ackInterval: 100 })
  const said = []
  const listen = (x) => {
    x.on('error', (err) => said.push('база закрылась: ' + err.message))
    x.on('warning', (err) => said.push(err.message))
  }
  let a = await open(sa, null)
  listen(a)
  if (kind === 'группа') await a.append([groupbase.ops.create(a, A.device, { title: 'Дача', at: 1 }), groupbase.ops.addMember(b4a.toString(E.identityPublicKey, 'hex'), 1)])
  else await a.append([chat.ops.init(a, A.device), chat.ops.addMember(E.identityPublicKey)])
  const unlink = h.link(sa, se)
  const e = await open(se, a.key)
  e.on('error', () => {})
  e.on('warning', () => {})
  await h.until(async () => {
    await e.update()
    return (await base.members(e)).length === 2
  })
  await base.join(e, E.device)
  await h.until(async () => {
    await a.update()
    await e.update()
    return e.writable
  })
  await e.append(chat.ops.msg('до', 1))
  await h.until(async () => (await texts(a)).includes('до'))
  const made = make(e, a)
  const encryption = e.getWriterEncryption()
  const { key } = e.local
  await e.close()
  // Дальше журнал пишет не Autobase, а сама переделанная программа
  const log = se.get({ key, writable: true, compat: false, encryption, valueEncoding: 'binary' })
  await log.ready()
  for (const block of typeof made === 'function' ? await made() : made) await log.append(block)
  const length = log.length
  a.hintWakeup([{ key, length }])
  const copy = sa.get({ key, compat: false })
  await copy.ready()
  // В Bare под нагрузкой журнал иногда доходит дольше 10 секунд
  const came = await h.until(async () => copy.length === length && (await copy.has(0, length)), 20000)
  await h.sleep(500)
  const write = async (x, text) => {
    try {
      await Promise.race([x.append(chat.ops.msg(text, 2)), h.sleep(WAIT).then(() => Promise.reject(new Error('висит')))])
      return true
    } catch {
      return false
    }
  }
  const live = (await write(a, 'после')) && (await texts(a)).includes('после')
  unlink()
  await a.close()
  a = await open(sa, a.key)
  listen(a)
  a.hintWakeup([{ key, length }])
  await h.sleep(300)
  const again = (await write(a, 'снова')) && (await texts(a)).includes('снова') && (await texts(a)).includes('после')
  const seen = await texts(a)
  await h.cleanup(root, [a, copy, sa, se])
  return { came, live, again, said, seen }
}

async function logs(report) {
  report.step('2. Негодные записи в журнале участника: Kot работает дальше, и после перезапуска тоже')
  for (const kind of ['чат', 'группа']) {
    for (const [name, make] of Object.entries(CASES)) {
      const { came, live, again, said, seen } = await poisoned(kind, make)
      report.check(kind + ': ' + name, came && live && again, [came ? '' : 'не дошло', live ? '' : 'не пишет', again ? '' : 'после перезапуска не пишет', ...new Set(said)].filter(Boolean).slice(0, 3).join('; '))
      if (Object.hasOwn(ACCEPTED, name)) {
        const frozen = said.some((text) => text.includes('дальше не читается'))
        report.check(kind + ': ' + name + ' — принята, как и без защиты', !frozen && seen.includes(ACCEPTED[name]), frozen ? 'журнал заморожен' : seen.slice(-3).join(', '))
      }
    }
  }
}

async function forged(report) {
  report.step('3. Ведущий подписал вид базы со словами, которых другой не писал')
  const root = h.tmpRoot('strict-view')
  const [M, B, C] = [await h.newPerson(), await h.newPerson(), await h.newPerson()]
  const encryptionKey = crypto.randomBytes(32)
  const sm = await h.makeStore(root, 'm')
  const sc = await h.makeStore(root, 'c')
  // Переделанный ведущий: его apply кладёт в вид сообщение от имени Боба. Остальное — как у всех
  let honest = null
  const openBase = base.openBase
  base.openBase = (store, opts) => {
    honest = opts.apply
  }
  groupbase.openGroup(null, {})
  base.openBase = openBase
  const bob = b4a.toString(B.identityPublicKey, 'hex')
  const evil = async (nodes, view, host) => {
    for (const one of nodes) {
      if (one.value && one.value.forge) {
        const count = (await view.get('meta/count')).value
        const writer = b4a.toString(one.from.key, 'hex')
        await view.put(chat.msgKey(count), { id: writer + ':' + one.length, identity: bob, writer, text: 'Боб этого не писал', ts: 1 })
        await view.put('meta/count', count + 1)
      } else await honest([one], view, host)
    }
  }
  const lead = await base.openBase(sm.namespace('g'), { encryptionKey, ackInterval: 100, apply: evil })
  await lead.append(groupbase.ops.create(lead, M.device, { title: 'Дача', at: 1 }))
  await lead.append(groupbase.ops.addMember(bob, 1))
  await lead.append(groupbase.ops.addMember(b4a.toString(C.identityPublicKey, 'hex'), 1))
  for (let i = 0; i < 40; i++) await lead.append(chat.ops.msg('обычное ' + i, 1))
  await lead.append({ type: 'x', forge: true })
  await h.calm(lead)
  report.check('у ведущего подделка в виде и вид подписан', (await texts(lead)).includes('Боб этого не писал') && lead.view.core.signedLength === lead.view.core.length)
  h.link(sm, sc)
  const c2 = await groupbase.openGroup(sc.namespace('g'), { key: lead.key, encryptionKey, ackInterval: 100 })
  let jumps = 0
  c2.on('fast-forward', () => jumps++)
  const got = await h.until(async () => {
    await c2.update()
    return (await texts(c2)).includes('обычное 39')
  }, 20000)
  report.check('новичок получил переписку, посчитав её сам', got && jumps === 0, 'перемоток ' + jumps)
  report.check('слов, которых Боб не писал, у него нет', !(await texts(c2)).includes('Боб этого не писал'))
  await h.cleanup(root, [c2, lead, sm, sc])
}

module.exports = async function strictCheck(report) {
  encoding(report)
  await logs(report)
  await forged(report)
}
