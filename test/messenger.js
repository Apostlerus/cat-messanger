// Проверка «Два приложения через Hyperswarm».
//
// Два ядра приложения (core/messenger.js) в одном процессе, у каждого своя папка данных.
// Соединяются они через Hyperswarm, как в приложении, только узлы DHT свои, местные
// (hyperdht/testnet): проверка не зависит от интернета.
//
// Сценарий повторяет то, что человек делает в окне: адрес, чат, приглашение, вход, переписка, перезапуск.
const createTestnet = require('hyperdht/testnet')
const Hyperswarm = require('hyperswarm')
const path = require('path')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const { createSecret } = require('../core/identity')
const h = require('./helpers')

module.exports = async function messengerCheck(report) {
  const root = h.tmpRoot('messenger')
  const testnet = await createTestnet(3)
  const secrets = { a: await createSecret(), b: await createSecret() }

  const start = async (name) => {
    const app = new Messenger({
      storage: path.join(root, name),
      secret: secrets[name],
      bootstrap: testnet.bootstrap,
      ackInterval: 100,
      seek: 500
    })
    await app.ready()
    return app
  }
  const texts = async (app, id) => (await app.readFeed(id)).entries.map((m) => (m.mine ? 'я: ' : 'он: ') + m.text)
  const stateOf = async (app, id) => (await app.listChats()).find((c) => c.id === id)

  let a = await start('a')
  let b = await start('b')

  // ---------------------------------------------------------------
  report.step('1. Личность и адрес')
  const addressA = a.profile().address
  const addressB = b.profile().address
  report.check('адрес — строка из 52 знаков', addressA.length === 52 && addressB.length === 52, addressA)
  report.check('у двух экземпляров адреса разные', addressA !== addressB)

  // ---------------------------------------------------------------
  report.step('2. Б создаёт чат с адресом А и получает приглашение')
  const created = await b.createChat(addressA)
  report.check('приглашение — строка из 104 знаков', created.invite.length === 104)
  report.check('создатель может писать сразу', (await stateOf(b, created.id)).state === 'ready')
  const again = await b.createChat(addressA)
  report.check('повторное создание возвращает тот же чат и то же приглашение', again.existing && again.invite === created.invite)
  let refused = null
  try {
    await b.createChat(addressB)
  } catch (err) {
    refused = err.message
  }
  report.check('чат с самим собой не создаётся', refused !== null, refused || '')

  // ---------------------------------------------------------------
  report.step('3. А вставляет приглашение и входит в чат по справке')
  // Первый поиск сорвался: так бывает при слабой связи. Сам Hyperswarm вернулся бы к нему минут через десять
  const meet = a.swarm._handlePeer
  let lost = 0
  a.swarm._handlePeer = () => lost++
  const accepted = await a.acceptInvite(created.invite)
  report.check('собеседник сразу не нашёлся: чат ждёт данных', (await h.until(() => lost > 0, 15000)) && (await stateOf(a, accepted.id)).state === 'waiting')
  a.swarm._handlePeer = meet
  const joined = await h.until(async () => (await stateOf(a, accepted.id)).state === 'ready', 30000)
  report.check('устройство А нашло Б через Hyperswarm и стало писателем', joined)
  report.check('А видит собеседником адрес Б', (await stateOf(a, accepted.id)).peer === addressB)
  const seen = await h.until(async () => (await stateOf(b, created.id)).peerJoined, 15000)
  report.check('Б видит, что устройство А вошло', seen)

  // ---------------------------------------------------------------
  report.step('4. Сообщения в обе стороны')
  await a.send(accepted.id, 'привет от А')
  const got1 = await h.until(async () => (await texts(b, created.id)).includes('он: привет от А'))
  report.check('сообщение А дошло до Б', got1)
  await b.send(created.id, 'привет от Б')
  const got2 = await h.until(async () => (await texts(a, accepted.id)).includes('он: привет от Б'))
  report.check('сообщение Б дошло до А', got2)
  const fixed = await h.until(async () => {
    const both = [...(await a.readFeed(accepted.id)).entries, ...(await b.readFeed(created.id)).entries]
    return both.length === 4 && both.every((m) => m.fixed)
  })
  report.check('порядок закреплён у обоих', fixed)
  report.note('лента А: ' + (await texts(a, accepted.id)).join('  /  '))
  report.note('лента Б: ' + (await texts(b, created.id)).join('  /  '))

  let rejected = null
  try {
    await a.send(accepted.id, '   ')
  } catch (err) {
    rejected = err.message
  }
  report.check('пустое сообщение не отправляется', rejected !== null)

  // ---------------------------------------------------------------
  report.step('5. Чат зашифрован')
  const chat = a.chats.get(accepted.id)
  // Тот же журнал устройства, но открытый без ключа шифрования: так его видит посторонний
  const raw = a.store.get({ key: chat.base.local.key })
  await raw.ready()
  let leaked = false
  for (let i = 0; i < raw.length; i++) {
    const block = await raw.get(i, { wait: false })
    if (block !== null && b4a.toString(block).includes('привет')) leaked = true
  }
  report.check('в журнале на диске текста сообщения открытым видом нет', raw.length > 0 && !leaked, 'блоков ' + raw.length)
  await raw.close()
  // Для сравнения: те же блоки, прочитанные с ключом чата
  const opened = chat.base.local.session({ valueEncoding: 'binary' })
  await opened.ready()
  let readable = false
  for (let i = 0; i < opened.length; i++) {
    if (b4a.toString(await opened.get(i)).includes('привет')) readable = true
  }
  report.check('с ключом чата тот же журнал читается', readable)
  await opened.close()

  // ---------------------------------------------------------------
  report.step('6. Перезапуск: личность, чат и переписка на месте')
  const feedBefore = JSON.stringify(await a.readFeed(accepted.id))
  await a.close()
  await b.close()
  a = await start('a')
  report.check('адрес после перезапуска тот же', a.profile().address === addressA)
  const restored = await stateOf(a, accepted.id)
  report.check('чат в списке, писать можно, собеседник в сети не нужен', restored && restored.state === 'ready')
  report.check('лента после перезапуска та же', JSON.stringify(await a.readFeed(accepted.id)) === feedBefore)

  await a.send(accepted.id, 'написано без собеседника')
  const pending = (await a.readFeed(accepted.id)).entries.pop()
  report.check('сообщение без собеседника в ленте есть, но не закреплено', pending.text === 'написано без собеседника' && !pending.fixed)

  // Чат давно готов, но и тут первый поиск после запуска мог сорваться
  const find = Hyperswarm.prototype._handlePeer
  let missed = 0
  Hyperswarm.prototype._handlePeer = () => missed++
  b = await start('b')
  await h.until(() => missed > 0, 15000)
  Hyperswarm.prototype._handlePeer = find
  const late = await h.until(async () => (await texts(b, created.id)).includes('он: написано без собеседника'), 30000)
  report.check('когда Б вернулся, сообщение дошло, хоть он и не нашёл А с первого раза', missed > 0 && late)
  const confirmed = await h.until(async () => (await a.readFeed(accepted.id)).entries.every((m) => m.fixed))
  report.check('и закрепилось у А', confirmed)

  await a.close()
  await b.close()
  await testnet.destroy()
  await h.cleanup(root, [])
}
