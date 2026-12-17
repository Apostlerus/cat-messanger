// Проверка «Обновления по сети»: журнал выпусков, получение и сборка новой версии.
//
// Издатель (scripts/release/publisher.js) и ядра приложения в одном процессе, через Hyperswarm
// с местными узлами DHT. Вместо кода Kot — маленькая папка с такими же package.json и подпапками.
//
// Что делает с готовой папкой запускатель, проверяет scripts/updatetest.js на собранном приложении.
const createTestnet = require('hyperdht/testnet')
const crypto = require('hypercore-crypto')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const { createSecret } = require('../core/identity')
const { newer, isInnerPath, parseRelease } = require('../core/releases')
const { Publisher } = require('../scripts/release/publisher')
const h = require('./helpers')

const ELECTRON = '45.0.0'

// Папка кода: { путь: содержимое }
function writeCode(dir, version, files) {
  fs.rmSync(dir, { recursive: true, force: true })
  for (const [file, data] of Object.entries({ 'package.json': JSON.stringify({ name: 'kot', version }), ...files })) {
    const full = path.join(dir, ...file.split('/'))
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, data)
  }
}
const sameFile = (a, b) => b4a.equals(fs.readFileSync(a), fs.readFileSync(b))
const versionIn = (dir) => {
  try {
    return JSON.parse(b4a.toString(fs.readFileSync(path.join(dir, 'package.json')))).version
  } catch {
    return null
  }
}
async function until(test, timeout = 20000) {
  for (const started = Date.now(); Date.now() - started < timeout; await h.sleep(50)) if (await test()) return true
  return false
}
const refusal = (action) => action().then(
  () => null,
  (err) => err.message
)

module.exports = async function updatesCheck(report) {
  const root = h.tmpRoot('updates')
  const testnet = await createTestnet(3)
  const pair = crypto.keyPair()
  const release = path.join(root, 'release')
  const codeOf = (name) => path.join(root, 'app-' + name, 'kot')

  const base = { 'electron/main.js': 'main 1', 'core/a.js': crypto.randomBytes(200000), 'big/b.exe': crypto.randomBytes(3 * 1024 * 1024), 'empty.txt': '' }
  const v1 = { ...base }
  const v2 = { ...base, 'electron/main.js': 'main 2', 'new/русское имя.txt': 'новый файл' }
  delete v2['core/a.js']

  // Приложение на своём компьютере: своя папка программы, своя папка данных
  const secrets = new Map()
  const start = async (name, update = {}, bootstrap = testnet.bootstrap) => {
    if (!secrets.has(name)) secrets.set(name, await createSecret())
    const app = new Messenger({
      storage: path.join(root, 'data-' + name),
      secret: secrets.get(name),
      bootstrap,
      ackInterval: 100,
      deviceName: name,
      update: { key: publisher.key, root: path.join(root, 'app-' + name), version: versionIn(codeOf(name)), electron: ELECTRON, ...update }
    })
    app.seen = []
    app.on('update', (state) => app.seen.push(state.state))
    await app.ready()
    return app
  }
  const stateOf = (app) => app.updates.state()
  const reached = (app, state, version) => until(() => stateOf(app).state === state && stateOf(app).version === version)

  // ---------------------------------------------------------------
  report.step('1. Что считается выпуском')
  report.check('0.2.0 новее 0.1.9, 0.10.0 новее 0.9.0, та же и прежняя не новее', newer('0.2.0', '0.1.9') && newer('0.10.0', '0.9.0') && !newer('0.1.0', '0.1.0') && !newer('0.1.0', '0.1.1'))
  report.check('неверно записанная версия не новее никакой', !newer('9.9', '0.1.0') && !newer('v9.9.9', '0.1.0') && !newer(undefined, '0.1.0'))
  const outside = ['../x', 'a/../../x', '/etc/x', 'C:/x', 'a\\x', 'a//x', 'a/.', '', 'x.', 'a:b', 'a\0']
  report.check('путь за пределы папки приложения не принимается', outside.every((file) => !isInnerPath(file)) && isInnerPath('node_modules/@a/б в.js'))
  const entry = { kind: 'release', version: '1.0.0', electron: ELECTRON, notes: '', date: 1, store: 'a'.repeat(64), files: [{ path: 'package.json', size: 1, hash: 'b'.repeat(64), at: 0 }] }
  const parses = (change) => parseRelease(b4a.from(JSON.stringify({ ...entry, ...change }))) !== null
  const file = entry.files[0]
  report.check(
    'запись с неверным полем, путём, двойным именем или без package.json — не выпуск',
    parses({}) && !parses({ version: '1' }) && !parses({ files: [] }) && !parses({ files: [file, { ...file, path: '../x' }] }) &&
      !parses({ files: [file, { ...file, path: 'Package.json' }] }) && !parses({ files: [{ ...file, path: 'a.js' }] }) && !parses({ kind: 'start' })
  )

  // ---------------------------------------------------------------
  report.step('2. Издатель выпускает первую версию')
  let publisher = new Publisher({ dir: release, publicKey: pair.publicKey, bootstrap: testnet.bootstrap })
  await publisher.open()
  await publisher.start(pair)
  const source = path.join(root, 'source')
  writeCode(source, '0.1.0', v1)
  const first = await publisher.publish({ code: source, electron: ELECTRON, keyPair: pair })
  report.check('в журнал легли все файлы', first.total === 5 && first.added.files === 5, JSON.stringify(first))
  report.check('вторую такую же версию выпустить нельзя', /Уже выпущена версия 0\.1\.0/.test(await refusal(() => publisher.publish({ code: source, electron: ELECTRON, keyPair: pair }))))
  const before = publisher.log.length
  writeCode(source, '0.1.1', v1)
  const foreign = await refusal(() => publisher.publish({ code: source, electron: ELECTRON, keyPair: crypto.keyPair() }))
  report.check('с чужим ключом выпустить нельзя, журнал не вырос', foreign !== null && publisher.log.length === before, foreign)
  const secretSeed = pair.secretKey.subarray(0, 32)
  const filesIn = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  await publisher.serve()

  // ---------------------------------------------------------------
  report.step('3. Приложение той же версии, потом выходит новая')
  writeCode(codeOf('a'), '0.1.0', v1)
  let a = await start('a')
  await until(() => a.updates.log.length === publisher.log.length)
  await h.sleep(300)
  report.check('та же версия: ничего не скачивается, окну сказать нечего', stateOf(a).state === 'none' && a.seen.length === 0 && !fs.existsSync(path.join(root, 'app-a', 'kot.next')))
  report.check('раздающий не считается собеседником', a.links.size === 1 && a.peers().count === 0, 'соединений ' + a.links.size + ', на связи ' + a.peers().count)
  writeCode(source, '0.2.0', v2)
  const second = await publisher.publish({ code: source, electron: ELECTRON, notes: 'Стикеры', keyPair: pair })
  report.check('в журнал добавилось только изменившееся', second.added.files === 3 && second.added.bytes < 1000, JSON.stringify(second.added))
  report.check('работающее приложение узнало о новой версии само и собрало её', await reached(a, 'ready', '0.2.0'), a.seen.join(' → '))
  report.check('окну сказано, что нового', stateOf(a).notes === 'Стикеры' && a.seen.join() === 'loading,ready')
  const next = path.join(root, 'app-a', 'kot.next')
  const names = (dir) => filesIn(dir).map((f) => path.relative(dir, f)).sort().join()
  report.check('в собранной папке ровно файлы новой версии, байт в байт', names(next) === names(source) && filesIn(source).every((f) => sameFile(f, path.join(next, path.relative(source, f)))))
  report.check('работающая версия не тронута, недоделанной папки нет', versionIn(codeOf('a')) === '0.1.0' && !fs.existsSync(path.join(root, 'app-a', 'kot.part')))
  const have = a.updates.files.contiguousLength === 0 ? 'нет' : 'с начала ' + a.updates.files.contiguousLength
  let blocks = 0
  for (let i = 0; i < a.updates.files.length; i++) if (await a.updates.files.has(i)) blocks++
  report.check('скачано только недостающее, остальное взято у себя', blocks === 3, 'блоков ' + blocks + ' из ' + a.updates.files.length + ', подряд ' + have)
  await a.close()
  a = await start('a')
  report.check('после перезапуска готовая версия не собирается заново', (await reached(a, 'ready', '0.2.0')) && !a.seen.includes('loading'), a.seen.join(' → '))

  // ---------------------------------------------------------------
  report.step('4. Издателя в сети нет: новую версию отдаёт собеседник')
  writeCode(codeOf('b'), '0.1.0', v1)
  let b = await start('b', { key: 'f'.repeat(64) })
  const id = (await a.createChat(b.profile().address)).id
  await b.acceptInvite(await a.getInvite(id))
  await until(async () => (await b.listChats()).some((c) => c.state === 'ready'))
  await b.close()
  await publisher.close()
  report.check('секретного ключа в хранилище издателя нет', filesIn(release).every((f) => b4a.indexOf(fs.readFileSync(f), secretSeed) === -1))
  b = await start('b')
  report.check('собеседник получил версию по соединению чата', await reached(b, 'ready', '0.2.0'), b.seen.join(' → '))
  report.check('собеседник при этом считается: он не раздающий', b.peers().count === 1)
  await b.close()

  // ---------------------------------------------------------------
  report.step('5. Что не ставится')
  publisher = new Publisher({ dir: release, publicKey: pair.publicKey, bootstrap: testnet.bootstrap })
  await publisher.open()
  await publisher.serve()
  writeCode(codeOf('c'), '0.1.0', v1)
  let c = await start('c', { bad: '0.2.0' })
  await until(() => c.updates.log.length === publisher.log.length)
  await h.sleep(500)
  report.check('версия, которая уже не запустилась, второй раз не берётся', stateOf(c).state === 'none' && !fs.existsSync(path.join(root, 'app-c', 'kot.next')))
  writeCode(source, '0.3.0', { ...v2, 'electron/main.js': 'main 3' })
  await publisher.publish({ code: source, electron: ELECTRON, keyPair: pair })
  report.check('следующая за ней берётся', await reached(c, 'ready', '0.3.0'), c.seen.join(' → '))
  await c.close()
  writeCode(codeOf('c'), '0.4.0', v1)
  fs.rmSync(path.join(root, 'app-c', 'kot.next'), { recursive: true, force: true })
  c = await start('c')
  await until(() => c.updates.log.length === publisher.log.length)
  await h.sleep(500)
  report.check('версия старее работающей не ставится', stateOf(c).state === 'none' && !fs.existsSync(path.join(root, 'app-c', 'kot.next')))
  await c.close()

  // Подписано верно, но в журнале файлов лежит не то, что обещает запись
  const evil = JSON.parse(b4a.toString(await publisher.log.get(publisher.log.length - 1)))
  evil.version = '0.5.0'
  evil.files.find((f) => f.path === 'electron/main.js').hash = 'c'.repeat(64)
  await publisher.log.append(b4a.from(JSON.stringify(evil)), { keyPair: pair })
  writeCode(codeOf('d'), '0.1.0', v1)
  const d = await start('d')
  await until(() => d.seen.includes('loading') && stateOf(d).state === 'none')
  report.check('файл не сошёлся с отпечатком: версия не собрана, приложение работает', stateOf(d).state === 'none' && !fs.existsSync(path.join(root, 'app-d', 'kot.next')), d.seen.join(' → '))

  writeCode(source, '0.6.0', { ...v2, 'electron/main.js': 'main 6' })
  await publisher.publish({ code: source, electron: '46.0.0', keyPair: pair })
  report.check('собрана под другой Electron: окну сказано скачать сборку целиком', (await reached(d, 'manual', '0.6.0')) && !fs.existsSync(path.join(root, 'app-d', 'kot.next')), d.seen.join(' → '))
  await d.skipUpdate('0.6.0')
  report.check('и такую можно пропустить: о ней больше не напоминают', await reached(d, 'skipped', '0.6.0'), d.seen.join(' → '))
  await d.close()

  // ---------------------------------------------------------------
  report.step('6. Закрытие посреди загрузки и потеря хранилища издателя')
  writeCode(source, '0.7.0', { ...v2, 'big/b.exe': crypto.randomBytes(30 * 1024 * 1024) })
  await publisher.publish({ code: source, electron: ELECTRON, keyPair: pair })
  writeCode(codeOf('e'), '0.1.0', v1)
  let e = await start('e')
  await until(() => stateOf(e).state === 'loading' && e.updates.files !== null && e.updates.files.length > 0)
  await h.sleep(150)
  const started = Date.now()
  const interrupted = stateOf(e).state
  await e.close()
  report.check('закрытие посреди загрузки не зависает, недоделанное не выдаётся за готовое', interrupted === 'loading' && Date.now() - started < 5000 && !fs.existsSync(path.join(root, 'app-e', 'kot.next')), Date.now() - started + ' мс')
  e = await start('e')
  report.check('после перезапуска загрузка доводится до конца', (await reached(e, 'ready', '0.7.0')) && sameFile(path.join(root, 'app-e', 'kot.next', 'big', 'b.exe'), path.join(source, 'big', 'b.exe')))

  await publisher.close()
  fs.rmSync(release, { recursive: true, force: true })
  publisher = new Publisher({ dir: release, publicKey: pair.publicKey, bootstrap: testnet.bootstrap })
  await publisher.open()
  writeCode(source, '0.8.0', v2)
  const lost = await refusal(() => publisher.publish({ code: source, electron: ELECTRON, keyPair: pair }))
  report.check('хранилище издателя потеряно: в пустой журнал он не пишет', /Журнал выпусков пуст/.test(lost), lost)
  // Журнал есть у приложения e, но само оно в сеть себя не объявляет: издатель объявляется, а оно его находит.
  // Ищет оно раз в десять минут, здесь просим поискать сразу
  await publisher.serve()
  await e.updates.discovery.refresh()
  report.check('журнал вернулся от приложения, у которого он был', await publisher.recover(20000), 'записей ' + publisher.log.length)
  await publisher.publish({ code: source, electron: ELECTRON, keyPair: pair })
  report.check('выпуск после восстановления доходит', await reached(e, 'ready', '0.8.0'), e.seen.join(' → '))

  // ---------------------------------------------------------------
  report.step('7. Человек пропускает версию')
  const nextOf = path.join(root, 'app-e', 'kot.next')
  const skipFile = path.join(root, 'app-e', 'kot.skip')
  await e.skipUpdate('0.8.0')
  report.check(
    'пропущенная версия убрана из готовых: при запуске она не встанет',
    stateOf(e).state === 'skipped' && stateOf(e).version === '0.8.0' && !fs.existsSync(nextOf) && fs.readFileSync(skipFile, 'utf8') === '0.8.0',
    JSON.stringify(stateOf(e))
  )
  await e.close()
  e = await start('e')
  await until(() => e.updates.log.length === publisher.log.length)
  report.check(
    'после перезапуска она так и пропущена и заново не скачивается',
    (await reached(e, 'skipped', '0.8.0')) && !e.seen.includes('loading') && !fs.existsSync(nextOf),
    e.seen.join(' → ')
  )
  await e.skipUpdate(null)
  report.check('«всё-таки поставить»: версия собирается снова', (await reached(e, 'ready', '0.8.0')) && versionIn(nextOf) === '0.8.0' && !fs.existsSync(skipFile), e.seen.join(' → '))
  await e.skipUpdate('0.8.0')
  writeCode(source, '0.9.0', { ...v2, 'electron/main.js': 'main 9' })
  await publisher.publish({ code: source, electron: ELECTRON, notes: 'Голосовые', keyPair: pair })
  report.check('следующая за пропущенной приходит как обычно', (await reached(e, 'ready', '0.9.0')) && versionIn(nextOf) === '0.9.0' && stateOf(e).notes === 'Голосовые', e.seen.join(' → '))

  await a.close()
  await e.close()
  await publisher.close()
  await testnet.destroy()
}
