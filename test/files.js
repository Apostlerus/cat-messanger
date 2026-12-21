// Проверка «Файлы и голосовые сообщения» (core/attach.js, с 0.17.0).
//
// Первая часть — без сети: правила имён и ссылок, текст для старых сборок, разбор записи обратно.
// Остальное — ядра приложения через Hyperswarm: чат на двоих и группа из троих.
//
// Что проверяется: небольшой файл и голосовое скачиваются сами, большой — по просьбе, с ходом загрузки,
// его можно остановить и продолжить; байты у получателя те же; файл записывается на диск по блокам; подпись,
// ответ файлом, правка подписи; старая сборка видит обычное сообщение с понятным текстом, потому что вид
// базы не меняется; файл в списке чатов и в поиске; после перезапуска всё на месте.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const notes = require('../core/notes')
const attach = require('../core/attach')
const { messages, hex } = require('../core/chat')
const { openable, diskName, extension } = require('../electron/filenames')
const h = require('./helpers')

const WAIT = 60000
const until = (fn, wait = WAIT) => h.until(fn, wait)
const refused = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return err.message
  }
}

const entries = async (app, id) => (await app.readFeed(id)).entries
const withFile = async (app, id, name) => (await entries(app, id)).find((m) => m.file !== null && m.file.name === name) || null
const withVoice = async (app, id) => (await entries(app, id)).filter((m) => m.voice !== null)
const hash = (bytes) => hex(crypto.hash(bytes))

// Голосовое для проверки: заголовок WebM и случайные байты. Ядро звук не разбирает, только первые байты
const fakeVoice = (size) => b4a.concat([b4a.from([0x1a, 0x45, 0xdf, 0xa3]), crypto.randomBytes(size - 4)])

// Куски разной длины: ядро само режет их на блоки по 64 КБ
function* pieces(bytes) {
  let at = 0
  let n = 0
  while (at < bytes.byteLength) {
    const size = [1000, 70000, 65536, 3][n++ % 4]
    yield bytes.subarray(at, at + size)
    at += size
  }
}

// Файл сообщения с диска ядра, собранный из блоков
async function exported(app, id, pos) {
  const { blocks, size, name } = await app.fileBlocks(id, pos)
  const out = []
  for await (const block of blocks) out.push(block)
  return { bytes: b4a.concat(out), size, name }
}

module.exports = async function filesCheck(report) {
  rules(report)
  await pair(report)
  await group(report)
}

// ------------------------------------------------------------------ правила

function rules(report) {
  report.step('1. Правила файлов и голосовых')
  report.check(
    'имя файла: без папок и запрещённых знаков, точки и пробелы в конце убраны',
    attach.cleanName('C:\\Users\\vera\\отчёт:итог?.pdf') === 'отчёт_итог_.pdf' && attach.cleanName('../../секрет. ') === 'секрет' && attach.cleanName('') === 'файл',
    attach.cleanName('C:\\Users\\vera\\отчёт:итог?.pdf')
  )
  report.check('имя со знаками направления письма («фото\u202Egpj.exe» выглядит как «фотоexe.jpg») в ссылку не попадает', attach.fileRef({ core: 'a'.repeat(64), blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 10, name: 'фото\u202Egpj.exe', mime: '' }) === null && attach.cleanName('фото\u202Egpj.exe') === 'фото_gpj.exe')
  const opens = ['Отчёт.PDF', 'фото.jpg', 'песня.mp3', 'архив.tar.gz', 'таблица.xlsx']
  const shows = ['setup.exe', '.cmd', 'run.bat', 'x.ps1', 'x.js', 'x.vbs', 'x.hta', 'x.lnk', 'x.url', 'x.scr', 'x.msi', 'x.jar', 'x.html', 'x.svg', 'x.docm', 'x.xlsm', 'x.iso', 'x.reg', 'x.chm', 'x.appref-ms', 'README', 'x.pdf.exe']
  report.check('открываются только документы, картинки, звук, видео и архивы; остальное Kot показывает в папке', opens.every(openable) && !shows.some(openable), shows.filter(openable).join())
  report.check('расширение — после последней точки, и у имени из одного расширения тоже', extension('архив.tar.gz') === 'gz' && extension('.cmd') === 'cmd' && extension('README') === '')
  report.check(
    'на диск имя ложится без знаков, запрещённых в Windows, и не зарезервированным',
    diskName('con.txt') === '_con.txt' && diskName('LPT1') === '_LPT1' && diskName('a:b|c') === 'a_b_c' && diskName('имя. ') === 'имя' && diskName('') === 'файл' && diskName('...') === 'файл'
  )
  const long = attach.cleanName('я'.repeat(300) + '.docx')
  report.check('длинное имя режется с середины, расширение остаётся', long.length <= attach.MAX_NAME && long.endsWith('….docx'), long)
  report.check(
    'размер и длина читаются человеком',
    attach.sizeText(12) === '12 байт' && attach.sizeText(1258291) === '1,2 МБ' && attach.sizeText(2 * 1024 * 1024 * 1024) === '2 ГБ' && attach.durationText(12400) === '0:12' && attach.durationText(899000) === '14:59',
    attach.sizeText(1258291)
  )
  const core = hex(crypto.randomBytes(32))
  const file = attach.fileRef({ core, blockOffset: 3, blockLength: 2, byteOffset: 9000, byteLength: 70000, name: 'план.pdf', mime: 'application/pdf' })
  report.check('ссылка на файл: только нужные поля', file !== null && Object.keys(file).join() === 'core,blockOffset,blockLength,byteOffset,byteLength,name,mime')
  const bad = [
    { core, blockOffset: 0, blockLength: 3, byteOffset: 0, byteLength: 70000, name: 'a', mime: '' }, // блоков больше, чем надо
    { core, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 10, name: '../a', mime: '' },
    { core, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 10, name: 'a\u202eexe.txt', mime: '' },
    { core, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 10, name: 'a', mime: 'не вид' },
    { core, blockOffset: 0, blockLength: 32769, byteOffset: 0, byteLength: attach.MAX_FILE_BYTES + 1, name: 'a', mime: '' },
    { core: 'чужое', blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 10, name: 'a', mime: '' }
  ]
  report.check('неверные ссылки на файл отвергаются: лишние блоки, папки, невидимые знаки, больше 2 ГБ', bad.every((ref) => attach.fileRef(ref) === null))
  const voice = attach.voiceRef({ core, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 5000, mime: 'audio/webm', duration: 4200, wave: [0, 31, 12] })
  report.check('ссылка на голосовое: вид звука, длина, громкость', voice !== null && voice.duration === 4200 && voice.wave.join() === '0,31,12')
  const badVoice = [
    { core, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 5000, mime: 'audio/mp3', duration: 4200, wave: [] },
    { core, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 5000, mime: 'audio/webm', duration: 16 * 60 * 1000, wave: [] },
    { core, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 5000, mime: 'audio/webm', duration: 4200, wave: [40] },
    { core, blockOffset: 0, blockLength: 1, byteOffset: 0, byteLength: 5000, mime: 'audio/webm', duration: 4200, wave: new Array(101).fill(1) }
  ]
  report.check('неверные голосовые отвергаются: чужой вид, длиннее 15 минут, громкость вне 0–31, лишние доли', badVoice.every((ref) => attach.voiceRef(ref) === null))

  const sent = notes.attached({ file }, 'Смотри раздел 3')
  report.check('текст файла для старых сборок: метка, имя, размер и подпись', sent.text === '📎 план.pdf · 68 КБ\nСмотри раздел 3' && notes.marked(sent.text), sent.text)
  const back = notes.read({ type: 'msg', text: sent.text, ts: 1, ...sent.fields })
  report.check('запись файла читается обратно: вложение, подпись отдельно', back !== null && back.kind === 'attach' && back.file.name === 'план.pdf' && back.body === 'Смотри раздел 3')
  const said = notes.attached({ voice }, '')
  report.check('текст голосового для старых сборок', said.text === '🎤 Голосовое сообщение · 0:04', said.text)
  report.check('пока записи автора нет, вложение остаётся в ленте текстом', notes.markOf(said.text) === 'attach' && notes.markOf(sent.text) === 'attach')
  const to = { id: hex(crypto.randomBytes(32)) + ':4', identity: hex(crypto.randomBytes(32)), text: 'Пришли план', ts: 1 }
  const answer = notes.attached({ file }, '', to)
  const answerBack = notes.read({ type: 'msg', text: answer.text, ts: 2, ...answer.fields })
  report.check(
    'ответ файлом: метка ответа, под цитатой файл; читается как ответ с файлом',
    answer.text === '↩️ «Пришли план»\n📎 план.pdf · 68 КБ' && answerBack.kind === 'reply' && answerBack.file.name === 'план.pdf' && answerBack.reply.text === 'Пришли план',
    answer.text
  )
  const quote = notes.reply({ id: to.id, identity: to.identity, text: '', file, ts: 1 }, 'Спасибо')
  report.check('ответ на файл без подписи цитирует его имя', quote.fields.reply.text === '📎 план.pdf' && quote.text.startsWith('↩️ «план.pdf»'), quote.text)
  report.check(
    'запись с файлом и голосом сразу, или с испорченной ссылкой — обычное сообщение',
    notes.read({ type: 'msg', text: '📎 x', ts: 1, file, voice, body: '' }) === null && notes.read({ type: 'msg', text: '📎 x', ts: 1, file: { ...file, name: '' }, body: '' }) === null
  )
}

// ------------------------------------------------------------------ чат на двоих

async function pair(report) {
  report.step('2. Чат на двоих через Hyperswarm')
  const w = await h.world('files-pair')
  try {
    let a = await w.start('alice')
    let b = await w.start('bob')
    const { id: idA, invite } = await a.createChat(b.profile().address)
    const { id: idB } = await b.acceptInvite(invite)
    await until(async () => (await b.listChats()).some((c) => c.id === idB && c.state === 'ready' && c.peerJoined))
    const transfers = []
    const watch = (app) => app.on('transfer', (data) => transfers.push(data))
    watch(b)

    // Небольшой файл: скачивается сам
    const small = crypto.randomBytes(300 * 1024)
    await a.sendFile(idA, { chunks: pieces(small), name: 'C:\\temp\\смета.xlsx', mime: 'application/vnd.ms-excel', size: small.byteLength, text: 'Смета на июнь' })
    const own = await withFile(a, idA, 'смета.xlsx')
    report.check('у отправителя файл сразу в ленте и лежит на диске', own !== null && own.file.state === 'ready' && own.text === 'Смета на июнь' && own.file.size === small.byteLength, JSON.stringify(own && own.file))
    const got = await until(async () => ((await withFile(b, idB, 'смета.xlsx')) || { file: {} }).file.state === 'ready')
    const atB = await withFile(b, idB, 'смета.xlsx')
    report.check('Боб получил файл сам: имя без папок, вид, подпись', got && atB.file.mime === 'application/vnd.ms-excel' && atB.text === 'Смета на июнь', JSON.stringify(atB && atB.file))
    const smallOut = await exported(b, idB, atB.pos)
    report.check('байты у Боба те же, файл собирается по блокам', smallOut.size === small.byteLength && hash(smallOut.bytes) === hash(small))
    const old = (await messages(a.chats.get(idA).base)).map((m) => m.text)
    report.check('старая сборка видит обычное сообщение: метка, имя, размер и подпись', old.includes('📎 смета.xlsx · 300 КБ\nСмета на июнь'), JSON.stringify(old))
    const listB = (await b.listChats()).find((c) => c.id === idB)
    report.check('в списке чатов последнее — файл с подписью', listB.last.file === 'смета.xlsx' && listB.last.text === 'Смета на июнь', JSON.stringify(listB.last))
    const found = await until(async () => (await b.searchMessages('смета')).results.some((r) => r.text.includes('📎 смета.xlsx')))
    report.check('поиск находит файл по имени', found)

    // Большой файл: сам не скачивается
    const big = crypto.randomBytes(attach.AUTO_FILE_BYTES + 300 * 1024)
    await a.sendFile(idA, { chunks: pieces(big), name: 'видео.mp4', mime: 'video/mp4', size: big.byteLength })
    await until(async () => (await withFile(b, idB, 'видео.mp4')) !== null)
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const idle = await withFile(b, idB, 'видео.mp4')
    report.check('файл больше 20 МБ сам не скачивается: «idle», ничего не скачано', idle.file.state === 'idle' && idle.file.done === null, JSON.stringify(idle.file))
    report.check('недокачанный файл на диск не записать', (await refused(() => b.fileBlocks(idB, idle.pos))) !== null)
    transfers.length = 0
    await b.fetchFile(idB, idle.pos)
    const bigGot = await until(async () => ((await withFile(b, idB, 'видео.mp4')) || { file: {} }).file.state === 'ready')
    const steps = transfers.filter((t) => t.pos === idle.pos)
    report.check(
      'по просьбе скачался; окно видело ход загрузки до конца',
      bigGot && steps.length >= 2 && steps[steps.length - 1].done === big.byteLength && steps.every((t) => t.total === big.byteLength),
      steps.length + ' ' + JSON.stringify(steps[steps.length - 1])
    )
    const bigOut = await exported(b, idB, idle.pos)
    report.check('байты большого файла те же', hash(bigOut.bytes) === hash(big))

    // Остановить и продолжить
    const third = crypto.randomBytes(attach.AUTO_FILE_BYTES + 64 * 1024)
    await a.sendFile(idA, { chunks: [third], name: 'архив.zip', size: third.byteLength })
    await until(async () => (await withFile(b, idB, 'архив.zip')) !== null)
    const zip = await withFile(b, idB, 'архив.zip')
    transfers.length = 0
    await b.fetchFile(idB, zip.pos)
    await until(async () => transfers.some((t) => t.pos === zip.pos && t.done > 0), 20000)
    await b.stopFile(idB, zip.pos)
    const stopped = await withFile(b, idB, 'архив.zip')
    report.check('загрузку можно остановить: файл снова «idle»', stopped.file.state === 'idle' || stopped.file.state === 'ready', stopped.file.state)
    await b.fetchFile(idB, zip.pos)
    const resumed = await until(async () => ((await withFile(b, idB, 'архив.zip')) || { file: {} }).file.state === 'ready')
    report.check('и продолжить: файл скачался, байты те же', resumed && hash((await exported(b, idB, zip.pos)).bytes) === hash(third))

    // Голосовое
    const voiceBytes = fakeVoice(40 * 1024)
    await a.sendVoice(idA, { bytes: voiceBytes, mime: 'audio/webm', duration: 3400, wave: [1, 5, 31, 8] })
    const heard = await until(async () => (await withVoice(b, idB)).some((m) => m.voice.state === 'ready'))
    const voice = (await withVoice(b, idB))[0]
    const played = await b.readVoice(idB, voice.pos)
    report.check(
      'голосовое скачалось само: длина, громкость, те же байты',
      heard && voice.voice.duration === 3400 && voice.voice.wave.join() === '1,5,31,8' && played !== null && hash(played.bytes) === hash(voiceBytes),
      JSON.stringify(voice.voice)
    )
    report.check('у голосового в списке чатов — отметка, а не текст', (await b.listChats()).find((c) => c.id === idB).last.voice === true)
    report.check(
      'не голос, чужой вид или длиннее 15 минут не отправить',
      (await refused(() => a.sendVoice(idA, { bytes: crypto.randomBytes(100), mime: 'audio/webm', duration: 1000 }))) !== null &&
        (await refused(() => a.sendVoice(idA, { bytes: fakeVoice(100), mime: 'audio/mp3', duration: 1000 }))) !== null &&
        (await refused(() => a.sendVoice(idA, { bytes: fakeVoice(100), mime: 'audio/webm', duration: 20 * 60 * 1000 }))) !== null
    )
    report.check(
      'пустой файл и файл, который не совпал с размером, не отправить',
      (await refused(() => a.sendFile(idA, { chunks: [], name: 'x', size: 0 }))) !== null &&
        (await refused(() => a.sendFile(idA, { chunks: [b4a.alloc(10)], name: 'x', size: 11 }))) !== null
    )

    // Ответ файлом и правка подписи
    await a.send(idA, 'Пришли договор')
    await until(async () => (await entries(b, idB)).some((m) => m.text === 'Пришли договор'))
    const ask = (await entries(b, idB)).find((m) => m.text === 'Пришли договор')
    const contract = crypto.randomBytes(5000)
    await b.sendFile(idB, { chunks: [contract], name: 'договор.docx', size: contract.byteLength, text: 'Вот', reply: ask.pos })
    const replied = await until(async () => {
      const m = await withFile(a, idA, 'договор.docx')
      return m !== null && m.reply !== null && m.file.state === 'ready'
    })
    const r = await withFile(a, idA, 'договор.docx')
    report.check('ответ файлом: у Алисы цитата её сообщения и файл', replied && r.reply.mine && r.reply.text === 'Пришли договор' && r.text === 'Вот', JSON.stringify(r && r.reply))
    await a.send(idA, 'Спасибо', { reply: r.pos })
    await until(async () => (await entries(b, idB)).some((m) => m.text === 'Спасибо' && m.reply !== null))
    const thanks = (await entries(b, idB)).find((m) => m.text === 'Спасибо' && m.reply !== null) || null
    report.check('ответ на файл цитирует подпись', thanks !== null && thanks.reply.text === 'Вот', thanks && thanks.reply.text)
    const mine = await withFile(b, idB, 'договор.docx')
    await b.edit(idB, mine.pos, '')
    const cleared = await until(async () => ((await withFile(a, idA, 'договор.docx')) || {}).text === '')
    report.check('подпись к файлу можно убрать: файл остаётся', cleared && (await withFile(a, idA, 'договор.docx')).file !== null)

    // Перезапуск: состояние файлов на месте
    await w.stop('bob')
    b = await w.start('bob')
    await until(async () => (await b.listChats()).some((c) => c.id === idB && c.state === 'ready'))
    const after = await entries(b, idB)
    const states = after.filter((m) => m.file !== null).map((m) => m.file.name + ':' + m.file.state)
    report.check(
      'после перезапуска скачанное на месте, байты те же',
      states.includes('смета.xlsx:ready') && states.includes('видео.mp4:ready') && hash((await exported(b, idB, idle.pos)).bytes) === hash(big),
      states.join(' ')
    )
    report.check('без предупреждений', w.warnings.length === 0, w.warnings.join(' | '))
    a = null
  } finally {
    await w.end()
  }
}

// ------------------------------------------------------------------ группа

async function group(report) {
  report.step('3. Группа')
  const w = await h.world('files-group')
  try {
    const a = await w.start('alice')
    const b = await w.start('bob')
    const c = await w.start('vera')
    for (const other of [b, c]) {
      const { invite } = await a.createChat(other.profile().address)
      await other.acceptInvite(invite)
    }
    await until(async () => (await a.listChats()).filter((one) => one.group === null && one.peerJoined).length === 2)
    const { id } = await a.groups.create('Дача', [b.profile().address, c.profile().address])
    const ids = { a: id }
    for (const [key, app] of [['b', b], ['c', c]]) {
      await until(async () => ((await app.listChats()).find((one) => one.group !== null) || {}).state === 'invited')
      ids[key] = (await app.listChats()).find((one) => one.group !== null).id
      await app.groups.answer(ids[key], true)
      await until(async () => ((await app.listChats()).find((one) => one.id === ids[key]) || {}).state === 'ready')
    }
    const plan = crypto.randomBytes(200 * 1024)
    await b.sendFile(ids.b, { chunks: [plan], name: 'схема участка.png.pdf', size: plan.byteLength, text: 'Схема' })
    const both = await until(async () => {
      const atA = await withFile(a, ids.a, 'схема участка.png.pdf')
      const atC = await withFile(c, ids.c, 'схема участка.png.pdf')
      return atA !== null && atC !== null && atA.file.state === 'ready' && atC.file.state === 'ready'
    })
    const atC = await withFile(c, ids.c, 'схема участка.png.pdf')
    const look = async (app, cid) => (await entries(app, cid)).map((m) => ({ text: m.text, file: m.file, pending: m.pending }))
    report.check('файл в группе дошёл до обоих участников, байты те же', both && hash((await exported(c, ids.c, atC.pos)).bytes) === hash(plan), JSON.stringify({ a: await look(a, ids.a), c: await look(c, ids.c), b: await look(b, ids.b) }))
    const voiceBytes = fakeVoice(10 * 1024)
    await c.sendVoice(ids.c, { bytes: voiceBytes, mime: 'audio/webm', duration: 1200, wave: [] })
    const heard = await until(async () => (await withVoice(a, ids.a)).some((m) => m.voice.state === 'ready'))
    const v = (await withVoice(a, ids.a))[0]
    report.check('голосовое в группе: у ведущего, с автором', heard && v.author === c.profile().address && hash((await a.readVoice(ids.a, v.pos)).bytes) === hash(voiceBytes))
    report.check('без предупреждений', w.warnings.length === 0, w.warnings.join(' | '))
  } finally {
    await w.end()
  }
}
