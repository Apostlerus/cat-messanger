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
const { newer, fits, isInnerPath, parseRelease, parseSwitch, logKey, FILE_BLOCK } = require('../core/releases')
const { Publisher } = require('../scripts/release/publisher')
const h = require('./helpers')

const ELECTRON = '45.0.0'

// Сжатие файлов Electron есть только в Node: в Bare те же проверки идут с несжатыми
const packing = h.isBare
  ? { pack: (file) => [fs.readFileSync(file)], unpack: (blocks) => blocks }
  : { pack: undefined, unpack: require('../worker/shell').unpack }

// Папка собранного приложения: Electron рядом с resources
function writeShell(dir, version, files) {
  fs.rmSync(dir, { recursive: true, force: true })
  for (const [file, data] of Object.entries({ version, 'resources/kot/package.json': '{}', ...files })) {
    const full = path.join(dir, ...file.split('/'))
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, data)
  }
}
const textOf = (file) => {
  try {
    return b4a.toString(fs.readFileSync(file))
  } catch {
    return null
  }
}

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
    app.progress = []
    app.on('update', (state) => {
      app.seen.push(state.state)
      app.progress.push(state)
    })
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
  const wordsOf = (change) => {
    const { notes, notesEn } = parseRelease(b4a.from(JSON.stringify({ ...entry, notes: 'Стикеры', ...change })))
    return notes + '|' + notesEn
  }
  report.check(
    'слова о версии на двух языках; без перевода или с негодным переводом выпуск остаётся выпуском',
    wordsOf({ notesEn: 'Stickers' }) === 'Стикеры|Stickers' && wordsOf({}) === 'Стикеры|' && wordsOf({ notesEn: 5 }) === 'Стикеры|' && wordsOf({ notesEn: 'x'.repeat(501) }) === 'Стикеры|'
  )
  const part = { path: 'version', size: 6, hash: 'b'.repeat(64), at: 1, blocks: 1, bytes: 9 }
  const shellOf = (shell) => (parseRelease(b4a.from(JSON.stringify({ ...entry, shell }))) || {}).shell
  report.check(
    'Electron в записи: лишние поля, путь в resources, без файла version — не берётся, а код выпуска остаётся',
    shellOf({ version: '46.0.0', files: [part] }).version === '46.0.0' && shellOf(undefined) === null && shellOf({ version: '46', files: [part] }) === null && shellOf({ version: '46.0.0', files: [] }) === null &&
      shellOf({ version: '46.0.0', files: [part, { ...part, path: 'resources/kot/package.json' }] }) === null && shellOf({ version: '46.0.0', files: [part, { ...part, path: '../x' }] }) === null &&
      shellOf({ version: '46.0.0', files: [{ ...part, path: 'Kot.exe' }] }) === null && shellOf({ version: '46.0.0', files: [{ ...part, blocks: -1 }] }) === null
  )
  const plain = { electron: '45.0.0', shell: null }
  const both = { electron: '45.0.0', shell: { version: '46.1.0' } }
  report.check(
    'код работает в своём Electron, в самом раннем и между ними, а в более старом и более новом — нет',
    fits(plain, '45.0.0') && !fits(plain, '45.0.1') && fits(both, '45.0.0') && fits(both, '45.9.9') && fits(both, '46.1.0') && !fits(both, '44.9.9') && !fits(both, '46.1.1')
  )
  const LINUX = 'linux-x64'
  const one = (name, at = 0) => ({ ...file, path: name, at })
  const mixed = { ...entry, files: [one('package.json'), one('a.js'), one('win.node')], others: { [LINUX]: { electron: '45.5.0', without: ['win.node', 'a.js'], files: [one('a.js', 7), one('linux.node')] } } }
  const seen = (data, platform) => parseRelease(b4a.from(JSON.stringify(data)), platform)
  const listed = (release) => (release === null ? null : release.files.map((each) => each.path + ':' + each.at).join())
  report.check(
    'Windows видит в записи своё, Linux — общее без лишнего и со своим',
    listed(seen(mixed)) === 'package.json:0,a.js:0,win.node:0' && seen(mixed).electron === ELECTRON && listed(seen(mixed, LINUX)) === 'package.json:0,a.js:7,linux.node:0' && seen(mixed, LINUX).electron === '45.5.0',
    listed(seen(mixed, LINUX))
  )
  const linuxWith = (change) => seen({ ...mixed, others: { [LINUX]: { ...mixed.others[LINUX], ...change } } }, LINUX)
  report.check(
    'для этой системы ничего нет, двойное имя, путь наружу, без package.json — не выпуск',
    seen(entry, LINUX) === null && seen(mixed, 'darwin-arm64') === null && seen(mixed, 'constructor') === null && linuxWith({ without: [] }) === null && linuxWith({ files: [one('../x')] }) === null &&
      linuxWith({ without: ['package.json', 'a.js', 'win.node'] }) === null && linuxWith({ files: null }) === null && linuxWith({}) !== null
  )
  report.check(
    'запись запасного ключа читается, чужая и испорченная — нет',
    parseSwitch(b4a.from(JSON.stringify({ kind: 'key', releaseKey: 'a'.repeat(64) }))) === 'a'.repeat(64) && parseSwitch(b4a.from(JSON.stringify({ kind: 'key', releaseKey: 'a' }))) === null &&
      parseSwitch(b4a.from(JSON.stringify(entry))) === null && parseSwitch(b4a.from('{')) === null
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
  const second = await publisher.publish({ code: source, electron: ELECTRON, notes: 'Стикеры', notesEn: 'Stickers', keyPair: pair })
  report.check('в журнал добавилось только изменившееся', second.added.files === 3 && second.added.bytes < 1000, JSON.stringify(second.added))
  report.check('работающее приложение узнало о новой версии само и собрало её', await reached(a, 'ready', '0.2.0'), a.seen.join(' → '))
  report.check('окну сказано, что нового, на обоих языках', stateOf(a).notes === 'Стикеры' && stateOf(a).notesEn === 'Stickers' && a.seen.join() === 'loading,ready')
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
  report.check('перевода нет — в состоянии о нём ни слова', !('notesEn' in stateOf(e)) && stateOf(e).notes === 'Голосовые', JSON.stringify(stateOf(e)))

  await a.close()
  await e.close()
  await publisher.close()

  // ---------------------------------------------------------------
  report.step('8. Вместе с версией приходит новый Electron')
  const releaseOf = (options) => new Publisher({ publicKey: pair.publicKey, bootstrap: testnet.bootstrap, pack: packing.pack, ...options })
  publisher = releaseOf({ dir: release })
  await publisher.open()
  await publisher.serve()
  const built = path.join(root, 'built')
  // Часть файла сжимается, часть нет: и то и другое должно дойти байт в байт
  const engine = { 'Kot.exe': b4a.concat([crypto.randomBytes(400000), b4a.alloc(3000000, 'кот')]), 'locales/ru.pak': 'слова', 'пусто.bin': '' }
  writeShell(built, '46.0.0', engine)
  const shellNext = (name) => path.join(root, 'app-' + name, 'shell.next')
  const dirs = (name) => fs.readdirSync(path.join(root, 'app-' + name)).sort().join()
  const probes = []
  const probing = (answer) => ({ unpack: packing.unpack, probePause: 50, probe: async (dir) => (probes.push(names(dir)), answer) })
  const startNew = (name, options) => start(name, { ...probing(true), ...options })

  writeCode(codeOf('f'), '0.9.0', v2)
  let f = await startNew('f')
  writeCode(source, '1.0.0', { ...v2, 'electron/main.js': 'main 10' })
  const noDir = await refusal(() => publisher.publish({ code: source, electron: '46.0.0', base: ELECTRON, keyPair: pair }))
  report.check('Electron сменился, а папки сборки нет: издатель отказывается', /Electron сменился/.test(noDir), noDir)
  const tenth = await publisher.publish({ code: source, electron: '46.0.0', base: ELECTRON, shell: built, keyPair: pair })
  report.check('издатель положил Electron в журнал, папку resources не взял', tenth.shell.version === '46.0.0' && tenth.shell.bytes > 0 && (h.isBare || tenth.shell.bytes < 500000), JSON.stringify(tenth.shell))
  const readyF = await reached(f, 'ready', '1.0.0')
  const inNext = filesIn(shellNext('f')).map((one) => path.relative(shellNext('f'), one).split(path.sep).join('/'))
  report.check(
    'собраны и код, и Electron: файлы те же, чужого нет, проба была до того, как он объявлен готовым',
    readyF && versionIn(path.join(root, 'app-f', 'kot.next')) === '1.0.0' && inNext.sort().join() === ['Kot.exe', 'locales/ru.pak', 'version', 'пусто.bin'].sort().join() &&
      inNext.every((one) => sameFile(path.join(built, ...one.split('/')), path.join(shellNext('f'), ...one.split('/')))) && probes.length === 1,
    inNext.join() + ', проб ' + probes.length
  )
  const loads = f.progress.filter((one) => one.state === 'loading' && one.total > 0)
  report.check(
    'окну говорят, сколько скачано из скольких',
    loads.length > 0 && loads.every((one, i) => one.total === tenth.shell.bytes && one.done <= one.total && (i === 0 || one.done >= loads[i - 1].done)) && loads[loads.length - 1].done === tenth.shell.bytes,
    loads.map((one) => one.done).join(' → ') + ' из ' + tenth.shell.bytes
  )
  await f.close()
  f = await startNew('f')
  report.check('после перезапуска готовое не собирается заново', (await reached(f, 'ready', '1.0.0')) && !f.seen.includes('loading') && probes.length === 1, f.seen.join(' → '))
  await f.close()

  // Сборка до 0.23.0 про Electron в выпуске не знает: для неё это обычная версия под её Electron
  const asOld = JSON.parse(b4a.toString(await publisher.log.get(publisher.log.length - 1)))
  report.check('прежняя сборка видит версию под свой Electron и берёт один код', asOld.electron === ELECTRON && asOld.files.length === tenth.total)

  // Код встал, а Electron остался прежним: так будет у пришедших со старых сборок
  writeCode(codeOf('g'), '1.0.0', { ...v2, 'electron/main.js': 'main 10' })
  let g = await startNew('g')
  report.check(
    'код этой версии уже работает: приходит только Electron',
    (await reached(g, 'ready', '1.0.0')) && stateOf(g).shell === true && versionIn(path.join(root, 'app-g', 'kot.next')) === null && textOf(path.join(shellNext('g'), 'version')) === '46.0.0',
    JSON.stringify(stateOf(g)) + ' ' + dirs('g')
  )
  await g.skipUpdate('1.0.0')
  report.check('пропустить можно и его: готовый убран', (await reached(g, 'skipped', '1.0.0')) && !fs.existsSync(shellNext('g')), dirs('g'))
  // Проба нарочно не кончается: ответ человеку её ждать не должен
  let finishProbe = null
  g.updates.probe = () => new Promise((resolve) => (finishProbe = resolve))
  const asked = Date.now()
  await g.skipUpdate(null)
  await g.checkUpdate()
  report.check('ответ на нажатие не ждёт, пока Electron соберётся', stateOf(g).state === 'loading' && Date.now() - asked < 9000, stateOf(g).state + ', ' + (Date.now() - asked) + ' мс')
  await until(() => finishProbe !== null)
  g.updates.probe = async () => true
  finishProbe(true)
  report.check('передумали: собирается снова, из скачанного', await reached(g, 'ready', '1.0.0'), g.seen.join(' → '))
  await g.close()
  g = await startNew('g', { electron: '46.0.0' })
  await until(() => g.updates.log.length === publisher.log.length)
  await h.sleep(500)
  report.check('Electron встал: новее ничего нет, готовой папки не осталось', stateOf(g).state === 'none' && !fs.existsSync(shellNext('g')), dirs('g'))

  // Следующая версия с тем же Electron заново его в журнал не кладёт
  writeCode(source, '1.1.0', { ...v2, 'electron/main.js': 'main 11' })
  const eleventh = await publisher.publish({ code: source, electron: '46.0.0', base: ELECTRON, shell: built, keyPair: pair })
  report.check('следующий выпуск Electron заново не кладёт', eleventh.shell.version === '46.0.0' && eleventh.shell.bytes === 0, JSON.stringify(eleventh))
  report.check('у кого этот Electron уже стоит, тот берёт один код', (await reached(g, 'ready', '1.1.0')) && !stateOf(g).shell && !fs.existsSync(shellNext('g')), g.seen.join(' → '))
  await g.close()

  // ---------------------------------------------------------------
  report.step('9. Electron, который на этом компьютере не работает')
  writeCode(codeOf('i'), '1.0.0', v2)
  probes.length = 0
  const i = await start('i', probing(false))
  report.check('три пробы не удались: код ставится без него', (await reached(i, 'ready', '1.1.0')) && probes.length === 3 && !fs.existsSync(shellNext('i')) && textOf(path.join(root, 'app-i', 'shell.bad')) === '46.0.0', 'проб ' + probes.length + ', ' + dirs('i'))
  report.check('недоделанной папки на диске нет', !fs.existsSync(path.join(root, 'app-i', 'shell.part')), dirs('i'))
  writeShell(built, '47.0.0', { ...engine, 'locales/ru.pak': 'новые слова' })
  writeCode(source, '1.2.0', { ...v2, 'electron/main.js': 'main 12' })
  await publisher.publish({ code: source, electron: '47.0.0', base: '46.0.0', shell: built, keyPair: pair })
  report.check('коду нужен Electron новее, чем есть: негодный не мешает взять следующий, но он и здесь не пошёл — нужна полная сборка', await reached(i, 'manual', '1.2.0'), i.seen.join(' → '))
  await i.close()
  writeCode(codeOf('j'), '1.0.0', v2)
  const order = []
  const j = await start('j', { ...probing(true), probe: async () => (order.push(versionIn(path.join(root, 'app-j', 'kot.next'))), true) })
  report.check('у кого пошёл, тот получает оба, и Electron — первым', (await reached(j, 'ready', '1.2.0')) && order.join() === '' && order.length === 1 && textOf(path.join(shellNext('j'), 'version')) === '47.0.0', JSON.stringify(order))
  // В журнале у приложения остаётся только то, что есть в последнем выпуске
  writeShell(built, '48.0.0', { 'Kot.exe': crypto.randomBytes(FILE_BLOCK * 3) })
  writeCode(source, '1.3.0', { ...v2, 'electron/main.js': 'main 13' })
  await publisher.publish({ code: source, electron: '48.0.0', base: ELECTRON, shell: built, keyPair: pair })
  await reached(j, 'ready', '1.3.0')
  const last = await publisher.last()
  const held = new Set()
  for (const one of last.shell.files) for (let n = 0; n < one.blocks; n++) held.add(one.at + n)
  for (const one of last.files) for (let n = 0; n < Math.ceil(one.size / FILE_BLOCK); n++) held.add(one.at + n)
  let extra = 0
  for (let n = 0; n < j.updates.files.length; n++) if (!held.has(n) && (await j.updates.files.has(n))) extra++
  let kept = 0
  for (const one of last.shell.files) for (let n = 0; n < one.blocks; n++) if (await j.updates.files.has(one.at + n)) kept++
  report.check('прежний Electron из хранилища выброшен, нынешний остался: его возьмут собеседники', extra === 0 && kept >= 4, 'лишних блоков ' + extra + ', нужных ' + kept)

  // ---------------------------------------------------------------
  report.step('10. Запасной ключ')
  const reserve = crypto.keyPair()
  const reserveKey = b4a.toString(logKey(reserve.publicKey), 'hex')
  const heir = crypto.keyPair()
  const heirKey = b4a.toString(logKey(heir.publicKey), 'hex')
  writeCode(codeOf('k'), '1.2.0', v2)
  let k = await startNew('k', { reserve: reserveKey, electron: '48.0.0' })
  report.check('запасной ключ молчит: версии приходят от основного', await reached(k, 'ready', '1.3.0'), k.seen.join(' → '))

  // Основной ключ украден: вор выпускает свою версию, а Владимир запасным ключом назначает новый
  const oldKey = publisher.key
  await publisher.close()
  const dir2 = path.join(root, 'release-2')
  const publisher2 = new Publisher({ dir: dir2, publicKey: heir.publicKey, bootstrap: testnet.bootstrap, pack: packing.pack, old: [{ log: oldKey, reserve: b4a.toString(reserve.publicKey, 'hex') }] })
  await publisher2.open()
  await publisher2.start(heir)
  await publisher2.appoint(reserve, heirKey)
  report.check('второй раз тем же запасным ключом замену не назначить', /уже назначали/.test(await refusal(() => publisher2.appoint(reserve, oldKey))))
  report.check('чужим ключом — тоже: адрес журнала выведен из ключа', b4a.toString(logKey(crypto.keyPair().publicKey), 'hex') !== reserveKey)
  await publisher2.serve()
  await k.updates.discovery.refresh()
  report.check('Kot узнал о замене и выбросил собранное из прежнего журнала', await until(() => k.updates.log.discoveryKey !== null && b4a.toString(k.updates.log.key, 'hex') === heirKey && !fs.existsSync(path.join(root, 'app-k', 'kot.next'))), dirs('k'))
  writeCode(source, '1.4.0', { ...v2, 'electron/main.js': 'main 14' })
  await publisher2.publish({ code: source, electron: '48.0.0', keyPair: heir })
  report.check('версия, подписанная новым ключом, приходит', await reached(k, 'ready', '1.4.0'), k.seen.join(' → '))
  report.check('раздающий и после замены не считается собеседником', k.peers().count === 0)
  await k.close()

  const thief = releaseOf({ dir: release })
  await thief.open()
  writeCode(source, '6.6.6', { ...v2, 'electron/main.js': 'зло' })
  await thief.publish({ code: source, electron: '48.0.0', keyPair: pair })
  await thief.serve()
  k = await startNew('k', { reserve: reserveKey, electron: '48.0.0' })
  await until(() => k.links.size === 2)
  await h.sleep(1500)
  report.check('версию, подписанную прежним ключом, Kot больше не берёт, и после перезапуска тоже', stateOf(k).state === 'ready' && stateOf(k).version === '1.4.0' && versionIn(path.join(root, 'app-k', 'kot.next')) === '1.4.0', JSON.stringify(stateOf(k)))
  await k.close()

  // Только что включённый Kot встречает и вора, и Владимира сразу
  writeCode(codeOf('l'), '1.2.0', v2)
  const l = await startNew('l', { reserve: reserveKey, electron: '48.0.0' })
  report.check('кто был не в сети и встретил обоих, получает версию от нового ключа', await reached(l, 'ready', '1.4.0'), l.seen.join(' → '))
  await l.close()
  writeCode(codeOf('m'), '1.2.0', v2)
  const m = await startNew('m', { electron: '48.0.0' })
  report.check('сборка без запасного ключа замены не видит: она верит прежнему', await reached(m, 'ready', '6.6.6'), m.seen.join(' → '))
  await m.close()

  await j.close()
  await thief.close()

  // ---------------------------------------------------------------
  report.step('11. Один выпуск для Windows и Linux')
  const ELF = b4a.concat([b4a.from([0x7f, 0x45, 0x4c, 0x46]), crypto.randomBytes(3000)])
  const common = { 'electron/main.js': 'main 15', 'core/общий.js': crypto.randomBytes(90000) }
  const forWindows = { ...common, 'lib/win32-x64/a.node': 'MZ windows', 'build/icon.ico': 'ico' }
  const forLinux = { ...common, 'lib/linux-x64/a.node': ELF, 'build/icon.png': 'png' }
  const linuxSource = path.join(root, 'source-linux')
  const linuxBuilt = path.join(root, 'built-linux')
  const linux = (more) => ({ others: { [LINUX]: { code: linuxSource, electron: '48.0.0', ...more } } })
  writeCode(source, '1.5.0', forWindows)
  writeCode(linuxSource, '1.4.9', forLinux)
  const uneven = await refusal(() => publisher2.publish({ code: source, electron: '48.0.0', keyPair: heir, ...linux() }))
  report.check('сборки разных версий одним выпуском не выпустить', /другой версии/.test(uneven), uneven)
  writeCode(linuxSource, '1.5.0', forLinux)
  const pairRelease = await publisher2.publish({ code: source, electron: '48.0.0', keyPair: heir, ...linux() })
  report.check('общие файлы лежат в журнале один раз', pairRelease.added.files === 7, JSON.stringify(pairRelease))
  writeCode(codeOf('w'), '1.4.0', { 'a.js': '1' })
  writeCode(codeOf('x'), '1.4.0', { 'a.js': '1' })
  const w = await startNew('w', { key: heirKey, electron: '48.0.0' })
  let x = await startNew('x', { key: heirKey, electron: '48.0.0', platform: LINUX })
  const takes = async (app, name, version, from) => (await reached(app, 'ready', version)) && names(path.join(root, 'app-' + name, 'kot.next')) === names(from) && filesIn(from).every((f) => sameFile(f, path.join(root, 'app-' + name, 'kot.next', path.relative(from, f))))
  report.check('Windows получает ровно свою сборку', await takes(w, 'w', '1.5.0', source), w.seen.join(' → '))
  report.check('Linux — ровно свою', await takes(x, 'x', '1.5.0', linuxSource), x.seen.join(' → '))

  writeShell(linuxBuilt, '49.0.0', { Kot: ELF, 'icudtl.dat': 'данные' })
  writeCode(source, '1.6.0', { ...forWindows, 'electron/main.js': 'main 16' })
  writeCode(linuxSource, '1.6.0', { ...forLinux, 'electron/main.js': 'main 16' })
  const grown = await publisher2.publish({ code: source, electron: '48.0.0', keyPair: heir, ...linux({ electron: '49.0.0', base: '48.0.0', shell: linuxBuilt }) })
  report.check('новый Electron — только для Linux', grown.shell === null && grown.shells[LINUX].version === '49.0.0' && grown.shells[LINUX].bytes > 0, JSON.stringify(grown.shells))
  report.check('Linux получил и код, и Electron, Windows — один код', (await takes(x, 'x', '1.6.0', linuxSource)) && textOf(path.join(shellNext('x'), 'version')) === '49.0.0' && (await takes(w, 'w', '1.6.0', source)) && !fs.existsSync(shellNext('w')), dirs('x'))
  const mode = (name) => fs.statSync(path.join(shellNext('x'), name)).mode & 0o111
  report.check('программа помечена исполняемой, данные — нет', path.sep === '\\' || (mode('Kot') !== 0 && mode('icudtl.dat') === 0), path.sep === '\\' ? 'в Windows такой пометки нет' : '')
  await x.close()
  writeCode(source, '1.7.0', forWindows)
  await publisher2.publish({ code: source, electron: '48.0.0', keyPair: heir })
  await reached(w, 'ready', '1.7.0')
  x = await startNew('x', { key: heirKey, electron: '48.0.0', platform: LINUX })
  await until(() => x.updates.log.length === publisher2.log.length)
  await h.sleep(500)
  report.check('выпуск без сборки для Linux ему не предлагают', stateOf(x).state === 'none', JSON.stringify(stateOf(x)))
  await x.close()
  await w.close()
  await publisher2.close()
  await testnet.destroy()
}
