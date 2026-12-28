// Проверка «Переезд базы» (core/moves.js).
//
// Боб вошёл в чат без связи, а тем временем туда вошло второе устройство Алисы. Когда связь возвращается, база Боба
// переезжает на журналы, где голосуют уже два устройства Алисы, а вход самого Боба ждёт в хвосте. Если Kot закрыть в этот миг,
// Autobase при запуске переезжал на те же журналы ещё раз, стирал хвост и ждал его вечно: чат не читался, а Kot
// мог не запуститься. Здесь база открывается сразу, сходится с остальными и закрывается, и та, где хвост уже стёрт, — тоже.
const crypto = require('hypercore-crypto')
const ApplyState = require('autobase/lib/apply-state')
const { shouldMigrate } = require('../core/moves')
const { closeBase } = require('../core/base')
const { openChat, join, ops, messages, devices, members } = require('../core/chat')
const h = require('./helpers')

const WAIT = 20000 // сколько ждём схождения
const STUCK = 5000 // и сколько ждём зависания: оно наступает за доли секунды

// Успела ли работа за это время. Ошибка — тоже «нет»
const intime = (work, ms = WAIT) => Promise.race([work.then(() => true, () => false), h.sleep(ms).then(() => false)])

// Чат, где база Боба закрыта в миг переезда. Возвращает, чем её открыть снова
async function scenario(root, closables) {
  const encryptionKey = crypto.randomBytes(32)
  const open = async (name, key) => {
    const store = await h.makeStore(root, name)
    const chat = await openChat(store, { key, encryptionKey, ackInterval: 100 })
    chat.on('error', () => {}) // у зависшей базы закрывают хранилище, и она об этом говорит
    closables.push(chat, store)
    return { chat, store }
  }
  const alice = await h.newPerson()
  const bob = await h.newPerson()

  const { chat: a1 } = await open('a1', null)
  await a1.append(ops.init(a1, alice.device))
  await a1.append(ops.addMember(bob.identityPublicKey))
  await a1.append(ops.msg('до входа'))

  const { chat: b, store } = await open('b', a1.key)
  const unlink = h.link(a1, b)
  await h.settle([a1, b])
  await messages(b)
  unlink()
  await join(b, bob.device)
  await h.calm(b)

  const { chat: a2 } = await open('a2', a1.key)
  h.link(a1, a2)
  await h.settle([a1, a2])
  await join(a2, h.secondDevice(alice.device))
  await h.until(() => a2.writable)
  await a2.append(ops.msg('без Боба'))
  await h.settle([a1, a2])

  // Закрываем, как только переехали: составить хвост заново база не успевает
  const move = b._moveTo
  const moved = new Promise((resolve) => {
    b._moveTo = async function () {
      const out = await move.call(this)
      resolve({ done: b.close() })
      return out
    }
  })
  const cut = h.link(a1, b)
  await (await moved).done
  cut()
  await store.close()
  return { a1, a2, again: () => open('b', a1.key) }
}

// Открывает базу Боба снова и сводит её с остальными
async function reopened(report, { a1, a2, again }) {
  const { chat: b } = await again()
  const boot = await b._getBootRecord()
  report.check('закрыли её в нужный миг: в хвосте ждёт ещё одно устройство', boot.indexersUpdated && b.system.indexers.length === 3 && b.system.core.manifest.signers.length === 2, 'голосуют ' + b.system.indexers.length + ', подписантов ' + b.system.core.manifest.signers.length)
  report.check('читается сразу, ещё без связи', await intime(Promise.all([devices(b), members(b), messages(b)]), STUCK))
  h.link(a1, b)
  h.link(a2, b)
  report.check('сходится с остальными', await intime(h.settle([a1, a2, b])))
  report.check('в чате все три устройства', (await devices(b)).length === 3)
  await a2.append(ops.msg('после запуска'))
  const texts = async (chat) => (await messages(chat)).map((m) => m.text).join('|')
  report.check('сообщения доходят, порядок у всех один', await intime(h.until(async () => (await texts(b)) === 'до входа|без Боба|после запуска' && (await texts(a1)) === (await texts(b)), WAIT)), await texts(b))
  report.check('закрывается', await intime(b.close(), STUCK))
}

module.exports = async function movesCheck(report) {
  const closables = []
  let root = h.tmpRoot('moves')

  report.step('1. Kot закрыли сразу после переезда базы')
  report.check('защита встала: метод Autobase, который она подменяет, на месте', typeof shouldMigrate === 'function' && ApplyState.prototype.shouldMigrate !== shouldMigrate)
  await reopened(report, await scenario(root, closables))
  await h.cleanup(root, closables.splice(0))

  report.step('2. Хвост уже стёрла прежняя версия')
  root = h.tmpRoot('moves')
  const world = await scenario(root, closables)
  const guard = ApplyState.prototype.shouldMigrate
  ApplyState.prototype.shouldMigrate = shouldMigrate
  try {
    const { chat: b, store } = await world.again()
    const stuck = await intime(h.until(() => b._flushing > 0, STUCK).then(() => h.sleep(300)), STUCK + 1000)
    report.check('без защиты база застревает на переезде', stuck && b._flushing > 0)
    report.check('сама она и закрыться не может, но закрыть её можно', !(await intime(b.close(), 1000)) && await intime(closeBase(b), STUCK) && !b.flushing)
    await intime(store.close(), STUCK)
  } finally {
    ApplyState.prototype.shouldMigrate = guard
  }
  await reopened(report, world)
  await h.cleanup(root, closables.splice(0))
}
