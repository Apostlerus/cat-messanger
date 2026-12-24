// Проверка своих стикеров (core/stickers.js): коллекция — такая же, как у гифок (core/collection.js), а уходит стикер
// картинкой с подписью, по которой его узнают (core/stickertext.js).
//
// Первая часть — без сети: тексты и карточка. Дальше — ядра приложения в одном процессе через Hyperswarm: Алиса с
// двумя устройствами и Борис.
//
// Что проверяется: стикер ложится в коллекцию из файла, одна и та же картинка дважды не ложится, большая и WebP — тоже;
// с гифками коллекция не смешивается; в ленте, списке чатов и поиске «Сохранённых» стикеров не видно; собеседник
// получает те же байты с подписью и берёт стикер себе, а обычную картинку так не взять; уведомление и поиск знают, что
// это стикер; коллекция есть на втором своём устройстве; после обновления со сборки, которая стикеров не знала,
// записи коллекции уходят из ленты в коллекцию.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const cards = require('../core/cards')
const notes = require('../core/notes')
const stickers = require('../core/stickertext')
const { messages } = require('../core/chat')
const { MAX_STICKER_BYTES } = require('../core/stickers')
const { Notices } = require('../core/notices')
const h = require('./helpers')

const WAIT = 40000
const KB = 1024
const OWN = '🐱 Свой стикер'
const HASH = 'cd'.repeat(32)

const until = (fn, timeout = WAIT) => h.until(fn, timeout)
const refusal = async (fn) => {
  try {
    await fn()
    return ''
  } catch (err) {
    return err.message
  }
}
const address = (app) => app.profile().address
const savedOf = async (app) => (await app.listChats()).filter((c) => c.group !== null && c.group.saved)
const feed = async (app, id) => (await app.readFeed(id)).entries
const image = (mime, width, height, size = 20 * KB) => b4a.concat([h.pictureHead(mime, width, height), crypto.randomBytes(size)])
// Ждёт сообщение, для которого fits вернёт true, и отдаёт его
const arrival = async (app, id, fits) => {
  await until(async () => (await feed(app, id)).some(fits))
  return (await feed(app, id)).find(fits)
}

module.exports = async function stickersCheck(report) {
  rules(report)
  await network(report)
}

function rules(report) {
  report.step('1. Тексты и карточка')
  report.check('подпись своего стикера не менялась: по ней узнаются уже отправленные', stickers.OWN === OWN, stickers.OWN)
  report.check('свой стикер — только картинка с этой подписью', stickers.isOwn(OWN, true) && !stickers.isOwn(OWN, false) && !stickers.isOwn(OWN + '!', true) && !stickers.isOwn('', true))
  report.check('встроенный — по началу текста', stickers.titleOf('🐱 Стикер: Привет') === 'Привет' && stickers.titleOf('Привет') === null && stickers.titleOf(OWN) === null)
  report.check('карточка годная принимается, лишнее отбрасывается', JSON.stringify(cards.cardRef({ kind: 'sticker', hash: HASH, лишнее: 1 })) === JSON.stringify({ kind: 'sticker', hash: HASH }))
  report.check('без отпечатка или с кривым — нет', [{ kind: 'sticker' }, { kind: 'sticker', hash: 'ab' }, { kind: 'sticker', hash: HASH.toUpperCase() }].every((card) => cards.cardRef(card) === null))
  const { text, fields } = notes.carding({ kind: 'sticker', hash: HASH })
  const said = notes.read({ type: 'msg', ts: 1, text, ...fields })
  report.check('читается из записи журнала', said !== null && said.kind === 'card' && said.card.kind === 'sticker' && said.body === '🐾 Стикер')
  report.check('сборке до 0.30.0 понятна подпись', text === '🐾 Стикер из ваших стикеров. Вкладка «Мои» есть в Kot 0.30.0 и новее', text)
}

async function network(report) {
  const w = await h.world('stickers')
  try {
    report.step('2. Коллекция из файлов')
    const a = await w.start('a')
    const b = await w.start('b')
    const { id: withB, invite } = await a.createChat(address(b))
    await b.acceptInvite(invite)
    await until(async () => (await b.listChats()).some((c) => c.peer === address(a) && c.state === 'ready' && c.peerJoined) && (await a.listChats()).some((c) => c.id === withB && c.peerJoined))
    const bob = (await b.listChats())[0].id

    report.check('стикеров нет, и «Сохранённые» от этого не заводятся', (await a.stickers.list()).length === 0 && (await savedOf(a)).length === 0)
    const cat = image('image/png', 512, 400)
    const photo = image('image/jpeg', 300, 300)
    const dance = image('image/gif', 200, 200)
    await a.stickers.add({ bytes: cat, width: 512, height: 400 })
    await a.stickers.add({ bytes: photo, width: 300, height: 300 })
    await a.stickers.add({ bytes: dance, width: 200, height: 200 })
    const list = await a.stickers.list()
    const [saved] = await savedOf(a)
    report.check('PNG, JPEG и GIF легли, новые первыми', list.map((one) => one.width).join() === '200,300,512' && list.every((one) => one.chat === saved.id), JSON.stringify(list))
    report.check('в ленте «Сохранённых» их не видно', (await feed(a, saved.id)).length === 0)
    report.check('и в списке чатов у «Сохранённых» последнего нет', saved.last === null, JSON.stringify(saved.last))
    report.check('поиск их не находит', (await a.searchMessages('Стикер')).total === 0 && (await a.searchChat(saved.id, 'Стикер')).total === 0)
    report.check('GIF-стикер в гифки не попал', (await a.gifs.list()).length === 0)
    await a.gifs.add({ bytes: b4a.from(dance), width: 200, height: 200 })
    report.check('и той же картинке в гифках место есть, а в стикерах её по-прежнему одна', (await a.gifs.list()).length === 1 && (await a.stickers.list()).length === 3)
    report.check('та же картинка второй раз не ложится', (await refusal(() => a.stickers.add({ bytes: b4a.from(cat), width: 512, height: 400 }))) === 'Этот стикер у вас уже есть')
    report.check('WebP ядро не берёт: окно переделывает его в PNG', (await refusal(() => a.stickers.add({ bytes: b4a.concat([b4a.from('RIFF\x40\x00\x00\x00WEBPVP8L'), crypto.randomBytes(KB)]), width: 10, height: 10 }))) === 'Это не стикер')
    report.check('больше 2 МБ — нет', (await refusal(() => a.stickers.add({ bytes: image('image/gif', 10, 10, MAX_STICKER_BYTES), width: 10, height: 10 }))) === 'Стикер больше 2 МБ')
    report.check('без размеров — нет', (await refusal(() => a.stickers.add({ bytes: image('image/png', 10, 10), width: 0, height: 10 }))) === 'Неверные размеры стикера')
    report.check('пустой файл — нет', (await refusal(() => a.stickers.add({ bytes: b4a.alloc(0), width: 1, height: 1 }))) === 'Пустой файл')

    report.step('3. Отправка: собеседник получает стикер')
    const shown = []
    const notices = new Notices({
      list: () => b.listChats(),
      guests: async () => [],
      ask: async (what, params) => void shown.push({ what, ...params }),
      hidden: () => true,
      locked: () => false,
      onerror: (err) => shown.push({ what: 'ошибка', text: err.message })
    })
    await notices.begin(Date.now())
    await a.stickers.send(withB, saved.id, list[2].pos)
    const toBob = async () => (await feed(b, bob)).filter((m) => m.mine === false && m.image !== null)
    await until(async () => (await toBob()).some((m) => m.image.state === 'ready'))
    const [sent] = await toBob()
    const there = await b.readPicture(bob, sent.pos)
    report.check('у Бориса та же картинка с подписью стикера', there !== null && there.mime === 'image/png' && b4a.equals(there.bytes, cat) && sent.text === OWN && sent.image.width === 512 && sent.image.height === 400, JSON.stringify([sent.text, sent.image]))
    await notices.soon()
    report.check('уведомление у Бориса говорит «Стикер»', shown.some((one) => one.text === '🐱 Стикер'), JSON.stringify(shown))
    report.check('поиск у обоих стикера не находит', (await a.searchMessages('стикер')).total === 0 && (await b.searchMessages('стикер')).total === 0)
    await b.send(bob, 'Какой стикер!')
    const question = await arrival(a, withB, (m) => m.text === 'Какой стикер!')
    await a.stickers.send(withB, saved.id, list[0].pos, question.pos)
    await until(async () => (await toBob()).length === 2)
    const answer = (await toBob())[1]
    report.check('ответ стикером — ответ на то сообщение, и это тоже стикер', answer.reply !== null && answer.reply.text === 'Какой стикер!' && answer.text === OWN, JSON.stringify([answer.reply, answer.text]))
    const [gif] = await a.gifs.list()
    report.check('гифку как стикер не отправить', (await refusal(() => a.stickers.send(withB, saved.id, gif.pos))) === 'Такого стикера нет')
    const texts = (await messages(b.chats.get(bob).base)).map((m) => m.text)
    report.check('сборка до 0.30.0 видит картинку с понятной подписью', texts.includes(OWN) && texts.some((t) => t.startsWith('↩️ «') && t.endsWith('\n' + OWN)), JSON.stringify(texts))

    report.step('4. Стикер собеседника — себе')
    report.check('у Бориса его ещё нет', (await b.stickers.find(bob, sent.pos)) === null)
    await b.stickers.keep(bob, sent.pos)
    const own = await b.stickers.list()
    const [bobSaved] = await savedOf(b)
    report.check('взял: он в его коллекции, байты те же', own.length === 1 && own[0].chat === bobSaved.id && b4a.equals((await b.readPicture(own[0].chat, own[0].pos)).bytes, cat), JSON.stringify(own))
    report.check('теперь видно, что он уже есть', JSON.stringify(await b.stickers.find(bob, sent.pos)) === JSON.stringify(own[0]))
    report.check('второй раз не берётся', (await refusal(() => b.stickers.keep(bob, sent.pos))) === 'Этот стикер у вас уже есть')
    report.check('и у Алисы свой отправленный — уже её', JSON.stringify(await a.stickers.find(withB, (await feed(a, withB)).find((m) => m.text === OWN).pos)) === JSON.stringify(list[2]))
    await a.sendPicture(withB, { bytes: image('image/png', 40, 30), mime: 'image/png', width: 40, height: 30, text: 'просто фото' })
    await until(async () => (await toBob()).some((m) => m.text === 'просто фото' && m.image.state === 'ready'))
    const plain = (await toBob()).find((m) => m.text === 'просто фото')
    report.check('обычную картинку в стикеры не взять', (await refusal(() => b.stickers.keep(bob, plain.pos))) === 'Это не стикер')
    const word = (await feed(b, bob)).find((m) => m.text === 'Какой стикер!')
    report.check('и текст тоже', (await refusal(() => b.stickers.keep(bob, word.pos))) === 'Это не стикер')
    await b.stickers.send(bob, own[0].chat, own[0].pos)
    const back = await arrival(a, withB, (m) => m.mine === false && m.text === OWN && m.image.state === 'ready')
    report.check('взятый стикер уходит обратно тем же стикером', b4a.equals((await a.readPicture(withB, back.pos)).bytes, cat))

    report.step('5. Заметки за множеством стикеров')
    // Стикеры лежат в «Сохранённых» же. Счёт показанного их не замечает: иначе после сотни добавленных подряд чат
    // открылся бы пустым, а в списке чатов пропала бы последняя заметка
    await b.send(bobSaved.id, 'Купить корм')
    await b.send(bobSaved.id, 'Позвонить маме')
    for (let n = 0; n < 60; n++) await b.stickers.add({ bytes: image('image/png', 20 + n, 20, 200), width: 20 + n, height: 20 })
    report.check('в списке чатов видна последняя заметка', (await savedOf(b))[0].last.text === 'Позвонить маме', JSON.stringify((await savedOf(b))[0].last))
    const page = await b.readFeed(bobSaved.id, { limit: 1 })
    report.check('первой страницей — она же, и сказано, что есть и раньше', page.entries.map((m) => m.text).join() === 'Позвонить маме' && page.earlier === true, JSON.stringify(page.entries.map((m) => m.text)))
    const rest = await b.readFeed(bobSaved.id, { limit: 1, before: page.entries[0].pos })
    report.check('раньше неё — первая заметка, а дальше ничего нет', rest.entries.map((m) => m.text).join() === 'Купить корм' && rest.earlier === false, JSON.stringify([rest.entries.map((m) => m.text), rest.earlier]))
    report.check('в коллекции при этом все', (await b.stickers.list()).length === 61)

    report.step('6. Второе своё устройство')
    const a2 = await w.pair('a2', a)
    await until(async () => {
      const got = await a2.stickers.list()
      return got.length === 3 && (await Promise.all(got.map((one) => a2.readPicture(one.chat, one.pos)))).every((one) => one !== null)
    })
    report.check('коллекция пришла вместе с байтами, в том же порядке', (await a2.stickers.list()).map((one) => one.width).join() === '200,300,512')
    const [first] = await a2.stickers.list()
    await a2.stickers.remove(first.chat, first.pos)
    await until(async () => (await a.stickers.list()).length === 2)
    report.check('убрали на втором — пропал и на первом, а гифка осталась', (await a.stickers.list()).map((one) => one.width).join() === '300,512' && (await a.gifs.list()).length === 1)
    report.check('у Бориса отправленные остались', (await toBob()).filter((m) => m.text === OWN).length === 2)

    report.step('7. После обновления со сборки до 0.30.0')
    // Такая сборка карточки «sticker» не знала и записала картинку с подписью
    const [{ id: mine2 }] = await savedOf(a2)
    const { base } = a2.chats.get(mine2)
    const prefix = 'feed/' + mine2 + '/'
    const said = new Map((await messages(base)).map((m) => [m.id, m.text]))
    const batch = a2.db.batch()
    for (const { key, value } of await a2.db.range({ gte: prefix + 'e/', lt: prefix + 'e0' })) {
      if (value.card === undefined || value.card.kind !== 'sticker') continue
      const { card, ...rest } = value
      batch.put(key, { ...rest, text: said.get(value.id) })
      batch.del(prefix + 'c/' + key.slice(prefix.length + 2))
    }
    await batch.flush()
    const before = await feed(a2, mine2)
    report.check('она показывала бы их в «Сохранённых» картинками', before.length === 2 && before.every((m) => m.image !== null && m.text.startsWith('🐾 Стикер из ваших стикеров')) && (await a2.stickers.list()).length === 0, JSON.stringify(before.map((m) => m.text)))
    await w.stop('a2')
    const updated = await w.start('a2')
    await until(async () => (await updated.stickers.list()).length === 2)
    report.check('после обновления они в коллекции, а из ленты ушли', (await feed(updated, mine2)).length === 0 && (await updated.stickers.list()).map((one) => one.width).join() === '300,512')
    report.check('предупреждений ядра нет', w.warnings.length === 0, w.warnings.join('; '))
  } finally {
    await w.end()
  }
}
