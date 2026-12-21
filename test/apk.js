// Проверка «Обновления на телефоне»: APK по кускам, выпуск для телефона и сборка нового APK из стоящего.
//
// Вместо настоящего APK — маленький архив ZIP с тем же устройством: большие файлы лежат с выравниванием, между ними
// мелкие, а перед списком файлов — подпись. Поставить готовый файл умеет только Android: это проверяют в эмуляторе
// (scripts/androidtest.js).
const createTestnet = require('hyperdht/testnet')
const crypto = require('hypercore-crypto')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const { createSecret } = require('../core/identity')
const { cutApk } = require('../core/apk')
const { parseRelease, hashPart, FILE_BLOCK } = require('../core/releases')
const { Publisher } = require('../scripts/release/publisher')
const h = require('./helpers')
const { phone } = require('./fakephone')

const ARM = 'android-arm64'
const ALIGN = 16384

// Архив без сжатия, как APK: { имя: содержимое }. Библиотеки (lib/) выровнены. Нужен и проверке команд выпуска
// (scripts/releasetest.js)
function zip(files) {
  const parts = []
  const list = []
  let at = 0
  const put = (part) => {
    parts.push(part)
    at += part.byteLength
  }
  const head = (size, fields) => {
    const out = b4a.alloc(size)
    for (const [where, width, value] of fields) for (let i = 0; i < width; i++) out[where + i] = (value >>> (8 * i)) & 255
    return out
  }
  for (const [name, content] of Object.entries(files)) {
    const title = b4a.from(name)
    const data = b4a.from(content)
    const plain = at + 30 + title.byteLength
    const extra = name.startsWith('lib/') ? (ALIGN - (plain % ALIGN)) % ALIGN : 0
    list.push(b4a.concat([head(46, [[0, 4, 0x02014b50], [20, 4, data.byteLength], [24, 4, data.byteLength], [28, 2, title.byteLength], [42, 4, at]]), title]))
    put(head(30, [[0, 4, 0x04034b50], [18, 4, data.byteLength], [22, 4, data.byteLength], [26, 2, title.byteLength], [28, 2, extra]]))
    put(title)
    put(b4a.alloc(extra))
    put(data)
  }
  put(crypto.randomBytes(4000)) // подпись: своя у каждой сборки
  const from = at
  for (const one of list) put(one)
  put(head(22, [[0, 4, 0x06054b50], [8, 2, list.length], [10, 2, list.length], [12, 4, at - from], [16, 4, from]]))
  return b4a.concat(parts)
}

const same = (a, b) => b4a.equals(fs.readFileSync(a), fs.readFileSync(b))
async function until(test, timeout = 20000) {
  for (const started = Date.now(); Date.now() - started < timeout; await h.sleep(50)) if (await test()) return true
  return false
}
const refusal = (action) => action().then(
  () => null,
  (err) => err.message
)

module.exports = async function apkCheck(report) {
  const root = h.tmpRoot('apk')
  const testnet = await createTestnet(3)
  const pair = crypto.keyPair()
  const write = (name, files) => {
    const file = path.join(root, name + '.apk')
    fs.writeFileSync(file, zip(files))
    return file
  }

  // Движок и библиотека от версии к версии те же, код и манифест — свои
  const engine = crypto.randomBytes(1024 * 1024 + 77)
  const library = crypto.randomBytes(300000)
  const content = (version, code = 200000) => ({
    'AndroidManifest.xml': 'версия ' + version,
    'classes.dex': crypto.randomBytes(code),
    'lib/arm64-v8a/libbare-kit.so': engine,
    'lib/arm64-v8a/libsodium.so': library,
    'assets/мелочь.txt': 'одно и то же',
    'assets/kot.bundle': crypto.randomBytes(code - 30000)
  })
  const v1 = write('v1', content('0.1.0'))
  const v2 = write('v2', content('0.2.0', 260001))

  // ---------------------------------------------------------------
  report.step('1. APK режется на куски')
  const cuts = await cutApk(v1)
  const end = cuts[cuts.length - 1]
  report.check('куски идут подряд и покрывают весь файл', cuts[0].start === 0 && cuts.every((cut, i) => i === 0 || cut.start === cuts[i - 1].start + cuts[i - 1].size) && end.start + end.size === fs.statSync(v1).size)
  report.check('у каждого большого файла свой кусок', [200000, engine.byteLength, library.byteLength, 170000].every((size) => cuts.some((cut) => cut.size === size)) && cuts.length === 9, cuts.map(({ size }) => size).join())
  const hashes = async (file) => Promise.all((await cutApk(file)).map(({ start, size }) => hashPart(file, start, size)))
  const first = await hashes(v1)
  const changed = await cutApk(v2)
  const second = await hashes(v2)
  const fresh = changed.filter((_, i) => !first.includes(second[i])).map(({ size }) => size)
  const freshBytes = fresh.reduce((sum, size) => sum + size, 0)
  report.check('файл перед библиотеками вырос, выравнивание поехало, а куски с ними прежние', fresh.length > 0 && !fresh.includes(engine.byteLength) && !fresh.includes(library.byteLength) && freshBytes < 600000, 'изменилось ' + fresh.join())
  const notZip = path.join(root, 'мусор')
  fs.writeFileSync(notZip, crypto.randomBytes(300000))
  const broken = path.join(root, 'битый')
  const bytes = fs.readFileSync(v1)
  fs.writeFileSync(broken, b4a.concat([bytes.subarray(0, 100000), bytes.subarray(200000)]))
  fs.writeFileSync(path.join(root, 'пустой'), '')
  report.check('не APK, пустой и испорченный файл — отказ', (await refusal(() => cutApk(notZip))) !== null && (await refusal(() => cutApk(broken))) !== null && (await refusal(() => cutApk(path.join(root, 'пустой')))) !== null)

  // ---------------------------------------------------------------
  report.step('2. Телефон в записи о выпуске')
  const piece = { size: 5, hash: 'b'.repeat(64), at: 0 }
  const own = { version: '0.9.0', notes: 'телефон', date: 1, files: [piece] }
  const entry = { kind: 'release', version: '1.0.0', electron: '45.0.0', notes: 'компьютер', date: 2, store: 'a'.repeat(64), files: [{ path: 'package.json', ...piece }], others: { [ARM]: own } }
  const seen = (data, platform = ARM) => parseRelease(b4a.from(JSON.stringify(data)), platform)
  const withPhone = (change) => seen({ ...entry, others: { [ARM]: { ...own, ...change } } })
  report.check('у телефона своя версия и свои слова о ней, компьютер их не видит', seen(entry).version === '0.9.0' && seen(entry).notes === 'телефон' && seen(entry, 'win32-x64').version === '1.0.0' && seen(entry, 'linux-x64') === null && seen(entry, 'android-x64') === null)
  report.check(
    'записано неверно — не выпуск',
    withPhone({ version: '1' }) === null && withPhone({ files: [] }) === null && withPhone({ files: null }) === null && withPhone({ files: [{ ...piece, size: 0 }] }) === null && withPhone({ files: [{ ...piece, hash: 'x' }] }) === null &&
      withPhone({ files: [{ ...piece, at: -1 }] }) === null && withPhone({ files: [null] }) === null && withPhone({ files: [{ ...piece, size: 400 * 1024 * 1024 }, { ...piece, size: 400 * 1024 * 1024 }] }) === null && withPhone({ notes: 5 }) === null && seen({ ...entry, others: null }) === null
  )

  // ---------------------------------------------------------------
  report.step('3. Новая версия приходит на телефон')
  const publisher = new Publisher({ dir: path.join(root, 'release'), publicKey: pair.publicKey, bootstrap: testnet.bootstrap })
  await publisher.open()
  await publisher.start(pair)
  const source = path.join(root, 'source')
  const release = (version, apk, notes = '') => {
    fs.mkdirSync(source, { recursive: true })
    fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: 'kot', version }))
    return publisher.publish({ code: source, electron: '45.0.0', apks: apk === null ? {} : { [ARM]: apk }, notes, keyPair: pair })
  }
  const apps = []
  const secrets = new Map()
  // Телефон: стоит apk версии version. metered и fit отвечают за систему
  const start = async (name, version, apk, update = {}) => {
    if (!secrets.has(name)) secrets.set(name, await createSecret())
    const app = new Messenger({
      storage: path.join(root, 'data-' + name),
      secret: secrets.get(name),
      bootstrap: testnet.bootstrap,
      ackInterval: 100,
      deviceName: name,
      update: { key: publisher.key, root: path.join(root, 'phone-' + name), version, platform: ARM, apk, ...update }
    })
    app.seen = []
    app.states = []
    app.on('update', (state) => {
      app.seen.push(state.state)
      app.states.push(state)
    })
    await app.ready()
    apps.push(app)
    return app
  }
  const stop = (app) => {
    apps.splice(apps.indexOf(app), 1)
    return app.close()
  }
  const stateOf = (app) => app.updates.state()
  const reached = (app, state, version, timeout) => until(() => stateOf(app).state === state && stateOf(app).version === version, timeout)
  const dirOf = (name) => fs.readdirSync(path.join(root, 'phone-' + name)).sort().join()
  const blocksIn = async (app) => {
    let count = 0
    for (let i = 0; i < app.updates.files.length; i++) if (await app.updates.files.has(i)) count++
    return count
  }

  try {
    const one = await release('0.1.0', v1)
    report.check('в журнал лёг весь APK', one.phone.bytes === fs.statSync(v1).size && one.phone.files === cuts.length, JSON.stringify(one.phone))
    await publisher.serve()
    let a = await start('a', '0.1.0', v1)
    await until(() => a.updates.log.length === publisher.log.length)
    await h.sleep(300)
    report.check('та же версия: ничего не скачивается', stateOf(a).state === 'none' && a.seen.length === 0)
    const two = await release('0.2.0', v2, 'Обновления')
    report.check('во второй раз лёг не весь APK: движок и библиотека там уже есть', two.phone.bytes === freshBytes, JSON.stringify(two.phone))
    report.check('телефон собрал новый APK сам', await reached(a, 'ready', '0.2.0'), a.seen.join(' → '))
    report.check('байт в байт, и рядом ничего лишнего', dirOf('a') === 'kot-0.2.0.apk' && same(a.updateFile(), v2), dirOf('a'))
    report.check('окну сказано, что нового и сколько скачать', stateOf(a).notes === 'Обновления' && a.states[0].state === 'loading' && a.states[0].total === two.phone.bytes, JSON.stringify(a.states[0]))
    const need = fresh.reduce((sum, size) => sum + Math.ceil(size / FILE_BLOCK), 0)
    const got = await blocksIn(a)
    report.check('скачано только изменившееся', got === need, 'блоков ' + got + ' из ' + a.updates.files.length)

    // Собеседник, у которого обновление уже есть, отдаёт его дальше
    let b = await start('b', '0.1.0', v1, { key: 'f'.repeat(64) })
    const { id } = await a.createChat(b.profile().address)
    await b.acceptInvite(await a.getInvite(id))
    await until(async () => (await b.listChats()).some((chat) => chat.state === 'ready'))
    await stop(b)
    await publisher.swarm.destroy()
    b = await start('b', '0.1.0', v1)
    report.check('издателя в сети нет: обновление пришло от собеседника', (await reached(b, 'ready', '0.2.0')) && same(b.updateFile(), v2), b.seen.join(' → '))
    await stop(b)
    await publisher.serve()

    await stop(a)
    a = await start('a', '0.1.0', v1)
    report.check('после перезапуска готовое не собирается заново', (await reached(a, 'ready', '0.2.0')) && !a.seen.includes('loading'), a.seen.join(' → '))
    fs.writeFileSync(a.updateFile(), 'испорчен')
    await a.redoUpdate()
    report.check('Android нашёл файл испорченным: он собран заново из того, что уже скачано', (await reached(a, 'ready', '0.2.0')) && same(a.updateFile(), v2) && (await blocksIn(a)) === need)
    await a.skipUpdate('0.2.0')
    report.check('пропустили — файла нет', (await reached(a, 'skipped', '0.2.0')) && dirOf('a') === 'kot.skip' && a.updateFile() === null, dirOf('a'))
    await a.skipUpdate(null)
    report.check('передумали — снова готов', (await reached(a, 'ready', '0.2.0')) && dirOf('a') === 'kot-0.2.0.apk')
    await stop(a)
    a = await start('a', '0.2.0', v2)
    report.check('новая версия встала: её файл убран', (await until(() => dirOf('a') === '')) && stateOf(a).state === 'none', dirOf('a'))
    await stop(a)

    // ---------------------------------------------------------------
    report.step('4. Мобильная сеть')
    let paid = true
    const net = { metered: async () => paid, retry: 400, lookAround: 100 }
    let c = await start('c', '0.1.0', v1, net)
    report.check('Kot не качает, а говорит, сколько в обновлении', (await reached(c, 'waiting', '0.2.0')) && stateOf(c).total - stateOf(c).done === two.phone.bytes && (await blocksIn(c)) === 0 && dirOf('c') === '', JSON.stringify(stateOf(c)))
    paid = false
    report.check('появился Wi-Fi — скачалось само', (await reached(c, 'ready', '0.2.0')) && same(c.updateFile(), v2), c.seen.join(' → '))
    paid = true
    await stop(c)
    c = await start('c', '0.1.0', v1, net)
    report.check('уже скачанному Wi-Fi не нужен', (await reached(c, 'ready', '0.2.0')) && !c.seen.includes('waiting'), c.seen.join(' → '))
    await stop(c)
    const d = await start('d', '0.1.0', v1, { ...net, retry: 60000 })
    await reached(d, 'waiting', '0.2.0')
    await d.fetchUpdate()
    report.check('человек разрешил — качаем и так', (await reached(d, 'ready', '0.2.0')) && same(d.updateFile(), v2), d.seen.join(' → '))
    await stop(d)

    // Большая версия: успеваем уйти с Wi-Fi посреди загрузки
    const v3 = write('v3', { ...content('0.3.0'), 'lib/arm64-v8a/libbig.so': crypto.randomBytes(60 * 1024 * 1024) })
    await release('0.3.0', v3)
    paid = false
    const e = await start('e', '0.1.0', v1, net)
    await until(() => stateOf(e).state === 'loading' && stateOf(e).done > 0)
    paid = true
    const paused = await reached(e, 'waiting', '0.3.0')
    const half = await blocksIn(e)
    await h.sleep(500)
    const still = await blocksIn(e)
    report.check('ушли с Wi-Fi посреди загрузки: она остановилась', paused && half > 0 && still === half && stateOf(e).done > 0 && stateOf(e).done < stateOf(e).total, half + ' блоков, ' + e.seen.join(' → '))
    paid = false
    report.check('вернулись — докачалось остальное', (await reached(e, 'ready', '0.3.0', 40000)) && same(e.updateFile(), v3), e.seen.join(' → '))
    await stop(e)

    // ---------------------------------------------------------------
    report.step('5. Что не ставится')
    const v4 = write('v4', content('0.4.0'))
    await release('0.4.0', v4)
    let tried = 0
    const refusing = { fit: async (file) => (tried++, same(file, v4) ? false : true) }
    let f = await start('f', '0.1.0', v1, refusing)
    report.check('телефон такой APK не примет: так и сказано, файла нет', (await reached(f, 'manual', '0.4.0')) && f.updateFile() === null && dirOf('f') === 'kot.bad', dirOf('f'))
    await stop(f)
    f = await start('f', '0.1.0', v1, refusing)
    report.check('и после перезапуска второй раз не собирается', (await reached(f, 'manual', '0.4.0')) && tried === 1)

    // Подписано верно, но в журнале лежит не то, что обещает запись
    const evil = JSON.parse(b4a.toString(await publisher.log.get(publisher.log.length - 1)))
    evil.version = evil.others[ARM].version = '0.5.0'
    evil.others[ARM].files[1].hash = 'c'.repeat(64)
    await publisher.log.append(b4a.from(JSON.stringify(evil)), { keyPair: pair })
    await until(() => f.seen.includes('loading') && stateOf(f).state === 'none')
    report.check('кусок не сошёлся с отпечатком: APK не собран', stateOf(f).state === 'none' && f.updateFile() === null && tried === 1, f.seen.join(' → '))
    let full = true
    f.updates.fit = async () => {
      if (full) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
      return true
    }
    f.updates.retry = 400
    const v6 = write('v6', content('0.6.0'))
    await release('0.6.0', v6)
    report.check('на телефоне нет места: так и сказано', (await reached(f, 'blocked', '0.6.0')) && f.updateFile() === null, f.seen.join(' → '))
    full = false
    report.check('место нашлось: обновление собралось само', (await reached(f, 'ready', '0.6.0')) && same(f.updateFile(), v6), f.seen.join(' → '))
    await stop(f)

    // ---------------------------------------------------------------
    report.step('6. Выпуск без телефона')
    const desktop = await release('0.7.0', null, 'Только компьютер')
    report.check('прежний APK остался в новой записи, и второй раз его не кладут', (await publisher.last()).version === '0.7.0' && (await publisher.last(ARM)).version === '0.6.0' && desktop.phone.files === 0)
    const g = await start('g', '0.1.0', v1)
    report.check('кто его ещё не забрал, получает его', (await reached(g, 'ready', '0.6.0')) && same(g.updateFile(), v6) && stateOf(g).notes === '', g.seen.join(' → '))
    await stop(g)

    // Стоящего APK не прочесть: качается всё
    const i = await start('i', '0.1.0', notZip)
    report.check('стоящего APK не прочесть: скачан весь новый', (await reached(i, 'ready', '0.6.0')) && same(i.updateFile(), v6) && i.states[0].total === fs.statSync(v6).size, i.seen.join(' → '))
    await stop(i)

    // ---------------------------------------------------------------
    report.step('7. Что видит и просит человек')
    const dir = path.join(root, 'host')
    fs.mkdirSync(dir)
    const p = phone(dir, { bootstrap: testnet.bootstrap, version: '0.1.0', apk: v1, update: { key: publisher.key, reserve: null, platform: ARM } })
    p.system.paid = true
    const act = (action) => p.ask('update', action)
    const news = async () => (await act('state')).result
    const turns = (state) => until(async () => (await news()).state === state)
    await p.host.start()
    report.check('личности ещё нет: об обновлениях ни слова', (await news()).state === 'none' && !(await act('check')).ok)
    await p.ask('setup', 'create')
    report.check('по мобильной сети Kot ждёт, и ставить ещё нечего', (await turns('waiting')) && !(await act('restart')).ok)
    const twin = phone(path.join(root, 'host-2'), { bootstrap: testnet.bootstrap, version: '0.1.0', apk: v1, update: { key: publisher.key, reserve: null, platform: ARM } })
    fs.mkdirSync(path.join(root, 'host-2'))
    twin.system.paid = true
    await twin.host.start()
    await twin.ask('setup', 'create')
    const told = async (state) => until(async () => (await twin.ask('update', 'state')).result.state === state)
    await told('waiting')
    twin.system.paid = false
    twin.host.visible(true)
    report.check('Kot открыли, а телефон уже в Wi-Fi: обновление пошло само, без кнопки', await told('ready'))
    await twin.host.close()
    await act('fetch')
    report.check('«Скачать» — качает, окно узнаёт об этом событием', (await turns('ready')) && p.events.some(({ event, data }) => event === 'update' && data.state === 'ready'))

    p.system.allowed = false
    report.check('Kot нельзя ставить приложения: сказано об этом, система не тронута', (await act('restart')).result.allow === true && (await news()).allow === true && p.system.installed.length === 0 && p.system.settings === 0)
    const settings = async (allowed) => {
      await act('allow')
      p.host.visible(false)
      p.system.allowed = allowed
      p.host.visible(true)
      await h.sleep(300)
    }
    await settings(false)
    report.check('вернулись из настроек и не разрешили — просьба на месте', p.system.settings === 1 && (await news()).allow === true && p.system.installed.length === 0)
    await settings(true)
    report.check('разрешили — установка пошла сама, системе отдан тот самый файл', p.system.installed.length === 1 && p.system.installed[0].version === '0.6.0' && b4a.equals(p.system.installed[0].bytes, fs.readFileSync(v6)) && (await news()).allow === undefined)
    p.host.visible(false)
    p.host.visible(true)
    await h.sleep(200)
    report.check('ещё раз сама она не начинается', p.system.installed.length === 1)

    const failed = (reason, message = '') => p.host.system('install', { reason, message })
    await failed('aborted')
    report.check('человек отказался в окне Android — обновление ждёт дальше, ошибки нет', (await news()).state === 'ready' && (await news()).trouble === undefined)
    await failed('storage')
    report.check('не хватило места — сказано об этом', /не хватает места/.test((await news()).trouble), (await news()).trouble)
    await act('restart')
    report.check('повторили — прежней ошибки на экране нет', p.system.installed.length === 2 && (await news()).trouble === undefined)
    await failed('invalid')
    report.check('файл испорчен: собран заново, и причина не забыта', (await turns('ready')) && /испорчен/.test((await news()).trouble) && same(path.join(dir, 'update', 'kot-0.6.0.apk'), v6), JSON.stringify(await news()))
    fs.rmSync(path.join(dir, 'update', 'kot-0.6.0.apk'))
    const lost = await act('restart')
    report.check('файл пропал — отказ, и он собирается снова', !lost.ok && /ещё раз/.test(lost.error) && (await turns('ready')) && fs.existsSync(path.join(dir, 'update', 'kot-0.6.0.apk')), lost.error)

    report.check('пропустили', (await act('skip')).ok && (await turns('skipped')) && !(await act('restart')).ok)
    report.check('передумали', (await act('unskip')).ok && (await turns('ready')))
    await p.ask('lock', 'set', { passcode: 'Кот-2026' })
    await p.ask('lock', 'lock')
    const before = p.events.length
    await failed('storage')
    report.check('под замком окно об обновлении не знает и поставить его не может', (await news()).state === 'none' && !(await act('restart')).ok && !p.events.slice(before).some(({ event }) => event === 'update') && p.system.installed.length === 2)
    await p.ask('lock', 'unlock', { passcode: 'Кот-2026' })
    report.check('открыли — оно на месте', (await news()).state === 'ready')
    await p.ask('lock', 'lock')
    await p.ask('lock', 'erase')
    report.check('данные стёрты — и новостей нет', (await news()).state === 'none')
    await p.host.close()

    // ---------------------------------------------------------------
    report.step('8. Ключ выпуска сменили')
    const reserve = crypto.keyPair()
    const reserveLog = b4a.toString(require('../core/releases').logKey(reserve.publicKey), 'hex')
    const k = await start('k', '0.1.0', v1, { reserve: reserveLog })
    await reached(k, 'ready', '0.6.0')
    const heir = crypto.keyPair()
    await publisher.appoint(reserve, b4a.toString(require('../core/releases').logKey(heir.publicKey), 'hex'))
    report.check('собранное от прежнего ключа выброшено', await until(() => dirOf('k') === ''), dirOf('k'))
    await stop(k)
  } finally {
    for (const app of [...apps]) await app.close()
    await publisher.close()
    await testnet.destroy()
  }
}

module.exports.zip = zip
