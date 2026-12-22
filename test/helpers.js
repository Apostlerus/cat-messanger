// Общие помощники проверок: временные хранилища, связь двух устройств без сети,
// ожидание синхронизации, учёт результатов. Перенесены из пробы (messenger-spike/lib/util.js).
//
// Проверки идут и в Node 22, и в Bare, поэтому здесь нет ничего, что есть только в Node.
const Corestore = require('corestore')
const crypto = require('hypercore-crypto')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const { createSecret, openSecret, createPairing, pairingRequest, finishPairing } = require('../core/identity')

const isBare = typeof Bare !== 'undefined'
const DATA = path.join(__dirname, '..', '.data', 'check')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function exit(code) {
  if (isBare) Bare.exit(code)
  else process.exit(code)
}

// Случайный хвост — для одновременных прогонов: одного времени мало, два процесса попадали в одну папку
function tmpRoot(name) {
  const tail = b4a.toString(crypto.randomBytes(4), 'hex')
  const root = path.join(DATA, name + '-' + (isBare ? 'bare' : 'node') + '-' + Date.now() + '-' + tail)
  fs.mkdirSync(root, { recursive: true })
  return root
}

async function makeStore(root, name) {
  const store = new Corestore(path.join(root, name))
  await store.ready()
  return store
}

// Человек с одним устройством: личность и справка о первом устройстве
async function newPerson() {
  const me = openSecret(await createSecret())
  return { identityPublicKey: me.identityPublicKey, device: me.device }
}

// Ещё одно устройство того же человека: справку ему подписывает уже принятое устройство
function secondDevice(first) {
  const IdentityKey = require('keet-identity-key')
  const keyPair = crypto.keyPair()
  const proof = IdentityKey.attestDevice(keyPair.publicKey, first.keyPair, first.proof)
  return { keyPair, proof }
}

// Подключает к личности приложения app (core/messenger.js) ещё одно устройство тем же путём,
// что и человек: запрос нового устройства, ответ принятого. Возвращает секрет нового устройства
function pairWith(app) {
  const pending = createPairing()
  return finishPairing(pending, app.attestDevice(pairingRequest(pending)))
}

// Соединяет два устройства напрямую, как будто они встретились в сети.
// Возвращает функцию, которая рвёт связь (устройство «ушло из сети»).
// delay — задержка сети в одну сторону, мс. Без неё ответ приходит мгновенно, и часть ошибок не видна
function link(a, b, { delay = 0 } = {}) {
  const s1 = a.replicate(true)
  const s2 = b.replicate(false)
  s1.on('error', () => {})
  s2.on('error', () => {})
  if (delay === 0) {
    s1.pipe(s2).pipe(s1)
  } else {
    carry(s1, s2, delay)
    carry(s2, s1, delay)
  }
  return function unlink() {
    s1.destroy()
    s2.destroy()
  }
}

// Переносит данные с задержкой, строго в том порядке, в каком они вышли
function carry(from, to, delay) {
  const queue = []
  let timer = null
  const wait = () => {
    timer = setTimeout(() => {
      timer = null
      while (queue.length > 0 && queue[0].at <= Date.now()) {
        const { data } = queue.shift()
        if (!to.destroying) to.write(data)
      }
      if (queue.length > 0) wait()
    }, Math.max(1, queue[0].at - Date.now()))
  }
  from.on('data', (data) => {
    queue.push({ at: Date.now() + delay, data })
    if (timer === null) wait()
  })
  from.on('close', () => {
    clearTimeout(timer)
    queue.length = 0
    to.destroy()
  })
}

async function fingerprint(base) {
  await base.update()
  return base.length + ':' + b4a.toString(await base.hash(), 'hex')
}

// Ждёт, пока все устройства придут к одному и тому же состоянию и оно перестанет меняться
async function settle(bases, { timeout = 20000, quiet = 4, pause = 120 } = {}) {
  const started = Date.now()
  let last = null
  let same = 0
  while (Date.now() - started < timeout) {
    const prints = []
    for (const base of bases) prints.push(await fingerprint(base))
    const agree = prints.every((p) => p === prints[0])
    if (agree && prints[0] === last) same++
    else same = 0
    last = agree ? prints[0] : null
    if (same >= quiet) return
    await sleep(pause)
  }
  throw new Error('Устройства не сошлись за ' + timeout + ' мс')
}

// Ждёт, пока чат у названных ядер приложения (core/messenger.js) сойдётся и затихнет: последние
// записи каждого устройства дошли до остальных. Нужно перед выключением устройства, после которого
// порядок закрепляют двое из трёх. Если последняя запись уходящего дошла не до всех, голосование
// изредка останавливается (test/multi.js, шаг 15). pairs: [[ядро, id чата у него], ...]
async function calmChat(pairs, opts = {}) {
  try {
    await settle(pairs.map(([app, id]) => app.chats.get(id).base), { timeout: 30000, ...opts })
    return true
  } catch {
    return false
  }
}

// Ждёт, пока одно устройство перестанет меняться (когда сравнивать не с кем)
async function calm(base, { timeout = 10000, quiet = 4 } = {}) {
  const started = Date.now()
  let last = null
  let same = 0
  while (Date.now() - started < timeout) {
    const print = await fingerprint(base)
    same = print === last ? same + 1 : 0
    last = print
    if (same >= quiet) return
    await sleep(120)
  }
}

// Ждёт, пока условие станет истинным. Возвращает false, если не дождались
async function until(condition, timeout = 15000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (await condition()) return true
    await sleep(100)
  }
  return false
}

async function cleanup(root, closables) {
  for (const item of closables) {
    try {
      await item.close()
    } catch {}
  }
  try {
    fs.rmSync(root, { recursive: true, force: true })
  } catch {}
}

// Несколько ядер приложения (core/messenger.js) в одном процессе, соединённых через Hyperswarm с местными узлами DHT.
// «Не на связи» здесь значит «выключено»: порядок встреч задаёт порядок запусков.
//   opts  параметры ядра сверх обычных
async function world(name, opts = {}) {
  const createTestnet = require('hyperdht/testnet')
  const Messenger = require('../core/messenger')
  const root = tmpRoot(name)
  const testnet = await createTestnet(3)
  const secrets = {}
  const running = new Map()
  const warnings = []
  const w = {
    root,
    secrets,
    warnings,
    bootstrap: testnet.bootstrap,
    async start(who) {
      if (!secrets[who]) secrets[who] = await createSecret()
      const app = new Messenger({
        storage: path.join(root, who),
        secret: secrets[who],
        bootstrap: testnet.bootstrap,
        ackInterval: 100,
        deviceName: who,
        ...opts
      })
      app.on('warning', (text) => warnings.push(who + ': ' + text))
      await app.ready()
      running.set(who, app)
      return app
    },
    async stop(...names) {
      for (const who of names) {
        await running.get(who).close()
        running.delete(who)
      }
    },
    // Подключает устройство who через via и ждёт, пока оба примут друг друга
    async pair(who, via) {
      secrets[who] = pairWith(via)
      const app = await w.start(who)
      const key = app.profile().device
      await until(async () => ((await w.device(via, key)) || {}).account === 'active' && (await w.device(app, key)) !== undefined, 30000)
      return app
    },
    device: async (app, key) => (await app.listDevices()).devices.find((d) => d.device === key),
    // Каналы смены ключа чатов от app к устройству other по базе key (core/handover.js)
    links: (app, other, key) => app.handover.met().filter((link) => link.key === key && link.device === other.deviceKey),
    async end() {
      await w.stop(...running.keys())
      await testnet.destroy()
      await cleanup(root, [])
    }
  }
  return w
}

// Начало картинки вида mime с размерами width × height: ровно то, что из неё читает core/imagesize.js. Дальше
// в проверках идут случайные байты: ядро картинок не рисует, но без годного заголовка их не принимает
function pictureHead(mime, width = 1, height = 1) {
  const be = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
  if (mime === 'image/png') return b4a.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, ...be(width), ...be(height), 8, 6, 0, 0, 0])
  if (mime === 'image/jpeg') return b4a.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3])
  if (mime === 'image/gif') return b4a.concat([b4a.from('GIF89a'), b4a.from([width & 255, width >> 8, height & 255, height >> 8, 0, 0, 0, 0x3b])])
  throw new Error('нет заголовка для ' + mime)
}

// Живой GIF 64 × 64 в два кадра, по умолчанию красный и синий, по полсекунды. Настоящий: его показывают и окно, и телефон
function blinkingGif(first = [220, 20, 20], second = [20, 40, 220]) {
  const side = 64
  // Сжатие GIF без сжатия: каждые две точки таблица начинается заново, и код всегда в три бита
  const frame = (color) => {
    const codes = []
    for (let i = 0; i < side * side; i += 2) codes.push(4, color, color)
    codes.push(5)
    const bytes = []
    let bits = 0
    let count = 0
    for (const code of codes) {
      bits |= code << count
      count += 3
      while (count >= 8) {
        bytes.push(bits & 255)
        bits >>= 8
        count -= 8
      }
    }
    if (count > 0) bytes.push(bits)
    const blocks = []
    for (let i = 0; i < bytes.length; i += 255) blocks.push(Math.min(255, bytes.length - i), ...bytes.slice(i, i + 255))
    return b4a.from([0x21, 0xf9, 4, 0, 50, 0, 0, 0, 0x2c, 0, 0, 0, 0, side, 0, side, 0, 0, 2, ...blocks, 0])
  }
  return b4a.concat([b4a.from('GIF89a'), b4a.from([side, 0, side, 0, 0xf0, 0, 0, ...first, ...second]), b4a.from([0x21, 0xff, 11]), b4a.from('NETSCAPE2.0'), b4a.from([3, 1, 0, 0, 0]), frame(0), frame(1), b4a.from([0x3b])])
}

// Учёт проверок: печатает строку и запоминает результат
function createReport(title) {
  let failed = 0
  let passed = 0
  console.log('\n=== ' + title + ' ===')
  return {
    step(text) {
      console.log('\n' + text)
    },
    check(text, ok, detail = '') {
      if (ok) passed++
      else failed++
      console.log((ok ? '  ДА   ' : '  НЕТ  ') + text + (detail ? '  (' + detail + ')' : ''))
      return ok
    },
    note(text) {
      console.log('       ' + text)
    },
    finish() {
      console.log('\nИтог: ' + (failed === 0 ? 'все проверки прошли, ' + passed : 'не прошло проверок: ' + failed))
      return failed
    }
  }
}

module.exports = {
  pictureHead,
  blinkingGif,
  isBare,
  exit,
  tmpRoot,
  makeStore,
  newPerson,
  secondDevice,
  pairWith,
  link,
  settle,
  calmChat,
  calm,
  until,
  cleanup,
  world,
  createReport,
  sleep
}
