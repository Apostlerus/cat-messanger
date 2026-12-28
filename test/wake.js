// Проверка «Kot проснулся» (core/messenger.js, _awoke).
//
// Телефон или ноутбук засыпает вместе с Kot. Собеседники тем временем рвут связь со своей стороны, трижды
// не дозваниваются и больше не ищут, а у проснувшегося соединения числятся живыми. До 0.31.0 написанное за время сна
// приходило через 15 секунд, если связь когда-то начал он сам, а если собеседник — через минуты.
//
// Сон изображает второй процесс, который замирает целиком: на пакеты никто не отвечает, а часы идут. В Bare его нет,
// и там проверяется только то, какие соединения закрываются.
const path = require('path')
const { createSecret } = require('../core/identity')
const Messenger = require('../core/messenger')
const h = require('./helpers')

// Собеседник молчащего держит 13 секунд, а сном сеть считает перерыв от 15
const SLEEP = 22 * 1000
// На проверку соединений уходит 3,2 секунды, потом поиск и встреча. Занятому компьютеру нужно больше
const SOON = 10 * 1000
const BEFORE = 'Перед сном'
const MISSED = 'Пока ты спал'

// Kot запущен давно: пять поисков, которые он делает после запуска, позади
const settled = (app) => (app.turn = 1000)
const has = async (app, id, text) => (await app.readFeed(id)).entries.some((one) => one.text === text)

// Второй процесс — телефон. Входит в чаты, засыпает и говорит, через сколько после пробуждения дошло написанное
async function sleeper({ storage, secret, bootstrap }) {
  const app = new Messenger({ storage, secret, bootstrap, ackInterval: 100, deviceName: 'телефон' })
  await app.ready()
  const chats = []
  process.on('message', async ({ invite, sleep }) => {
    if (invite) {
      const { id } = await app.acceptInvite(invite)
      await h.until(() => has(app, id, BEFORE), 60000)
      chats.push(id)
      process.send({ met: true })
    } else {
      settled(app)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, sleep)
      const woke = Date.now()
      const waits = chats.map(async (id) => ((await h.until(() => has(app, id, MISSED), 40000)) ? Date.now() - woke : null))
      process.send({ waits: await Promise.all(waits) })
    }
  })
  process.send({ address: app.profile().address })
}

async function wakeCheck(report) {
  const w = await h.world('wake')
  let child = null
  try {
    report.step('1. Какие соединения закрываются')
    const a = await w.start('a')
    let b = await w.start('b')
    const made = await a.createChat(b.profile().address)
    const { id } = await b.acceptInvite(made.invite)
    await a.send(made.id, BEFORE)
    await h.until(() => has(b, id, BEFORE), 30000)
    const only = () => [...b.links.keys()][0]
    const first = only()
    b.swarm.dht.emit('wakeup')
    await h.sleep(4500)
    report.check('перевели часы: собеседник откликнулся, и соединение прежнее', first !== undefined && !first.destroyed && only() === first)

    const last = first.rawStream.packetsReceived
    Object.defineProperty(first.rawStream, 'packetsReceived', { get: () => last })
    b.swarm.dht.emit('wakeup')
    const dropped = await h.until(() => first.destroyed, 8000)
    report.check('на соединении тишина: оно закрыто, собеседники нашлись снова', dropped && (await h.until(() => only() !== undefined && only() !== first, 20000)))
    await a.send(made.id, 'Снова здесь')
    report.check('и переписка идёт', await h.until(() => has(b, id, 'Снова здесь'), 20000))
    if (h.isBare) return report.note('настоящий сон — только в Node')

    report.step('2. Телефон спал ' + SLEEP / 1000 + ' секунды, а Kot у всех запущен давно')
    const about = { storage: path.join(w.root, 'phone'), secret: await createSecret(), bootstrap: w.bootstrap }
    child = require('child_process').fork(__filename, { env: { ...process.env, KOT_SLEEPER: JSON.stringify(about) } })
    const told = []
    child.on('message', (message) => told.push(message))
    const hear = async (key, count = 1) => {
      const about = () => told.filter((message) => key in message)
      if (!(await h.until(() => about().length >= count, 90000))) throw new Error('телефон не сказал: ' + key)
      return about()[0][key]
    }
    const address = await hear('address')
    const chats = []
    for (const app of [a, b]) {
      const { id, invite } = await app.createChat(address)
      await app.send(id, BEFORE)
      child.send({ invite })
      chats.push(id)
    }
    await hear('met', 2)
    // Связь с первым компьютером начал телефон. Второй перезапустился, когда телефон был в сети, и начал её сам
    await w.stop('b')
    b = await w.start('b')
    const pcs = [a, b]
    const met = (count) => h.until(() => pcs.every((app) => app.links.size === count), 40000)
    report.check('все трое на связи', await met(2))
    for (const app of pcs) {
      settled(app)
      // Трижды не дозвонившись, компьютер сдаётся. Здесь — сразу: ждать этого пришлось бы минуту
      for (const info of app.links.values()) info.reconnect(false)
    }
    child.send({ sleep: SLEEP })
    report.check('телефон замер — компьютеры связь разорвали', await met(1))
    for (const [i, app] of pcs.entries()) await app.send(chats[i], MISSED)
    const waits = await hear('waits')
    const spent = waits.map((ms) => (ms === null ? 'не пришло' : (ms / 1000).toFixed(1) + ' с')).join(' и ')
    report.check('проснулся — написанное за время сна пришло сразу, кто бы ни начинал связь', waits.every((ms) => ms !== null && ms < SOON), spent)
  } finally {
    if (child !== null) {
      const gone = new Promise((resolve) => child.once('exit', resolve))
      child.kill()
      await gone
    }
    await w.end()
  }
}

if (typeof process !== 'undefined' && process.env.KOT_SLEEPER !== undefined && require.main === module) sleeper(JSON.parse(process.env.KOT_SLEEPER))

module.exports = wakeCheck
