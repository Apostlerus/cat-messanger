// Проверка «Шифрование на диске»: папка ядра зашифрована целиком, чужой ключ к ней не подходит,
// прежние открытые данные переносятся без потерь, код-пароль закрывает секрет личности.
const createTestnet = require('hyperdht/testnet')
const CorestoreStorage = require('hypercore-storage')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const LocalDB = require('../core/localdb')
const { sealedValues } = require('../core/vault')
const { createSecret, openSecret } = require('../core/identity')
const { sealSecret, unsealSecret } = require('../core/passcode')
const h = require('./helpers')

const TEXT = 'Секретная встреча в полночь'
const NAME = 'Подпись-Незнакомца'
// Настоящая картинка не нужна: ядро смотрит на первые байты
const PICTURE = b4a.concat([b4a.from('89504e470d0a1a0a', 'hex'), b4a.alloc(20000, 'ТОЧКИ-КАРТИНКИ')])

const filesOf = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? filesOf(full) : [full]
  })

// В скольких файлах папки встречаются эти байты
function found(dir, needle) {
  let count = 0
  for (const file of filesOf(dir)) if (b4a.indexOf(fs.readFileSync(file), needle) !== -1) count++
  return count
}

const refusal = (promise) =>
  promise.then(
    () => null,
    (err) => err.message
  )

// Открывает хранилище папки ядра как есть. encoding: null — открытое
const raw = (name, dir, encoding) =>
  name === 'cores' ? new CorestoreStorage(dir, { valueEncoding: encoding }) : new LocalDB(dir, encoding)

// Делает из зашифрованной папки такую, какой её оставляла версия до шифрования
async function makeOpen(storage, key) {
  for (const name of ['cores', 'local']) {
    const from = raw(name, path.join(storage, 'sealed', name), sealedValues(key))
    const to = raw(name, path.join(storage, name), null)
    await from.db.ready()
    await to.db.ready()
    const batch = to.db.write({ autoDestroy: true })
    for await (const { key, value } of from.db.iterator({})) batch.tryPut(key, value)
    await batch.flush()
    await from.close()
    await to.close()
  }
  fs.rmSync(path.join(storage, 'sealed'), { recursive: true })
}

module.exports = async function vaultCheck(report) {
  const root = h.tmpRoot('vault')
  const testnet = await createTestnet(3)
  const secrets = { a: await createSecret(), b: await createSecret() }
  const storage = (name) => path.join(root, name)

  const start = async (name, secret = secrets[name]) => {
    const app = new Messenger({ storage: storage(name), secret, bootstrap: testnet.bootstrap, ackInterval: 100 })
    const warnings = []
    app.on('warning', (text) => warnings.push(text))
    try {
      await app.ready()
    } catch (err) {
      await app.close()
      throw err
    }
    app.warnings = warnings
    return app
  }

  // ---------------------------------------------------------------
  report.step('1. Переписка, имя и картинка на диске не читаются')
  let a = await start('a')
  let b = await start('b')
  const created = await b.createChat(a.profile().address)
  const accepted = await a.acceptInvite(created.invite)
  await h.until(async () => (await a.listChats())[0].state === 'ready', 30000)
  await b.send(created.id, TEXT)
  await b.sendPicture(created.id, { bytes: PICTURE, mime: 'image/png', width: 10, height: 10, text: '' })
  await a.renameContact(b.profile().address, NAME)
  const full = await h.until(async () => {
    const { entries } = await a.readFeed(accepted.id)
    const named = (await a.listChats())[0].contactName === NAME
    return named && entries.length === 2 && entries.every((m) => m.fixed) && entries[1].image.state === 'ready'
  }, 30000)
  report.check('сообщение и картинка дошли, подпись сохранена', full)

  const feedBefore = JSON.stringify(await a.readFeed(accepted.id))
  const address = a.profile().address
  const marks = {
    'текст сообщения': b4a.from(TEXT),
    'подпись собеседника': b4a.from(NAME),
    картинка: b4a.from('ТОЧКИ-КАРТИНКИ'),
    'ключ шифрования чата': b4a.from(a.chats.get(accepted.id).record.encryptionKey, 'hex'),
    'он же строкой': b4a.from(a.chats.get(accepted.id).record.encryptionKey),
    'ключ чата': b4a.from(a.chats.get(accepted.id).record.key, 'hex'),
    'ключ личной базы': b4a.from(a.keyring.record.encryptionKey, 'hex'),
    'главный ключ хранилища': b4a.from(a.store.primaryKey),
    'ключ папки': b4a.from(a.storageKey)
  }
  await a.close()
  for (const [what, bytes] of Object.entries(marks)) {
    const count = found(storage('a'), bytes)
    report.check(what + ': в файлах нет', count === 0, 'файлов ' + count)
  }
  report.check('открытых папок рядом нет', JSON.stringify(fs.readdirSync(storage('a'))) === '["sealed"]', fs.readdirSync(storage('a')).join())

  // ---------------------------------------------------------------
  report.step('2. Перезапуск и чужой ключ')
  a = await start('a')
  report.check('со своим секретом всё на месте', JSON.stringify(await a.readFeed(accepted.id)) === feedBefore)
  const picture = await a.readPicture(accepted.id, 1)
  report.check('картинка читается', picture !== null && b4a.equals(picture.bytes, PICTURE))
  await a.close()
  const alien = await refusal(start('a', await createSecret()))
  report.check('с чужим секретом папка не открывается', alien !== null && alien.includes('другой личности'), alien || '')

  const check = path.join(storage('a'), 'sealed', 'key.json')
  const good = fs.readFileSync(check)
  fs.rmSync(check)
  const lost = await refusal(start('a'))
  report.check('без проверки ключа папка не открывается и не затирается', lost !== null && lost.includes('повреждены'), lost || '')
  fs.writeFileSync(check, good)

  // ---------------------------------------------------------------
  report.step('3. Данные прежней версии переносятся при запуске')
  const key = openSecret(secrets.a).storageKey
  await makeOpen(storage('a'), key)
  const visible = Object.entries(marks).filter(([, bytes]) => found(storage('a'), bytes) > 0)
  report.check('до переноса текст и ключи читаются', visible.length >= 6, visible.map(([what]) => what).join(', '))

  a = await start('a')
  report.check('адрес тот же', a.profile().address === address)
  report.check('переписка та же', JSON.stringify(await a.readFeed(accepted.id)) === feedBefore)
  report.check('подпись собеседника та же', (await a.listChats())[0].contactName === NAME)
  report.check('картинка читается', b4a.equals((await a.readPicture(accepted.id, 1)).bytes, PICTURE))
  report.check('открытых папок не осталось', JSON.stringify(fs.readdirSync(storage('a'))) === '["sealed"]', fs.readdirSync(storage('a')).join())
  report.check('предупреждений нет', a.warnings.length === 0, a.warnings.join('; '))
  await a.send(accepted.id, 'после переноса')
  const reached = await h.until(async () => (await b.readFeed(created.id)).entries.some((m) => m.text === 'после переноса'), 30000)
  report.check('и после переноса сообщения доходят', reached)
  await h.until(async () => (await a.readFeed(accepted.id)).entries.every((m) => m.fixed), 30000)
  const feedAfter = JSON.stringify(await a.readFeed(accepted.id))
  await a.close()
  const left = Object.entries(marks).filter(([, bytes]) => found(storage('a'), bytes) > 0)
  report.check('после переноса ничего из этого не читается', left.length === 0, left.map(([what]) => what).join(', '))

  // ---------------------------------------------------------------
  report.step('4. Оборванный перенос')
  await makeOpen(storage('a'), key)
  // Оборвался, пока копировал: рядом лежит недоделанная папка
  fs.mkdirSync(path.join(storage('a'), 'sealed.new', 'cores'), { recursive: true })
  fs.writeFileSync(path.join(storage('a'), 'sealed.new', 'cores', 'мусор'), 'x')
  a = await start('a')
  report.check('недоделанная копия выброшена, перенос сделан заново', JSON.stringify(await a.readFeed(accepted.id)) === feedAfter)
  await a.close()
  report.check('лишнего не осталось', JSON.stringify(fs.readdirSync(storage('a'))) === '["sealed"]', fs.readdirSync(storage('a')).join())

  // Оборвался, пока стирал: копия уже на месте, открытые папки стёрты наполовину
  fs.writeFileSync(path.join(storage('a'), 'sealed', 'open-data-left'), '')
  fs.mkdirSync(path.join(storage('a'), 'local'))
  fs.writeFileSync(path.join(storage('a'), 'local', '000001.log'), TEXT)
  a = await start('a')
  report.check('стирание доведено до конца, данные целы', JSON.stringify(await a.readFeed(accepted.id)) === feedAfter)
  await a.close()
  report.check('открытых папок нет', JSON.stringify(fs.readdirSync(storage('a'))) === '["sealed"]' && !fs.existsSync(path.join(storage('a'), 'sealed', 'open-data-left')))

  // Открытая папка, которую никто не переносил, например от прежней версии приложения: чужое не стираем
  fs.mkdirSync(path.join(storage('a'), 'local'))
  a = await start('a')
  await a.close()
  report.check('папка, которую не переносили, не тронута', fs.existsSync(path.join(storage('a'), 'local')))
  await b.close()
  await testnet.destroy()

  // ---------------------------------------------------------------
  report.step('5. Код-пароль')
  const sealed = await sealSecret(secrets.a, 'пароль Ёж 7')
  report.check('в запечатанном секрете нет ни фразы, ни кода', !sealed.includes('mnemonic') && !sealed.includes('deviceSeed') && !sealed.includes('Ёж'))
  const started = Date.now()
  report.check('верный код открывает тот же секрет', (await unsealSecret(sealed, 'пароль Ёж 7')) === secrets.a)
  report.note('один подбор кода занимает ' + (Date.now() - started) + ' мс')
  report.check('ё одним знаком и двумя — один и тот же код', (await unsealSecret(sealed, 'пароль Ёж 7')) === secrets.a)
  report.check('неверный код не открывает', (await unsealSecret(sealed, 'пароль ёж 7')) === null && (await unsealSecret(sealed, '')) === null)
  report.check('тот же код запечатывает каждый раз по-разному', (await sealSecret(secrets.a, 'пароль Ёж 7')) !== sealed)
  const short = await refusal(sealSecret(secrets.a, '123'))
  report.check('короткий код не принимается', short !== null, short || '')
  const huge = await refusal(unsealSecret(JSON.stringify({ ...JSON.parse(sealed), memory: 2 ** 40 }), 'пароль Ёж 7'))
  report.check('испорченный файл распознан и память не занимает', huge !== null && huge.includes('повреждён'), huge || '')
}
