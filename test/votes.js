// Проверка «Закрепление порядка»: сообщение получает ✓✓ само, без следующего сообщения в чате.
//
// Порядок закрепляет большинство голосующих устройств. Голоса подаёт Autobase, и останавливается он
// в двух случаях. Оба исправлены в core/base.js:
//   1. Двое дважды подряд проголосовали одновременно, и Autobase считает новые голоса бесполезными.
//      Выход — толчок: пустая запись (nudge, keepVoting).
//   2. Устройство вошло в чат по сети с задержкой, посреди догона истории, и не считает собственные
//      подписи. У собеседника ✓✓, у него ✓ (countOwnVote).
const crypto = require('hypercore-crypto')
const { openChat, join, ops, messages } = require('../core/chat')
const { nudge } = require('../core/base')
const h = require('./helpers')

const fast = { quiet: 2, pause: 30 }
const ticks = (list) => list.map((m) => m.text + (m.fixed ? ' ✓✓' : ' ✓')).join(', ')
const allFixed = async (chat, count) => {
  const list = await messages(chat)
  return list.length === count && list.every((m) => m.fixed)
}

// Чат, в котором голосует size устройств: первое и третье — Алисы, второе и четвёртое — Боба
async function world(label, size, { ackInterval, delay = 0 }) {
  const root = h.tmpRoot(label)
  const encryptionKey = crypto.randomBytes(32)
  const closables = []
  const alice = await h.newPerson()
  const bob = await h.newPerson()
  const keys = [alice.device, bob.device, h.secondDevice(alice.device), h.secondDevice(bob.device)]
  const w = {
    chats: [],
    cuts: [],
    // Закрытая база закрывает и своё хранилище, поэтому для повторного открытия оно создаётся заново
    async open(i, interval) {
      const store = await h.makeStore(root, 'd' + i)
      const key = i === 0 && w.chats.length === 0 ? null : w.chats[0].key
      const chat = await openChat(store, { key, encryptionKey, ackInterval: interval })
      closables.push(chat, store)
      w.chats[i] = chat
      return chat
    },
    connect(list = w.chats) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) w.cuts.push(h.link(list[i], list[j], { delay }))
      }
    },
    cut() {
      for (const cut of w.cuts.splice(0)) cut()
    },
    // Просит устройства по очереди отдать голос, пока хоть одно что-то пишет. Нужно ли писать, решает Autobase
    async vote(list = w.chats) {
      for (let round = 0; round < 40; round++) {
        let wrote = false
        for (const chat of list) {
          const before = chat.local.length
          await chat.ack()
          if (chat.local.length !== before) wrote = true
          await h.settle(list, fast)
        }
        if (!wrote) return
      }
    },
    async enter(i) {
      w.cut()
      await w.open(i, ackInterval)
      w.connect()
      await h.settle(w.chats, fast)
      await join(w.chats[i], keys[i])
      await h.settle(w.chats, fast)
      if (ackInterval === 0) await w.vote()
    },
    done: () => h.cleanup(root, closables)
  }
  const first = await w.open(0, ackInterval)
  await first.append(ops.init(first, keys[0]))
  await first.append(ops.addMember(bob.identityPublicKey))
  for (let i = 1; i < size; i++) await w.enter(i)
  return w
}

// Двое пишут врозь, встречаются и дважды подряд голосуют, не видя голоса друг друга.
// Таймеров нет (ackInterval: 0), поэтому остановка получается каждый раз
async function stop(w) {
  const [a, b] = w.chats
  w.cut()
  for (const text of ['А: раз', 'А: два']) await a.append(ops.msg(text))
  for (const text of ['Б: раз', 'Б: два']) await b.append(ops.msg(text))
  w.connect()
  await h.settle(w.chats, fast)
  for (let i = 0; i < 2; i++) {
    w.cut()
    await a.ack()
    await b.ack()
    w.connect()
    await h.settle(w.chats, fast)
  }
  await w.vote()
}

async function model(report) {
  report.step('1. Двое голосовали одновременно: голосование стоит (модель без таймеров)')
  const w = await world('votes-1', 2, { ackInterval: 0 })
  const [a, b] = w.chats
  await stop(w)
  report.check('ничего не закреплено, и Autobase сам больше не голосует', (await messages(a)).every((m) => !m.fixed), ticks(await messages(a)))
  let pushes = 0
  for (let i = 0; i < 4 && !(await allFixed(a, 4)); i++) {
    if (await nudge(w.chats[i % 2])) pushes++
    await h.settle(w.chats, fast)
    await w.vote()
  }
  report.check('толчок от одного и толчок от другого — закреплено у обоих', (await allFixed(a, 4)) && (await allFixed(b, 4)) && pushes === 2, 'толчков ' + pushes)
  report.check('лишних сообщений в чате нет', (await messages(b)).length === 4, ticks(await messages(b)))
  report.check('когда всё закреплено, толчок ничего не пишет', !(await nudge(a)) && !(await nudge(b)))
  await a.append(ops.msg('А: три'))
  report.check('пока последняя запись базы своя, толчок ничего не пишет: нужен голос собеседника', !(await nudge(a)))
  await w.done()
}

async function itself(report) {
  report.step('2. Остановка лежит на диске: после открытия чат выходит из неё сам')
  const w = await world('votes-2', 2, { ackInterval: 0 })
  await stop(w)
  const before = (await messages(w.chats[0])).every((m) => !m.fixed)
  w.cut()
  for (const chat of w.chats) await chat.close()
  for (let i = 0; i < 2; i++) await w.open(i, 100)
  w.connect()
  const healed = await h.until(async () => (await allFixed(w.chats[0], 4)) && (await allFixed(w.chats[1], 4)), 15000)
  report.check('сообщения были не закреплены, а теперь у обоих ✓✓', before && healed, ticks(await messages(w.chats[0])))
  await w.done()
}

async function minority(report) {
  report.step('3. На связи двое из четырёх: большинства нет, и толчки кончаются')
  const w = await world('votes-3', 4, { ackInterval: 100 })
  w.cut()
  const pair = w.chats.slice(0, 2)
  await w.chats[2].close()
  await w.chats[3].close()
  w.connect(pair)
  for (let i = 0; i < 3; i++) await pair[i % 2].append(ops.msg('двое ' + i))
  const written = () => pair[0].local.length + pair[1].local.length
  const start = written()
  // Самая долгая пауза перед толчком — меньше полутора секунд при таком промежутке
  let last = -1
  let quiet = 0
  for (const end = Date.now() + 30000; Date.now() < end && quiet < 12; await h.sleep(250)) {
    quiet = written() === last ? quiet + 1 : 0
    last = written()
  }
  const list = await messages(pair[0])
  report.check('сообщения дошли, но не закреплены', list.length === 3 && list.every((m) => !m.fixed), ticks(list))
  report.check('пустые записи кончились, вечного обмена нет', quiet >= 12 && written() - start <= 30, 'записано ' + (written() - start))
  await w.done()
}

async function network(report) {
  report.step('4. Обычный разговор по сети с задержкой: ✓✓ у обоих без следующего сообщения')
  const w = await world('votes-4', 2, { ackInterval: 200, delay: 20 })
  const late = []
  for (let i = 1; i <= 6; i++) {
    const from = w.chats[i % 2]
    await from.append(ops.msg('сообщение ' + i))
    for (const [name, chat] of [['А', w.chats[0]], ['Б', w.chats[1]]]) {
      if (!(await h.until(() => allFixed(chat, i), 8000))) late.push(name + ' не дождался ' + i)
    }
  }
  report.check('шесть сообщений по очереди: у каждого ✓✓ раньше следующего', late.length === 0, late.join(', '))
  await w.done()
}

module.exports = async function votesCheck(report) {
  await model(report)
  await itself(report)
  await minority(report)
  await network(report)
}
