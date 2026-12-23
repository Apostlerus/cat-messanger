// Проверка «Счётчик непрочитанных».
//
// Ядра приложения (core/messenger.js) в одном процессе: Алиса, два устройства Боба и Вера.
// Соединяются через Hyperswarm с местными узлами DHT, как в test/messenger.js.
//
// Что проверяется: чужие сообщения считаются, пока человек их не видел; отметку «видел» ставит окно,
// назад она не двигается и переживает перезапуск; собственный ответ значит «прочитано»;
// у каждого устройства счётчик свой; прежняя переписка на подключённом устройстве не считается, а написанное, пока
// оно входило в чат, и написанное до входа по приглашению — считается; число непрочитанных и последнее из них
// всегда об одном и том же.
const createTestnet = require('hyperdht/testnet')
const path = require('path')
const Messenger = require('../core/messenger')
const { Feed } = require('../core/feed')
const { createSecret } = require('../core/identity')
const h = require('./helpers')

const chatWith = async (app, address) => (await app.listChats()).find((c) => c.peer === address) || null
const unread = async (app, address) => ((await chatWith(app, address)) || { unread: null }).unread
const feed = async (app, id) => (await app.readFeed(id)).entries
const lastPos = async (app, id) => {
  const entries = await feed(app, id)
  return entries.length === 0 ? null : entries[entries.length - 1].pos
}

module.exports = async function unreadCheck(report) {
  const root = h.tmpRoot('unread')
  const testnet = await createTestnet(3)
  const secrets = { a: await createSecret(), b: await createSecret(), c: await createSecret() }

  const start = async (name) => {
    const app = new Messenger({
      storage: path.join(root, name),
      secret: secrets[name],
      bootstrap: testnet.bootstrap,
      ackInterval: 100,
      deviceName: name
    })
    await app.ready()
    return app
  }

  const a = await start('a')
  let b = await start('b')
  const addressA = a.profile().address
  const addressB = b.profile().address
  const created = await a.createChat(addressB)
  const idA = created.id
  const idB = (await b.acceptInvite(created.invite)).id
  await h.until(async () => ((await chatWith(b, addressA)) || {}).state === 'ready', 30000)

  // ---------------------------------------------------------------
  report.step('1. Чужие сообщения считаются')
  report.check('в пустом чате непрочитанных нет', (await unread(a, addressB)) === 0 && (await unread(b, addressA)) === 0)
  let chatEvents = 0
  b.on('chats', () => chatEvents++)
  for (const text of ['раз', 'два', 'три']) await a.send(idA, text)
  const counted = await h.until(async () => (await unread(b, addressA)) === 3)
  report.check('три сообщения Алисы — три непрочитанных у Боба', counted, String(await unread(b, addressA)))
  report.check('свои сообщения у Алисы непрочитанными не считаются', (await unread(a, addressB)) === 0)

  // ---------------------------------------------------------------
  report.step('2. Отметка «видел»')
  const entries = await feed(b, idB)
  chatEvents = 0
  await b.markRead(idB, entries[1].pos)
  report.check('Боб видел первые два: осталось одно', (await unread(b, addressA)) === 1, String(await unread(b, addressA)))
  report.check('окно получило событие «список чатов изменился»', chatEvents === 1, String(chatEvents))
  await b.markRead(idB, entries[0].pos)
  report.check('назад отметка не двигается', (await unread(b, addressA)) === 1 && chatEvents === 1)
  await b.markRead(idB, entries[2].pos)
  report.check('видел всё: непрочитанных нет', (await unread(b, addressA)) === 0)
  await b.markRead(idB, -1)
  await b.markRead(idB, 'три')
  await b.markRead(idB, 1e9)
  await a.send(idA, 'четыре')
  const next = await h.until(async () => (await unread(b, addressA)) === 1)
  report.check('негодные отметки ничего не сломали: новое сообщение снова считается', next, String(await unread(b, addressA)))

  // ---------------------------------------------------------------
  report.step('3. Собственный ответ значит «прочитано»')
  await b.send(idB, 'ответ')
  report.check('Боб ответил, не ставя отметки: непрочитанных нет', (await unread(b, addressA)) === 0)
  const atAlice = await h.until(async () => (await unread(a, addressB)) === 1)
  report.check('у Алисы его ответ — одно непрочитанное', atAlice)

  // ---------------------------------------------------------------
  report.step('4. Счётчик и отметка переживают перезапуск')
  await a.send(idA, 'пять')
  await a.send(idA, 'шесть')
  await h.until(async () => (await unread(b, addressA)) === 2)
  await h.calmChat([[a, idA], [b, idB]])
  await b.close()
  b = await start('b')
  report.check('после перезапуска те же два непрочитанных', (await unread(b, addressA)) === 2, String(await unread(b, addressA)))
  report.check('предел счёта: дальше него лента не читается', (await b.chats.get(idB).feed.unread(b.identity, { limit: 1 })).count === 1)
  await b.markRead(idB, await lastPos(b, idB))
  await b.close()
  b = await start('b')
  report.check('после отметки и ещё одного перезапуска их нет', (await unread(b, addressA)) === 0)

  // ---------------------------------------------------------------
  report.step('5. У второго устройства счётчик свой')
  secrets.b2 = h.pairWith(b)
  const b2 = await start('b2')
  await h.until(async () => {
    const list = (await b.listDevices()).devices
    return list.length === 2 && list.every((d) => d.account === 'active' && d.chats.every((x) => x.state === 'active'))
  }, 30000)
  const idB2 = ((await chatWith(b2, addressA)) || {}).id
  await h.until(async () => (await feed(b2, idB2)).length === 7)
  const old = await feed(b2, idB2)
  report.check('подключённое устройство получило прежнюю переписку', old.length === 7 && old.every((m) => m.history))
  // Устройство входит в чат не сразу. Здесь лента собрана так, словно последние два сообщения написаны, когда оно уже
  // было подключено, а в чат ещё не вошло
  const probe = async (app, id, since) => {
    const line = new Feed(app.db, 'probe', { me: { identity: app.identity, since } })
    await line.ready()
    await line.add(app.chats.get(id).now.base, { first: true })
    const entries = await line.read({ limit: 50, me: app.identity })
    line.close()
    return entries
  }
  const seam = old[old.length - 2].ts
  const parted = await probe(b2, idB2, seam)
  report.check('написанное после подключения — не история, хотя в чат устройство вошло позже', parted.length === 7 && parted.every((m) => m.history === m.ts < seam) && parted[0].history && !parted[6].history, parted.map((m) => m.history).join())
  report.check('она непрочитанной не считается: человек читал её на первом', (await unread(b2, addressA)) === 0, String(await unread(b2, addressA)))
  await h.calmChat([[a, idA], [b, idB], [b2, idB2]])
  await a.send(idA, 'семь')
  const both = await h.until(async () => (await unread(b, addressA)) === 1 && (await unread(b2, addressA)) === 1)
  report.check('новое сообщение Алисы непрочитано на обоих устройствах Боба', both)
  await b.markRead(idB, await lastPos(b, idB))
  await h.sleep(500)
  report.check(
    'Боб прочёл на первом: на втором счётчик прежний, отметка между устройствами не передаётся',
    (await unread(b, addressA)) === 0 && (await unread(b2, addressA)) === 1,
    (await unread(b, addressA)) + ' и ' + (await unread(b2, addressA))
  )
  await b.send(idB, 'ответ с первого')
  const cleared = await h.until(async () => (await unread(b2, addressA)) === 0)
  report.check('Боб ответил с первого: на втором непрочитанных нет', cleared, String(await unread(b2, addressA)))

  // ---------------------------------------------------------------
  report.step('6. Написанное до входа по приглашению считается')
  const c = await start('c')
  const addressC = c.profile().address
  const second = await a.createChat(addressC)
  await a.send(second.id, 'пока тебя не было, раз')
  await a.send(second.id, 'пока тебя не было, два')
  const idC = (await c.acceptInvite(second.invite)).id
  await h.until(async () => (await feed(c, idC)).length === 2, 30000)
  const waiting = await feed(c, idC)
  report.check('Вера вошла и получила оба сообщения как историю', waiting.length === 2 && waiting.every((m) => m.history))
  report.check('и по времени они не новость: другого устройства в этом чате у неё нет', (await probe(c, idC, 0)).every((m) => m.history))
  report.check('для неё они непрочитанные: она их нигде не видела', (await unread(c, addressA)) === 2, String(await unread(c, addressA)))

  // ---------------------------------------------------------------
  report.step('7. Число непрочитанных и последнее из них — об одном и том же')
  await c.markRead(idC, await lastPos(c, idC))
  // Список чатов читает сначала последнее сообщение, потом непрочитанные. Пришедшее между этими чтениями в число уже
  // входило, и уведомления считали его сказанным, а новостью чата оставалось прежнее: о сообщении не говорил никто
  const line = c.chats.get(idC).feed
  const counting = line.unread
  line.unread = async (...args) => {
    line.unread = counting
    await a.send(second.id, 'между чтениями')
    await h.until(async () => (await feed(c, idC)).length === 3)
    return line.unread(...args)
  }
  const torn = await chatWith(c, addressA)
  report.check('сообщение пришло, пока читали список: оно и в числе, и в новости чата', torn.unread === 1 && torn.news.text === 'между чтениями', torn.unread + ', ' + torn.news.text)

  // ---------------------------------------------------------------
  report.step('8. Новый чат приняли на первом устройстве')
  const fresh = await c.createChat(addressB)
  await c.send(fresh.id, 'до ответа')
  const taken = (await b.acceptInvite(fresh.invite)).id
  await c.send(fresh.id, 'сразу после')
  await h.until(async () => (await feed(b, taken)).length === 2, 30000)
  const told = await h.until(async () => (await unread(b2, addressC)) === 2, 30000)
  report.check('на втором оба сообщения новые: их ещё никто не читал', told && (await chatWith(b2, addressC)).news.history === false, String(await unread(b2, addressC)))

  await a.close()
  await b.close()
  await b2.close()
  await c.close()
  await testnet.destroy()
  await h.cleanup(root, [])
}
