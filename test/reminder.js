// Проверка «Напоминание о молчащих устройствах».
//
// Каждое устройство ставит в личной базе отметку «я в сети»: при запуске и дальше не чаще раза
// в сутки. Устройство, чья отметка старше порога (14 дней), считается давно молчащим, и приложение
// напоминает о нём, пока отзыв ещё может подтвердиться.
//
// Ждать две недели проверка не может, поэтому часы у ядер подменены: время двигает сама проверка.
const createTestnet = require('hyperdht/testnet')
const path = require('path')
const Messenger = require('../core/messenger')
const { createSecret } = require('../core/identity')
const h = require('./helpers')

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

module.exports = async function reminderCheck(report) {
  const root = h.tmpRoot('reminder')
  const testnet = await createTestnet(3)
  const secrets = { a1: await createSecret() }
  // Одни часы на всех: «сейчас» для обоих устройств
  const clock = { now: Date.UTC(2026, 11, 1, 12, 0, 0) }

  const start = async (name) => {
    const app = new Messenger({
      storage: path.join(root, name),
      secret: secrets[name],
      bootstrap: testnet.bootstrap,
      ackInterval: 100,
      deviceName: name,
      silentAfter: 14 * DAY,
      now: () => clock.now
    })
    await app.ready()
    return app
  }
  const deviceOf = async (app, key) => (await app.listDevices()).devices.find((d) => d.device === key)
  const days = (ms) => Math.round(ms / DAY) + ' дн.'

  // ---------------------------------------------------------------
  report.step('1. Оба устройства живы')
  let a1 = await start('a1')
  secrets.a2 = h.pairWith(a1)
  let a2 = await start('a2')
  const dev1 = a1.profile().device
  const dev2 = a2.profile().device
  const t0 = clock.now
  const marked = await h.until(async () => {
    const list = (await a1.listDevices()).devices
    return list.length === 2 && list.every((d) => d.account === 'active' && d.seen === t0)
  }, 30000)
  report.check('у обоих устройств есть отметка «в сети» с временем запуска', marked)
  report.check('напоминать не о чем', (await a1.listDevices()).devices.every((d) => !d.silent))

  clock.now = t0 + 6 * HOUR
  await a1.reconcile()
  await a2.reconcile()
  await h.sleep(500)
  report.check(
    'через шесть часов новой отметки нет: она ставится не чаще раза в сутки',
    (await a1.listDevices()).devices.every((d) => d.seen === t0)
  )

  clock.now = t0 + 26 * HOUR
  await a1.reconcile()
  await a2.reconcile()
  const refreshed = await h.until(async () => (await a1.listDevices()).devices.every((d) => d.seen === t0 + 26 * HOUR), 30000)
  report.check('через сутки с лишним отметки обновились, первое устройство видит отметку второго', refreshed)

  // ---------------------------------------------------------------
  report.step('2. Второе устройство замолчало')
  await a2.close()
  const silentSince = clock.now
  clock.now = silentSince + 13 * DAY
  await a1.reconcile()
  report.check('тринадцать дней молчания: напоминания ещё нет', (await deviceOf(a1, dev2)).silent === false)

  let events = 0
  a1.on('devices', () => events++)
  clock.now = silentSince + 15 * DAY
  await a1.reconcile()
  const silent = await deviceOf(a1, dev2)
  report.check('пятнадцать дней: устройство помечено как давно молчащее', silent.silent === true, 'молчит ' + days(clock.now - silent.seen))
  report.check('ядро сообщило окну, что список устройств изменился', events > 0)
  report.check('само работающее устройство молчащим не считается', (await deviceOf(a1, dev1)).silent === false)

  // ---------------------------------------------------------------
  report.step('3. Молчавшее устройство вернулось')
  a2 = await start('a2')
  const back = await h.until(async () => (await deviceOf(a1, dev2)).silent === false, 30000)
  report.check('его отметка обновилась, напоминание на первом устройстве пропало', back)
  const own = await a2.listDevices()
  report.check(
    'само оно пока о других не напоминает: его сведения могли устареть',
    own.quiet === true && own.devices.every((d) => !d.silent)
  )

  // ---------------------------------------------------------------
  report.step('4. Устройство, которое само долго не включали')
  await a1.close()
  await a2.close()
  clock.now += 20 * DAY
  a1 = await start('a1') // второе так и не появилось
  let list = await a1.listDevices()
  report.check(
    'сразу после перерыва оно о втором не напоминает, хотя отметка второго старше порога',
    list.quiet === true && list.devices.every((d) => !d.silent),
    'отметке второго ' + days(clock.now - list.devices.find((d) => d.device === dev2).seen)
  )
  clock.now += DAY + 1
  await a1.reconcile()
  list = await a1.listDevices()
  report.check(
    'через сутки в сети, если второе так и не появилось, напоминает',
    list.quiet === false && list.devices.find((d) => d.device === dev2).silent === true
  )

  // ---------------------------------------------------------------
  report.step('5. Напоминание привело к отзыву; устройств у человека два')
  await a1.revokeDevice(dev2)
  await h.sleep(2000)
  const revoked = await deviceOf(a1, dev2)
  report.check('после отзыва напоминание пропало', revoked.silent === false)
  report.check(
    'отзыв в личной базе ждёт подтверждения: голосующих в ней два, а в сети одно',
    revoked.account === 'revoking' && revoked.revoke === 'pending',
    revoked.account
  )
  await a1.renameDevice('Оставшееся')
  report.check('личной базой при этом можно пользоваться', (await deviceOf(a1, dev1)).name === 'Оставшееся')

  a2 = await start('a2')
  const done = await h.until(async () => (await deviceOf(a1, dev2)).revoke === 'done', 30000)
  report.check('когда отзываемое устройство появилось в сети, отзыв подтвердился', done)

  await a1.close()
  await a2.close()
  await testnet.destroy()
  await h.cleanup(root, [])
}
