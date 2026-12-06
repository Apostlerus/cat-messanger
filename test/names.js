// Проверка «Имена людей».
//
// Ядра приложения (core/messenger.js) в одном процессе: два устройства Алисы, Боб и Вера.
// Соединяются через Hyperswarm с местными узлами DHT, как в test/messenger.js.
//
// Что проверяется: человек называет себя сам, и это имя видит собеседник; собеседника можно
// подписать по-своему, и подпись не выходит за свои устройства; имя и подписи доходят до второго
// своего устройства; устройство с устаревшими сведениями новое имя не затирает; негодные имена
// модель отвергает одинаково у всех. Отдельной строкой — что имя ничего не доказывает.
const createTestnet = require('hyperdht/testnet')
const path = require('path')
const Messenger = require('../core/messenger')
const chat = require('../core/chat')
const { isName } = require('../core/base')
const { createSecret } = require('../core/identity')
const h = require('./helpers')

const HOUR = 60 * 60 * 1000
// Знак, который разворачивает направление письма: в именах он не допускается
const RLO = String.fromCharCode(0x202e)

const chatWith = async (app, address) => (await app.listChats()).find((c) => c.peer === address) || null
// Имена собеседника в списке чатов: «подпись|как он называет себя»
const shown = async (app, address) => {
  const found = await chatWith(app, address)
  return found === null ? null : found.contactName + '|' + found.peerName
}
// Как личность названа в базе чата на этом устройстве; null — записи нет
const inChat = async (app, id, identity) => {
  const record = (await chat.profiles(app.chats.get(id).base)).find((p) => p.key === identity)
  return record === undefined ? null : record.name
}
const refusal = async (action) => {
  try {
    await action()
    return null
  } catch (err) {
    return err.message
  }
}

module.exports = async function namesCheck(report) {
  const root = h.tmpRoot('names')
  const testnet = await createTestnet(3)
  const secrets = { a1: await createSecret(), b: await createSecret(), c: await createSecret() }

  const start = async (name, extra = {}) => {
    const app = new Messenger({
      storage: path.join(root, name),
      secret: secrets[name],
      bootstrap: testnet.bootstrap,
      ackInterval: 100,
      deviceName: name,
      ...extra
    })
    await app.ready()
    return app
  }

  let a1 = await start('a1')
  let b = await start('b')
  let c = await start('c')
  const addressA = a1.profile().address
  const addressB = b.profile().address
  const addressC = c.profile().address
  const A = a1.profile().identity
  const B = b.profile().identity
  const created = await a1.createChat(addressB)
  const idA = created.id
  const idB = (await b.acceptInvite(created.invite)).id
  await h.until(async () => ((await chatWith(b, addressA)) || {}).state === 'ready', 30000)

  // ---------------------------------------------------------------
  report.step('1. Пока имён нет, в списке чатов только адрес')
  report.check('своего имени у Алисы нет', a1.profile().name === '')
  report.check('у чата нет ни подписи, ни имени собеседника', (await shown(a1, addressB)) === '|' && (await shown(b, addressA)) === '|')
  report.check('в базе чата записей об именах нет', (await chat.profiles(a1.chats.get(idA).base)).length === 0)

  // ---------------------------------------------------------------
  report.step('2. Алиса называет себя, Боб это видит')
  let chatEvents = 0
  b.on('chats', () => chatEvents++)
  await a1.setName('  Алиса \n  Кузнецова ')
  report.check('лишние пробелы и перевод строки из имени убраны', a1.profile().name === 'Алиса Кузнецова', a1.profile().name)
  report.check('к возврату имя уже записано в чат', (await inChat(a1, idA, A)) === 'Алиса Кузнецова')
  const seen = await h.until(async () => (await shown(b, addressA)) === '|Алиса Кузнецова')
  report.check('у Боба чат подписан именем Алисы', seen, String(await shown(b, addressA)))
  report.check('окно Боба получило событие «список чатов изменился»', chatEvents > 0)
  report.check('у самой Алисы собеседник по-прежнему без имени', (await shown(a1, addressB)) === '|')
  await b.setName('Боб')
  const back = await h.until(async () => (await shown(a1, addressB)) === '|Боб')
  report.check('Боб назвал себя, Алиса это видит', back)
  const before = a1.account.local.length
  await a1.setName('Алиса Кузнецова')
  report.check('то же имя второй раз в личную базу не пишется', a1.account.local.length === before)

  // ---------------------------------------------------------------
  report.step('3. Имя задано раньше, чем появился чат')
  await c.setName('Вера')
  const second = await a1.createChat(addressC)
  report.check('создатель чата записал в него своё имя сразу', (await inChat(a1, second.id, A)) === 'Алиса Кузнецова')
  const idC = (await c.acceptInvite(second.invite)).id
  await h.until(async () => ((await chatWith(c, addressA)) || {}).state === 'ready', 30000)
  const history = await h.until(async () => (await shown(c, addressA)) === '|Алиса Кузнецова')
  report.check('Вера вошла по приглашению и видит имя Алисы', history, String(await shown(c, addressA)))
  const joined = await h.until(async () => (await shown(a1, addressC)) === '|Вера')
  report.check('своё имя Вера дописала в чат сама, как только вошла', joined, String(await shown(a1, addressC)))

  // ---------------------------------------------------------------
  report.step('4. Подпись собеседника видна только своим устройствам')
  await b.renameContact(addressA, 'Саша')
  report.check('к возврату чат у Боба подписан по-своему, имя Алисы тоже известно', (await shown(b, addressA)) === 'Саша|Алиса Кузнецова')
  await h.calmChat([[a1, idA], [b, idB]])
  const inView = []
  for await (const entry of a1.chats.get(idA).base.view.createReadStream({ gte: 'contact', lt: 'contacu' })) inView.push(entry.key)
  report.check('в базу чата подпись не попала', inView.length === 0 && (await chat.profiles(a1.chats.get(idA).base)).length === 2)
  report.check('Алиса о подписи не знает', (await shown(a1, addressB)) === '|Боб')
  await b.renameContact(addressC, 'Вера с работы')
  const third = await b.createChat(addressC)
  report.check(
    'подписать можно и того, с кем чата ещё нет: новый чат сразу с подписью',
    (await shown(b, addressC)) === 'Вера с работы|',
    String(await shown(b, addressC))
  )
  report.check('себя подписать нельзя', /собственный адрес/.test(String(await refusal(() => b.renameContact(addressB, 'я')))))
  report.check('не адрес не принимается', /не адрес/.test(String(await refusal(() => b.renameContact('abc', 'кто-то')))))
  await b.renameContact(addressA, '')
  report.check('пустая подпись снимает прежнюю: остаётся имя, которым назвалась Алиса', (await shown(b, addressA)) === '|Алиса Кузнецова')
  await b.renameContact(addressA, 'Саша')

  // ---------------------------------------------------------------
  report.step('5. Второе устройство Алисы')
  secrets.a2 = h.pairWith(a1)
  let a2 = await start('a2')
  await h.until(async () => {
    const list = (await a1.listDevices()).devices
    return list.length === 2 && list.every((d) => d.account === 'active' && d.chats.every((x) => x.state === 'active'))
  }, 30000)
  const idA2 = ((await chatWith(a2, addressB)) || {}).id
  report.check('своё имя оно узнало из личной базы', await h.until(() => a2.profile().name === 'Алиса Кузнецова'), a2.profile().name)
  report.check('имена собеседников в его списке чатов те же', (await shown(a2, addressB)) === '|Боб' && (await shown(a2, addressC)) === '|Вера')
  await a1.renameContact(addressB, 'Борис')
  report.check('подпись, данная на первом устройстве, дошла до второго', await h.until(async () => (await shown(a2, addressB)) === 'Борис|Боб'))
  await a2.renameContact(addressB, 'Боря')
  report.check('подпись, изменённая на втором, дошла до первого', await h.until(async () => (await shown(a1, addressB)) === 'Боря|Боб'))
  const devices = (await a1.listDevices()).devices
  report.check(
    'в «Моих устройствах» чаты названы так же',
    devices[0].chats.map((x) => x.name).sort().join() === 'Боря,Вера',
    devices[0].chats.map((x) => x.name).join()
  )
  await a2.setName('Алиса')
  report.check('имя, изменённое на втором устройстве, видно на первом', await h.until(() => a1.profile().name === 'Алиса'))
  report.check('и у Боба', await h.until(async () => (await shown(b, addressA)) === 'Саша|Алиса'))

  // ---------------------------------------------------------------
  report.step('6. Устройство с устаревшим именем новое не затирает')
  await h.calmChat([[a1, idA], [a2, idA2], [b, idB]])
  await a2.close()
  await a1.setName('Алиса-один')
  await h.until(async () => (await shown(b, addressA)) === 'Саша|Алиса-один')
  await h.calmChat([[a1, idA], [b, idB]])
  await a1.close()
  // Второе устройство включается без первого, и часы на нём отстают на час.
  // Чат оно получает от Боба, а личную базу получить не от кого
  a2 = await start('a2', { now: () => Date.now() - HOUR })
  const caught = await h.until(async () => (await inChat(a2, idA2, A)) === 'Алиса-один', 30000)
  report.check('второе устройство получило от Боба чат с новым именем', caught)
  report.check('в его личной базе имя прежнее: первого устройства в сети нет', a2.profile().name === 'Алиса')
  await h.sleep(1500)
  report.check(
    'прежнее имя в чат оно не вернуло',
    (await inChat(a2, idA2, A)) === 'Алиса-один' && (await shown(b, addressA)) === 'Саша|Алиса-один',
    String(await shown(b, addressA))
  )
  await a2.setName('Алиса-два')
  report.check(
    'имя, заданное на нём позже, новее, хотя его часы отстают',
    await h.until(async () => (await shown(b, addressA)) === 'Саша|Алиса-два'),
    String(await shown(b, addressA))
  )
  await h.calmChat([[a2, idA2], [b, idB]])
  a1 = await start('a1')
  report.check('первое устройство вернулось и приняло имя второго', await h.until(() => a1.profile().name === 'Алиса-два', 30000), a1.profile().name)
  await h.sleep(1500)
  report.check('своё прежнее имя оно обратно не записало', (await shown(b, addressA)) === 'Саша|Алиса-два' && a2.profile().name === 'Алиса-два')

  // ---------------------------------------------------------------
  report.step('7. С отозванного устройства имена не меняют')
  await h.calmChat([[a1, idA], [a2, idA2], [b, idB]])
  await a1.revokeDevice(a2.profile().device)
  const learned = await h.until(() => a2.profile().revoked !== null, 30000)
  report.check('второе устройство узнало, что отозвано', learned)
  report.check('своё имя с него не сменить', /отозвано/.test(String(await refusal(() => a2.setName('Самозванец')))))
  report.check('подпись собеседнику с него не дать', /отозвано/.test(String(await refusal(() => a2.renameContact(addressB, 'Кто-то')))))
  // Пустое имя — тоже запись: так имя снимают
  await a1.setName('')
  report.check(
    'пустое имя снимает прежнее: у Боба остаётся только его подпись',
    await h.until(async () => (await shown(b, addressA)) === 'Саша|'),
    String(await shown(b, addressA))
  )
  report.check('у самой Алисы имени больше нет', a1.profile().name === '')
  await a1.setName('Алиса-три')
  report.check('с оставшегося устройства имя меняется', await h.until(async () => (await shown(b, addressA)) === 'Саша|Алиса-три'))

  // ---------------------------------------------------------------
  report.step('8. Что модель не принимает')
  report.check(
    'годные имена: буквы любых алфавитов, пробелы внутри, смайлики',
    ['Алиса', 'Jean-Luc Picard', '李小龙', 'Аня 🙂', 'x'.repeat(64)].every(isName)
  )
  report.check(
    'негодные: пустое, длиннее 64 знаков, с переводом строки, с пробелом по краю, с разворотом письма',
    ['', 'x'.repeat(65), 'Боб\nАдмин', ' Боб', 'Боб ', 'Боб' + RLO + 'нимдА', 42, null].every((name) => !isName(name))
  )
  report.check('длинное имя приложение не берёт', /длиннее 64/.test(String(await refusal(() => b.setName('x'.repeat(65))))))
  report.check('имя с разворотом письма тоже', /не допускаются/.test(String(await refusal(() => b.setName('Боб' + RLO + 'нимдА')))))

  // Боб с изменённым приложением пишет в базу чата мимо проверок ядра
  const baseB = b.chats.get(idB).base
  const baseA = a1.chats.get(idA).base
  const far = Date.now() + 24 * HOUR
  const bad = [
    { type: 'profile', name: 'x'.repeat(65), ts: far },
    { type: 'profile', name: 'Боб\nАдмин', ts: far },
    { type: 'profile', name: ' Боб', ts: far },
    { type: 'profile', name: 'Боб' + RLO + 'нимдА', ts: far },
    { type: 'profile', name: 42, ts: far },
    { type: 'profile', name: 'Без времени' },
    { type: 'profile', name: 'Время строкой', ts: String(far) },
    { type: 'profile', name: 'Время дробью', ts: far + 0.5 },
    { type: 'profile', name: 'Время в минус', ts: -1 },
    { type: 'profile', name: 'Старое имя', ts: 1 }
  ]
  for (const op of bad) await baseB.append(op)
  await h.calmChat([[a1, idA], [b, idB]])
  const same = async () => JSON.stringify(await chat.profiles(baseA)) === JSON.stringify(await chat.profiles(baseB))
  report.check(
    'десять негодных записей имени отвергнуты: Боб остался Бобом',
    (await inChat(a1, idA, B)) === 'Боб' && (await inChat(b, idB, B)) === 'Боб',
    String(await inChat(a1, idA, B))
  )
  report.check('у Алисы и у Боба записи об именах в чате совпадают', await same())

  await baseB.append({ type: 'profile', identity: A, name: 'Не Алиса', ts: far })
  await h.until(async () => (await inChat(a1, idA, B)) === 'Не Алиса')
  report.check(
    'назвать можно только себя: запись «для Алисы» переименовала самого Боба',
    (await inChat(a1, idA, A)) === 'Алиса-три' && (await inChat(a1, idA, B)) === 'Не Алиса',
    (await inChat(a1, idA, A)) + ' / ' + (await inChat(a1, idA, B))
  )
  await baseB.append({ type: 'profile', name: 'Алиса-три', ts: far + 1 })
  const twin = await h.until(async () => (await shown(a1, addressB)) === 'Боря|Алиса-три')
  report.check(
    'ОТКРЫТЫЙ ВОПРОС: имя ничего не доказывает. Боб назвался именем Алисы, и модель это приняла: отличает его только адрес',
    twin && (await same()),
    String(await shown(a1, addressB))
  )

  // То же в личной базе: устройство пишет в неё мимо проверок ядра
  await b.account.append({ type: 'contact', identity: B, name: 'я сам', ts: far })
  await b.account.append({ type: 'contact', identity: 'не ключ', name: 'кто-то', ts: far })
  await b.account.append({ type: 'profile', name: 'x'.repeat(65), ts: far })
  await b.reconcile()
  report.check(
    'личная база не приняла подпись самому себе, подпись без ключа и длинное имя',
    !b.snapshot.contacts.has(B) && b.snapshot.contacts.size === 2 && b.profile().name === 'Боб',
    b.snapshot.contacts.size + ' подписей, имя ' + b.profile().name
  )

  // ---------------------------------------------------------------
  report.step('9. Перезапуск без сети: имена читаются с диска')
  await h.calmChat([[a1, idA], [b, idB]])
  await a1.close()
  await a2.close()
  await c.close()
  await b.close()
  b = await start('b')
  report.check('своё имя на месте', b.profile().name === 'Боб', b.profile().name)
  report.check(
    'подписи и имена собеседников на месте',
    (await shown(b, addressA)) === 'Саша|Алиса-три' && (await shown(b, addressC)) === 'Вера с работы|',
    (await shown(b, addressA)) + ' / ' + (await shown(b, addressC))
  )

  await b.close()
  await testnet.destroy()
  await h.cleanup(root, [])
  void idC
  void third
}
