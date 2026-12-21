// Проверка «Картинки в отдельном журнале».
//
// Ядра приложения (core/messenger.js) в одном процессе: два устройства Алисы и Боб.
// Соединяются через Hyperswarm с местными узлами DHT, как в test/messenger.js.
//
// Что проверяется: картинка лежит не в базе чата, а в журнале картинок (core/pictures.js);
// в сообщении только ссылка; по ссылке её читает собеседник и второе своё устройство,
// в том числе когда автора в сети нет; на диске она зашифрована; неверные ссылки модель
// отвергает одинаково у всех, а негодная картинка не доходит до окна.
const createTestnet = require('hyperdht/testnet')
const crypto = require('hypercore-crypto')
const path = require('path')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const chat = require('../core/chat')
const { createSecret } = require('../core/identity')
const { sizeOf, bearable, MAX_PIXELS } = require('../core/imagesize')
const h = require('./helpers')

const KB = 1024
const MB = 1024 * KB
const MARKER = 'OPEN-TEXT-MARKER'

// «Картинка» для проверок: настоящий заголовок 1 × 1, дальше случайные байты и метка открытым текстом.
// Ядро картинок не рисует, ему важны только заголовок и размер
function picture(mime, size) {
  const bytes = crypto.randomBytes(size)
  bytes.set(h.pictureHead(mime))
  if (size > 200) bytes.set(b4a.from(MARKER), 100)
  return bytes
}

const entries = async (app, id) => (await app.readFeed(id)).entries
const withPictures = async (app, id) => (await entries(app, id)).filter((m) => m.image !== null)
const byText = async (app, id, text) => (await entries(app, id)).find((m) => m.text === text) || null
const refusal = async (action) => {
  try {
    await action()
    return null
  } catch (err) {
    return err.message
  }
}
// Картинка сообщения с таким текстом: её байты или null
const bytesOf = async (app, id, text) => {
  const entry = await byText(app, id, text)
  if (entry === null || entry.image === null) return null
  const read = await app.readPicture(id, entry.pos)
  return read === null ? null : read.bytes
}
const stateOf = async (app, id, text) => {
  const entry = await byText(app, id, text)
  return entry === null || entry.image === null ? null : entry.image.state
}

module.exports = async function picturesCheck(report) {
  const root = h.tmpRoot('pictures')
  const testnet = await createTestnet(3)
  const secrets = { a1: await createSecret(), b: await createSecret() }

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

  // Алиса и Боб в чате; у Алисы есть второе устройство, оно вошло в чат и выключено
  let a1 = await start('a1')
  let b = await start('b')
  const created = await a1.createChat(b.profile().address)
  const idA = created.id
  const idB = (await b.acceptInvite(created.invite)).id
  await h.until(async () => (await b.listChats()).some((c) => c.id === idB && c.state === 'ready'), 30000)
  secrets.a2 = h.pairWith(a1)
  let a2 = await start('a2')
  await h.until(async () => {
    const list = (await a1.listDevices()).devices
    return list.length === 2 && list.every((d) => d.account === 'active' && d.chats.every((c) => c.state === 'active'))
  }, 30000)
  const idA2 = ((await a2.listChats())[0] || {}).id
  await h.calmChat([[a1, idA], [a2, idA2], [b, idB]])
  await a2.close()
  a2 = null

  // ---------------------------------------------------------------
  report.step('1. Алиса отправляет картинку, Боб её получает')
  let pictureEvents = 0
  b.on('feed', (event) => {
    if (event.id === idB && event.pictures) pictureEvents++
  })
  const first = picture('image/png', 300 * KB)
  await a1.sendPicture(idA, { bytes: first, mime: 'image/png', width: 640, height: 480, text: 'первая' })
  const sent = await byText(a1, idA, 'первая')
  report.check('у автора сообщение с картинкой стоит в ленте сразу', sent !== null && sent.image !== null && sent.mine)
  report.check(
    'в сообщении вид, размеры в точках и в байтах',
    sent.image.mime === 'image/png' && sent.image.width === 640 && sent.image.height === 480 && sent.image.size === first.byteLength,
    JSON.stringify(sent.image)
  )
  report.check('у автора картинка сразу на диске', sent.image.state === 'ready')
  const own = await bytesOf(a1, idA, 'первая')
  report.check('автор читает её из своего журнала теми же байтами', own !== null && b4a.equals(own, first))

  const arrived = await h.until(async () => (await byText(b, idB, 'первая')) !== null)
  const atBob = await byText(b, idB, 'первая')
  report.check('сообщение дошло до Боба: подпись, вид и размеры те же', arrived && atBob.image !== null && atBob.image.width === 640 && !atBob.mine)
  const loaded = await h.until(async () => (await stateOf(b, idB, 'первая')) === 'ready')
  report.check('Боб скачал картинку сам, без запроса', loaded)
  const got = await bytesOf(b, idB, 'первая')
  report.check('у Боба те же байты', got !== null && b4a.equals(got, first))
  report.check('о готовой картинке ядро сообщило событием ленты', pictureEvents > 0, 'событий ' + pictureEvents)
  const last = (await b.listChats()).find((c) => c.id === idB).last
  report.check('в списке чатов последнее сообщение помечено как картинка, с подписью', last.image === true && last.text === 'первая')

  const bare = picture('image/jpeg', 40 * KB)
  await a1.sendPicture(idA, { bytes: bare, mime: 'image/jpeg', width: 100, height: 50 })
  const noCaption = await h.until(async () => {
    const list = await withPictures(b, idB)
    return list.length === 2 && list[1].text === '' && list[1].image.state === 'ready'
  })
  report.check('картинка без подписи доходит: текст пустой, картинка есть', noCaption)
  const text = await refusal(() => a1.send(idA, ''))
  report.check('пустое сообщение без картинки по-прежнему не отправляется', text !== null, text || '')

  // ---------------------------------------------------------------
  report.step('2. В базе чата картинки нет: только ссылка')
  const chatA = a1.chats.get(idA)
  const record = (await chat.messages(chatA.base)).find((m) => m.text === 'первая')
  report.check(
    'запись сообщения в базе — ссылка: ключ журнала и место в нём',
    record.image !== undefined && /^[0-9a-f]{64}$/.test(record.image.core) && record.image.blockLength === 5 && record.image.byteLength === first.byteLength,
    JSON.stringify(record.image)
  )
  const logBytes = chatA.base.local.byteLength
  report.check('журнал Алисы в чате на порядки меньше картинок', logBytes < 8 * KB, 'журнал ' + logBytes + ' байт, картинки ' + (first.byteLength + bare.byteLength) + ' байт')
  const ownCore = (await chatA.pictures._own()).core
  report.check('байты картинок лежат в отдельном журнале', ownCore.byteLength === first.byteLength + bare.byteLength && record.image.core === b4a.toString(ownCore.key, 'hex'))
  report.check('это не журнал чата', !b4a.equals(ownCore.key, chatA.base.local.key) && !b4a.equals(ownCore.key, chatA.base.key))

  // ---------------------------------------------------------------
  report.step('3. Журнал картинок зашифрован')
  // Тот же журнал, открытый без ключа шифрования: так его видит посторонний
  const raw = a1.store.get({ key: ownCore.key })
  await raw.ready()
  let leaked = false
  for (let i = 0; i < raw.length; i++) {
    const block = await raw.get(i, { wait: false })
    if (block === null) continue
    if (b4a.toString(block, 'latin1').includes(MARKER) || (block[0] === 0x89 && block[1] === 0x50)) leaked = true
  }
  report.check('в блоках на диске нет ни заголовка картинки, ни метки открытым текстом', raw.length === 6 && !leaked, 'блоков ' + raw.length)
  await raw.close()
  // Ключом самого чата журнал картинок тоже не читается: у него свой ключ, выведенный из ключа чата
  const other = a1.store.get({ key: ownCore.key, encryption: { key: b4a.from(chatA.record.encryptionKey, 'hex') } })
  await other.ready()
  const guess = await other.get(0, { wait: false })
  report.check('ключ шифрования журнала картинок не совпадает с ключом чата', guess !== null && !(guess[0] === 0x89 && guess[1] === 0x50))
  await other.close()

  // ---------------------------------------------------------------
  report.step('4. Границы: что ядро не отправляет')
  const before = (await entries(a1, idA)).length
  const png = picture('image/png', 2 * KB)
  const good = { bytes: png, mime: 'image/png', width: 10, height: 10 }
  const big = await refusal(() => a1.sendPicture(idA, { ...good, bytes: picture('image/png', 8 * MB + 1) }))
  report.check('картинка больше 8 МБ', big !== null, big || '')
  const kind = await refusal(() => a1.sendPicture(idA, { ...good, mime: 'image/svg+xml' }))
  report.check('вид не из списка (SVG)', kind !== null, kind || '')
  const fake = await refusal(() => a1.sendPicture(idA, { ...good, mime: 'image/jpeg' }))
  report.check('содержимое не того вида, что назван', fake !== null, fake || '')
  const notPicture = await refusal(() => a1.sendPicture(idA, { ...good, bytes: b4a.from('<script>alert(1)</script>') }))
  report.check('файл, который не картинка', notPicture !== null)
  const empty = await refusal(() => a1.sendPicture(idA, { ...good, bytes: b4a.alloc(0) }))
  report.check('пустой файл', empty !== null, empty || '')
  const sides = []
  for (const width of [0, 20000, 1.5, '10']) sides.push(await refusal(() => a1.sendPicture(idA, { ...good, width })))
  report.check('размеры в точках: ноль, слишком много, дробь, строка', sides.every((s) => s !== null), sides[0] || '')
  const caption = await refusal(() => a1.sendPicture(idA, { ...good, text: 'я'.repeat(chat.MAX_TEXT + 1) }))
  report.check('подпись длиннее предела', caption !== null, caption || '')
  const huge = await refusal(() => a1.sendPicture(idA, { ...good, bytes: b4a.concat([h.pictureHead('image/png', 30000, 30000), crypto.randomBytes(KB)]) }))
  report.check('маленький файл, который называет себя картинкой 30 000 × 30 000', /слишком много точек/.test(huge || ''), huge || '')
  const headless = await refusal(() => a1.sendPicture(idA, { ...good, bytes: b4a.concat([b4a.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(KB)]) }))
  report.check('картинка, размеры которой не прочесть', /размеры картинки/.test(headless || ''), headless || '')
  report.check('после отказов в ленте ничего не прибавилось', (await entries(a1, idA)).length === before)

  const max = picture('image/gif', 8 * MB)
  await a1.sendPicture(idA, { bytes: max, mime: 'image/gif', width: 4000, height: 3000, text: 'восемь' })
  const maxLoaded = await h.until(async () => (await stateOf(b, idB, 'восемь')) === 'ready', 30000)
  const maxBytes = await bytesOf(b, idB, 'восемь')
  report.check('картинка ровно в 8 МБ (128 блоков) отправляется и доходит целиком', maxLoaded && maxBytes !== null && b4a.equals(maxBytes, max))

  // ---------------------------------------------------------------
  report.step('5. Неверная ссылка и негодная картинка')
  // Записи кладём прямо в базу, мимо проверок ядра: так поступило бы изменённое приложение
  const valid = record.image
  const stamp = Date.now()
  const wrong = [
    ['слишком большой размер', { ...valid, byteLength: 8 * MB + 1, blockLength: 129 }],
    ['блоков больше, чем следует из размера', { ...valid, blockLength: valid.blockLength + 1 }],
    ['ключ журнала не ключ', { ...valid, core: 'abc' }],
    ['вид не из списка', { ...valid, mime: 'image/svg+xml' }],
    ['размеры в точках', { ...valid, width: 0 }],
    ['отрицательное место', { ...valid, blockOffset: -1 }],
    ['ссылка не объект', 'картинка'],
    ['ссылка пустая', null]
  ]
  for (const [name, image] of wrong) await chatA.base.append({ type: 'msg', text: 'плохая: ' + name, ts: stamp, image })
  await chatA.base.append({ type: 'msg', text: '', ts: stamp })
  await chatA.base.append({ type: 'msg', text: 'лишнее поле', ts: stamp, image: { ...valid, extra: 'x'.repeat(1000) } })

  // Ссылка составлена верно, но в журнале по ней лежит не то
  const junk = await chatA.pictures.put(crypto.randomBytes(3 * KB))
  await chatA.base.append(chat.ops.msg('не картинка', stamp, { ...junk, mime: 'image/png', width: 10, height: 10 }))
  await chatA.base.append(chat.ops.msg('не тот размер', stamp, { ...valid, byteLength: valid.byteLength - 1 }))
  // Заявлено 100 КБ в двух блоках, а блоки в журнале по мегабайту
  const fatStart = ownCore.length
  const fatOffset = ownCore.byteLength
  await ownCore.append([crypto.randomBytes(MB), crypto.randomBytes(MB)])
  const fat = { core: valid.core, blockOffset: fatStart, blockLength: 2, byteOffset: fatOffset, byteLength: 100 * KB, mime: 'image/png', width: 10, height: 10 }
  await chatA.base.append(chat.ops.msg('толстые блоки', stamp, fat))
  // Картинка-бомба: несколько килобайт, а развернётся в гигабайты
  const bomb = await chatA.pictures.put(b4a.concat([h.pictureHead('image/png', 30000, 30000), crypto.randomBytes(2 * KB)]))
  await chatA.base.append(chat.ops.msg('бомба', stamp, { ...bomb, mime: 'image/png', width: 10, height: 10 }))
  await a1.send(idA, 'после плохих')

  await h.until(async () => (await byText(b, idB, 'после плохих')) !== null)
  const namesA = (await chat.messages(chatA.base)).map((m) => m.text)
  const namesB = (await chat.messages(b.chats.get(idB).base)).map((m) => m.text)
  report.check('записи с неверной ссылкой модель отвергла', !namesA.some((t) => t.startsWith('плохая')), wrong.length + ' записей')
  // С пустым текстом в чате должно остаться одно сообщение: картинка без подписи из шага 1
  report.check('пустое сообщение без картинки она отвергла тоже', namesA.filter((t) => t === '').length === 1)
  report.check('у Боба общий порядок тот же', namesA.join('|') === namesB.join('|'), namesB.length + ' сообщений')
  const trimmed = (await chat.messages(b.chats.get(idB).base)).find((m) => m.text === 'лишнее поле')
  report.check('лишние поля ссылки в базу не попали', trimmed !== undefined && trimmed.image.extra === undefined && Object.keys(trimmed.image).length === 8)
  const twice = await h.until(async () => (await stateOf(b, idB, 'лишнее поле')) === 'ready')
  report.check('две ссылки на одну картинку: обе читаются', twice && b4a.equals(await bytesOf(b, idB, 'лишнее поле'), first))

  const badHere = (await stateOf(a1, idA, 'не картинка')) === 'bad' && (await stateOf(a1, idA, 'не тот размер')) === 'bad'
  report.check('у автора обе помечены негодными', badHere)
  const badThere = await h.until(async () => (await stateOf(b, idB, 'не картинка')) === 'bad' && (await stateOf(b, idB, 'не тот размер')) === 'bad')
  report.check('Боб их скачал, сверил с заявленным и пометил негодными', badThere)
  report.check('негодная картинка окну не выдаётся', (await bytesOf(b, idB, 'не картинка')) === null && (await bytesOf(b, idB, 'не тот размер')) === null)
  const bombBad = await h.until(async () => (await stateOf(b, idB, 'бомба')) === 'bad')
  report.check('картинку в 30 000 × 30 000 точек Боб пометил негодной и окну не отдаёт', bombBad && (await bytesOf(b, idB, 'бомба')) === null)
  const fatBad = await h.until(async () => (await stateOf(b, idB, 'толстые блоки')) === 'bad')
  const coreAtBob = await b.chats.get(idB).pictures._core(valid.core)
  const fatKept = await coreAtBob.has(fatStart, fatStart + 2)
  report.check(
    'ОТКРЫТЫЙ ВОПРОС: размер блоков до загрузки неизвестен. Заявлено 100 КБ, Боб скачал 2 МБ; картинка помечена негодной, блоки остались на диске',
    fatBad && fatKept
  )
  const noPicture = await refusal(async () => b.readPicture(idB, (await byText(b, idB, 'после плохих')).pos))
  report.check('запрос картинки у сообщения без картинки — ошибка', noPicture !== null, noPicture || '')

  // ---------------------------------------------------------------
  report.step('6. Автора в сети нет: картинку отдаёт тот, кто её скачал')
  await h.calmChat([[a1, idA], [b, idB]])
  await a1.close()
  a1 = null
  a2 = await start('a2')
  const caught = await h.until(async () => (await byText(a2, idA2, 'после плохих')) !== null, 30000)
  report.check('второе устройство Алисы получило сообщения от Боба', caught)
  const viaBob = await h.until(async () => (await withPictures(a2, idA2)).every((m) => m.image.state !== 'wanted'), 30000)
  const states = (await withPictures(a2, idA2)).map((m) => m.image.state)
  report.check('и все картинки тоже от Боба: первого устройства в сети нет', viaBob && states.filter((s) => s === 'ready').length === 4, states.join(', '))
  const onSecond = await bytesOf(a2, idA2, 'первая')
  const maxSecond = await bytesOf(a2, idA2, 'восемь')
  report.check('байты те же, что отправило первое', onSecond !== null && b4a.equals(onSecond, first) && maxSecond !== null && b4a.equals(maxSecond, max))
  report.check('картинка показана как своя', (await byText(a2, idA2, 'первая')).mine === true)
  report.check('негодные и здесь помечены негодными', states.filter((s) => s === 'bad').length === 4, states.join(', '))

  // ---------------------------------------------------------------
  report.step('7. Картинки нет ни у кого; отправка без собеседника; перезапуск')
  await h.calmChat([[a2, idA2], [b, idB]])
  await b.close()
  b = null
  // Ссылка на журнал, которого ни у кого нет
  const chatA2 = a2.chats.get(idA2)
  const nowhere = { ...valid, core: b4a.toString(crypto.randomBytes(32), 'hex') }
  await chatA2.base.append(chat.ops.msg('нигде', Date.now(), nowhere))
  await h.until(async () => (await byText(a2, idA2, 'нигде')) !== null)
  report.check('сообщение стоит в ленте, картинка числится нескачанной', (await stateOf(a2, idA2, 'нигде')) === 'wanted')
  let started = Date.now()
  const absent = await bytesOf(a2, idA2, 'нигде')
  report.check('чтение такой картинки сразу отвечает «пока нет»', absent === null && Date.now() - started < 2000, Date.now() - started + ' мс')

  const alone = picture('image/png', 150 * KB)
  await a2.sendPicture(idA2, { bytes: alone, mime: 'image/png', width: 300, height: 200, text: 'без собеседника' })
  report.check('картинка отправлена без единого устройства на связи', a2.peers().count === 0 && (await stateOf(a2, idA2, 'без собеседника')) === 'ready')

  started = Date.now()
  await a2.close()
  report.check('ожидающая загрузка не мешает закрыться', Date.now() - started < 5000, Date.now() - started + ' мс')
  a2 = await start('a2')
  const kept = await bytesOf(a2, idA2, 'без собеседника')
  const old = await bytesOf(a2, idA2, 'первая')
  report.check('после перезапуска без сети свои и чужие картинки читаются с диска', kept !== null && b4a.equals(kept, alone) && old !== null && b4a.equals(old, first))
  report.check('нескачанная так и числится нескачанной', (await stateOf(a2, idA2, 'нигде')) === 'wanted')

  b = await start('b')
  const late = await h.until(async () => (await stateOf(b, idB, 'без собеседника')) === 'ready', 30000)
  const lateBytes = await bytesOf(b, idB, 'без собеседника')
  report.check('Боб вернулся: сообщение и картинка дошли', late && lateBytes !== null && b4a.equals(lateBytes, alone))
  const again = await bytesOf(b, idB, 'первая')
  report.check('прежние картинки у Боба после перезапуска на месте', again !== null && b4a.equals(again, first))

  await a2.close()
  await b.close()
  await testnet.destroy()
  await h.cleanup(root, [])

  sizes(report)
}

// Размеры по заголовку (core/imagesize.js). Сверено с тем, как картинки читает Chromium: 447 картинок проекта и
// снимки холста от 1 до 4096 точек по стороне, все совпали
function sizes(report) {
  report.step('8. Сколько точек в картинке, по её байтам')
  const size = (bytes, mime) => {
    const got = sizeOf(b4a.from(bytes), mime)
    return got === null ? null : got.width + 'x' + got.height
  }
  const le16 = (n) => [n & 255, n >> 8]
  report.check('PNG, JPEG и GIF читаются по заголовку', size(h.pictureHead('image/png', 640, 480), 'image/png') === '640x480' && size(h.pictureHead('image/jpeg', 640, 480), 'image/jpeg') === '640x480' && size(h.pictureHead('image/gif', 640, 480), 'image/gif') === '640x480')
  const app0 = [0xff, 0xd8, 0xff, 0xe0, 0, 16, ...b4a.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]
  report.check('у JPEG мусор между метками пропускается, как в libjpeg', size([...app0, 0x00, 0x13, 0xff, 0xff, 0xc2, 0, 17, 8, 0, 50, 0, 100, 3], 'image/jpeg') === '100x50')
  report.check('JPEG без размеров до начала данных — не картинка', size([...app0, 0xff, 0xda, 0, 8, 1, 2, 3], 'image/jpeg') === null)
  const screen = [...b4a.from('GIF89a'), ...le16(10), ...le16(10), 0, 0, 0]
  const frame = [0x2c, ...le16(5000), ...le16(5000), ...le16(10), ...le16(10), 0, 2, 1, 0, 0]
  report.check('GIF растягивается под кадр больше экрана: считается и он', size([...screen, ...frame, 0x3b], 'image/gif') === '5010x5010' && !bearable(b4a.from([...screen, ...frame, 0x3b]), 'image/gif'))
  const riff = (chunk, body) => [...b4a.from('RIFF'), 0, 0, 0, 0, ...b4a.from('WEBP'), ...b4a.from(chunk), 0, 0, 0, 0, ...body]
  report.check(
    'WebP всех трёх видов',
    size(riff('VP8X', [0, 0, 0, 0, 0x7f, 2, 0, 0xdf, 1, 0]), 'image/webp') === '640x480' &&
      size(riff('VP8L', [0x2f, 0x7f, 0xc2, 0x77, 0, 0, 0, 0, 0, 0]), 'image/webp') === '640x480' &&
      size(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 0x80, 2, 0xe0, 1]), 'image/webp') === '640x480'
  )
  report.check('мусор, обрывок и неизвестный вид — не картинка', size([1, 2, 3], 'image/png') === null && size(h.pictureHead('image/png').subarray(0, 20), 'image/png') === null && size(h.pictureHead('image/png'), 'image/svg+xml') === null)
  report.check('ровно 4096 × 4096 — можно, на точку больше — нет', bearable(h.pictureHead('image/png', 4096, 4096), 'image/png') && !bearable(h.pictureHead('image/png', 4097, 4096), 'image/png') && MAX_PIXELS === 4096 * 4096)
}
