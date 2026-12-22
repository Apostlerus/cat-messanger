// Проверка своих гифок (core/gifs.js): коллекция — скрытые записи чата «Сохранённые».
//
// Первая часть — без сети: карточка гифки и текст для старых сборок. Дальше — ядра приложения в одном процессе
// через Hyperswarm: Алиса с двумя устройствами и Борис.
//
// Что проверяется: гифка ложится в коллекцию из переписки и из файла, одна и та же дважды не ложится, не-гифка
// не ложится вовсе; в ленте, списке чатов и поиске «Сохранённых» гифок не видно; из коллекции гифка уходит
// собеседнику теми же байтами, и ответом тоже; коллекция с байтами приходит на второе своё устройство, а убранная
// на нём пропадает и на первом; сборка до 0.26.0 видела бы гифку с понятной подписью.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const cards = require('../core/cards')
const notes = require('../core/notes')
const { messages } = require('../core/chat')
const h = require('./helpers')

const WAIT = 40000
const KB = 1024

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
const gif = (width, height, size = 20 * KB) => b4a.concat([h.pictureHead('image/gif', width, height), crypto.randomBytes(size)])
const HASH = 'ab'.repeat(32)

module.exports = async function gifsCheck(report) {
  rules(report)
  await network(report)
}

function rules(report) {
  report.step('1. Карточка гифки')
  report.check('годная принимается', JSON.stringify(cards.cardRef({ kind: 'gif', hash: HASH, лишнее: 1 })) === JSON.stringify({ kind: 'gif', hash: HASH }))
  report.check('без отпечатка или с кривым — нет', [{ kind: 'gif' }, { kind: 'gif', hash: 'ab' }, { kind: 'gif', hash: HASH.toUpperCase() }].every((card) => cards.cardRef(card) === null))
  const { text, fields } = notes.carding({ kind: 'gif', hash: HASH })
  const said = notes.read({ type: 'msg', ts: 1, text, ...fields })
  report.check('читается из записи журнала', said !== null && said.kind === 'card' && said.card.hash === HASH && said.body === '🎬 Гифка')
  report.check('сборке до 0.26.0 понятна подпись', text === '🎬 Гифка из ваших гифок. Панель гифок есть в Kot 0.26.0 и новее', text)
  report.check('завести гифку как карточку из окна нельзя', /не бывает/.test((() => {
    try {
      cards.make({ kind: 'gif', hash: HASH }, null, 1, () => '0'.repeat(16))
      return ''
    } catch (err) {
      return err.message
    }
  })()))
}

async function network(report) {
  const w = await h.world('gifs')
  try {
    report.step('2. Коллекция на одном устройстве')
    const a = await w.start('a')
    const b = await w.start('b')
    const { id: withB, invite } = await a.createChat(address(b))
    await b.acceptInvite(invite)
    await until(async () => (await b.listChats()).some((c) => c.peer === address(a) && c.state === 'ready' && c.peerJoined) && (await a.listChats()).some((c) => c.id === withB && c.peerJoined))
    const bob = (await b.listChats())[0].id

    report.check('гифок нет, и «Сохранённые» от этого не заводятся', (await a.gifs.list()).length === 0 && (await savedOf(a)).length === 0)
    const cat = gif(320, 240)
    const png = b4a.concat([h.pictureHead('image/png', 20, 10), crypto.randomBytes(5 * KB)])
    await b.sendPicture(bob, { bytes: cat, mime: 'image/gif', width: 320, height: 240 })
    await b.sendPicture(bob, { bytes: png, mime: 'image/png', width: 20, height: 10 })
    await b.send(bob, 'просто текст')
    await until(async () => {
      const got = await feed(a, withB)
      return got.length === 3 && got.slice(0, 2).every((m) => m.image !== null && m.image.state === 'ready')
    })
    const [fromBob, picture, plain] = await feed(a, withB)
    await a.gifs.keep(withB, fromBob.pos)
    let list = await a.gifs.list()
    const [saved] = await savedOf(a)
    report.check('гифка из переписки легла, с размерами', list.length === 1 && list[0].width === 320 && list[0].height === 240 && list[0].chat === saved.id, JSON.stringify(list))
    report.check('лежит в «Сохранённых», но в их ленте её не видно', (await feed(a, saved.id)).length === 0)
    report.check('и в списке чатов у «Сохранённых» последнего нет', saved.last === null, JSON.stringify(saved.last))
    report.check('поиск её не находит', (await a.searchMessages('Гифка')).total === 0 && (await a.searchChat(saved.id, 'Гифка')).total === 0)
    const stored = await a.readPicture(saved.id, list[0].pos)
    report.check('картинка коллекции читается как картинка сообщения, байты те же', stored !== null && stored.mime === 'image/gif' && b4a.equals(stored.bytes, cat))
    report.check('та же гифка второй раз не ложится', /уже есть/.test(await refusal(() => a.gifs.keep(withB, fromBob.pos))))
    report.check('картинка не-гифка не ложится', (await refusal(() => a.gifs.keep(withB, picture.pos))) === 'Это не гифка')
    report.check('текст не ложится', (await refusal(() => a.gifs.keep(withB, plain.pos))) === 'Это не гифка')

    const dog = gif(200, 100)
    await a.gifs.add({ bytes: dog, width: 200, height: 100 })
    list = await a.gifs.list()
    report.check('гифка из файла легла первой: новые первыми', list.length === 2 && list[0].width === 200 && list[1].width === 320)
    report.check('тот же файл второй раз не ложится', /уже есть/.test(await refusal(() => a.gifs.add({ bytes: b4a.from(dog), width: 200, height: 100 }))))
    report.check('PNG под видом гифки не ложится', (await refusal(() => a.gifs.add({ bytes: png, width: 20, height: 10 }))) === 'Это не гифка')
    report.check('без размеров не ложится', /размеры/.test(await refusal(() => a.gifs.add({ bytes: gif(10, 10), width: 0, height: 10 }))))
    report.check('огромная по точкам не ложится', (await refusal(() => a.gifs.add({ bytes: gif(9000, 9000), width: 9000, height: 9000 }))) !== '')
    report.check('в ленте «Сохранённых» по-прежнему пусто', (await feed(a, saved.id)).length === 0)

    report.step('3. Отправка из коллекции')
    await a.gifs.send(withB, list[0].chat, list[0].pos)
    const toBob = async () => (await feed(b, bob)).filter((m) => m.mine === false && m.image !== null)
    await until(async () => (await toBob()).some((m) => m.image.state === 'ready'))
    const [sent] = await toBob()
    const there = await b.readPicture(bob, sent.pos)
    report.check('Борис получил ту же гифку обычной картинкой', there !== null && there.mime === 'image/gif' && b4a.equals(there.bytes, dog) && sent.image.width === 200 && sent.text === '', JSON.stringify(sent.image))
    const question = (await feed(a, withB)).find((m) => m.text === 'просто текст')
    await a.gifs.send(withB, list[1].chat, list[1].pos, question.pos)
    await until(async () => (await toBob()).length === 2)
    const answer = (await toBob())[1]
    report.check('ответ гифкой — ответ на то сообщение', answer.reply !== null && answer.reply.text === 'просто текст', JSON.stringify(answer.reply))
    report.check('гифку не из коллекции так не отправить', /Такой гифки нет/.test(await refusal(() => a.gifs.send(withB, withB, fromBob.pos))))
    report.check('и запись коллекции не из того места тоже', /Такой гифки нет/.test(await refusal(() => a.gifs.send(withB, saved.id, 99))))
    report.check('у Бориса коллекции Алисы нет', (await b.gifs.list()).length === 0)

    const texts = (await messages(a.chats.get(saved.id).base)).filter((m) => m.event === undefined).map((m) => m.text)
    report.check('вид базы для старых сборок: картинки с понятной подписью', texts.length === 2 && texts.every((t) => t.startsWith('🎬 Гифка из ваших гифок')), texts.join(' | '))

    report.step('4. Второе своё устройство')
    const a2 = await w.pair('a2', a)
    const ready = async (app) => {
      const got = await app.gifs.list()
      return got.length === 2 && (await Promise.all(got.map((one) => app.readPicture(one.chat, one.pos)))).every((one) => one !== null)
    }
    await until(() => ready(a2))
    const list2 = await a2.gifs.list()
    report.check('коллекция пришла вместе с байтами, в том же порядке', list2[0].width === 200 && b4a.equals((await a2.readPicture(list2[1].chat, list2[1].pos)).bytes, cat))
    await until(async () => (await savedOf(a2)).length === 1 && (await savedOf(a2))[0].state === 'ready')
    report.check('та же гифка и тут второй раз не ложится', /уже есть/.test(await refusal(() => a2.gifs.add({ bytes: b4a.from(cat), width: 320, height: 240 }))))
    await a2.gifs.remove(list2[0].chat, list2[0].pos)
    await until(async () => (await a.gifs.list()).length === 1 && (await a2.gifs.list()).length === 1)
    report.check('убрали на втором — пропала и на первом', (await a.gifs.list())[0].width === 320)
    report.check('у Бориса отправленная осталась', (await toBob()).length === 2)
    report.check('убрать как гифку обычное сообщение нельзя', /Такой гифки нет/.test(await refusal(() => a.gifs.remove(withB, fromBob.pos))))
    await a.gifs.add({ bytes: dog, width: 200, height: 100 })
    report.check('убранную можно положить снова', (await a.gifs.list()).length === 2)
    report.check('предупреждений ядра нет', w.warnings.length === 0, w.warnings.join('; '))
  } finally {
    await w.end()
  }
}
