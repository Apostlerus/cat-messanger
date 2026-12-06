// Проверка «Устройства и справки». Перенесена из пробы (3-devices/devices.js).
//
// Может ли устройство стать писателем в чате само, без того чтобы кто-то из участников
// его добавлял? И отвергает ли чат чужих?
const crypto = require('hypercore-crypto')
const { openChat, join, ops, messages, devices, hex } = require('../core/chat')
const { tmpRoot, makeStore, newPerson, secondDevice, link, settle, calm, cleanup } = require('./helpers')

async function appendFails(base, value) {
  try {
    await base.append(value)
    return false
  } catch {
    return true
  }
}

module.exports = async function devicesCheck(report) {
  const root = tmpRoot('devices')
  const closables = []

  // Ключ чата. В приложении едет в приглашении
  const encryptionKey = crypto.randomBytes(32)

  // Три человека. У Алисы два устройства: справку второму подписывает первое
  const alice = await newPerson()
  const bob = await newPerson()
  const mallory = await newPerson()
  const a1 = alice.device
  const a2 = secondDevice(a1)
  const b1 = bob.device
  const m1 = mallory.device

  async function device(name, key) {
    const store = await makeStore(root, name)
    const chat = await openChat(store, { key, encryptionKey, ackInterval: 100 })
    closables.push(chat, store)
    return chat
  }

  // ---------------------------------------------------------------
  report.step('1. Алиса создаёт чат с первого устройства и вписывает Боба как участника')
  const chatA1 = await device('a1', null)
  await chatA1.append(ops.init(chatA1, a1))
  await chatA1.append(ops.addMember(bob.identityPublicKey))
  await chatA1.append(ops.msg('A1: привет'))
  report.check('чат создан, первое сообщение записано', (await messages(chatA1)).length === 1)

  // ---------------------------------------------------------------
  report.step('2. Устройство Боба получает чат и входит само')
  const chatB1 = await device('b1', chatA1.key)
  let unlinkAB = link(chatA1, chatB1)
  await settle([chatA1, chatB1])
  report.check('до входа устройство Боба читает, но не пишет', chatB1.writable === false)
  report.check('история у Боба есть', (await messages(chatB1)).length === 1)

  unlinkAB() // Алиса ушла из сети: входить Бобу никто не помогает
  await join(chatB1, b1)
  await calm(chatB1)
  report.check('Боб стал писателем, пока Алисы нет в сети', chatB1.writable === true)
  await chatB1.append(ops.msg('B1: привет, я вошёл без тебя'))

  unlinkAB = link(chatA1, chatB1)
  await settle([chatA1, chatB1])
  const afterBob = await messages(chatA1)
  report.check('Алиса видит сообщение Боба', afterBob.length === 2)
  report.check(
    'сообщение подписано личностью Боба, а не ключом устройства',
    afterBob[1] && afterBob[1].identity === hex(bob.identityPublicKey)
  )

  // ---------------------------------------------------------------
  report.step('3. Второе устройство Алисы: справка от первого, вход без первого')
  const chatA2 = await device('a2', chatA1.key)
  const unlinkA1A2 = link(chatA1, chatA2)
  await settle([chatA1, chatA2, chatB1])
  report.check('история приехала на новое устройство', (await messages(chatA2)).length === 2)

  unlinkA1A2() // первое устройство Алисы выключено
  unlinkAB()
  await join(chatA2, a2)
  await calm(chatA2)
  report.check('второе устройство стало писателем без первого', chatA2.writable === true)
  await chatA2.append(ops.msg('A2: пишу со второго устройства'))

  const unlinkA2B = link(chatA2, chatB1) // встретились только A2 и Боб
  await settle([chatA2, chatB1])
  const atBob = await messages(chatB1)
  report.check('Боб принял устройство, которого раньше не видел', atBob.length === 3)
  report.check(
    'сообщение второго устройства подписано личностью Алисы',
    atBob[2] && atBob[2].identity === hex(alice.identityPublicKey)
  )

  // ---------------------------------------------------------------
  report.step('4. Чужой: личность не в списке участников')
  const chatM1 = await device('m1', chatA1.key)
  const unlinkBM = link(chatB1, chatM1)
  await settle([chatB1, chatM1])
  await join(chatM1, m1)
  await settle([chatB1, chatM1])
  report.check('чужое устройство писателем не стало', chatM1.writable === false)
  report.check('обычное сообщение от него не принимается', await appendFails(chatM1, ops.msg('M1: спам')))

  report.step('5. Чужой предъявляет чужую справку (повтор справки Боба)')
  const stolen = (await devices(chatB1)).length // справка Боба лежит в журнале, её можно прочитать
  await chatM1.append(ops.join(chatB1, b1), { optimistic: true })
  await settle([chatB1, chatM1])
  report.check('повтор чужой справки не сработал', chatM1.writable === false)
  report.check('список устройств не изменился', (await devices(chatB1)).length === stolen)
  unlinkBM()

  // ---------------------------------------------------------------
  report.step('6. Все снова в сети: итоговое состояние')
  link(chatA1, chatB1)
  link(chatA1, chatA2)
  await settle([chatA1, chatA2, chatB1])
  const list = await devices(chatA1)
  const final = await messages(chatA1)
  report.check('в чате три устройства двух личностей', list.length === 3)
  report.check('сообщений три, чужих нет', final.length === 3)
  report.check(
    'голосует каждое устройство (A1, A2 и B1)',
    chatA1.isIndexer === true && chatA2.isIndexer === true && chatB1.isIndexer === true
  )
  for (const m of final) report.note(m.key + '  ' + m.text)
  unlinkA2B()

  await cleanup(root, closables)
}
