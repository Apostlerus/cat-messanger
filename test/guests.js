// Проверка «Пригласить в Kot» (core/guests.js): одно приглашение на всех и чат только с согласия.
//
// Ядра приложения в одном процессе, соединяются через Hyperswarm с местными узлами DHT. Алиса приглашает, остальные
// просятся к ней. Друг с другом они до этого не знакомы, и общих чатов у них нет.
const crypto = require('hypercore-crypto')
const h = require('./helpers')
const { hex, unhex } = require('../core/base')
const { encodeAddress, decodeAddress, encodeInvite, encodeOpenInvite, decodeInvite } = require('../core/codec')

const WAIT = 40000

const refusal = async (action) => {
  try {
    await action()
    return ''
  } catch (err) {
    return err.message
  }
}

module.exports = async function guestsCheck(report) {
  // ---------------------------------------------------------------
  report.step('1. Строка приглашения')
  const identity = crypto.randomBytes(32)
  const secret = crypto.randomBytes(32)
  const line = encodeOpenInvite({ identity, secret })
  const read = decodeInvite(line)
  report.check('104 знака; читаются адрес хозяина и секрет', line.length === 104 && read.open && hex(read.identity) === hex(identity) && hex(read.secret) === hex(secret))
  const letter = 'Привет! Пиши мне в Kot (версия 0.25.0, https://example.org/kot).\n\nВставь это сообщение целиком:\n' + line + '\n\nДо связи!'
  report.check('приглашение находится внутри сообщения, и заглавными тоже', hex(decodeInvite(letter).secret) === hex(secret) && hex(decodeInvite(letter.toUpperCase()).secret) === hex(secret))
  const plain = encodeInvite({ key: identity, encryptionKey: secret })
  report.check('приглашение в чат читается как прежде, и одно, и среди слов', !decodeInvite(plain).open && hex(decodeInvite('Вот: ' + plain).key) === hex(identity) && hex(decodeInvite(plain.slice(0, 50) + '\n ' + plain.slice(50)).key) === hex(identity))
  const odd = await refusal(() => decodeInvite('y' + line))
  report.check('строка длиннее или слова без приглашения — отказ', /Это не приглашение/.test(odd) && /Это не приглашение/.test(await refusal(() => decodeInvite('Привет!'))) && /Это не приглашение/.test(await refusal(() => decodeInvite(null))))
  report.check('вместо адреса его не принимают и говорят, куда вставить', /Войти по приглашению/.test(await refusal(() => decodeAddress(line))))

  const w = await h.world('guests', { guests: { seek: 1500 } })
  const until = (fn, timeout = WAIT) => h.until(fn, timeout)
  const address = (app) => app.profile().address
  const asking = (app) => app.guests.state().guests
  const asks = (app) => app.guests.state().asks
  const chatWith = async (app, other) => (await app.listChats()).find((c) => c.group === null && c.peer === address(other))
  const talk = async (from, to, text) => {
    await from.send((await chatWith(from, to)).id, text)
    return until(async () => (((await chatWith(to, from)) || {}).last || {}).text === text)
  }

  try {
    let a = await w.start('a')
    const b = await w.start('b')
    await a.setName('Алиса')
    await b.setName('Борис')

    // ---------------------------------------------------------------
    report.step('2. Попросить и принять')
    report.check('сначала приглашения нет', a.guests.state().invite === null && asking(a).length === 0)
    const invite = await a.guests.invite()
    report.check('приглашение заводится одно: второй раз строка та же', invite === (await a.guests.invite()) && a.guests.state().invite === invite && decodeInvite(invite).open)
    report.check('своё приглашение себе не годится', /ваше собственное/.test(await refusal(() => a.acceptInvite(invite))))
    const asked = await b.acceptInvite('Пиши мне в Kot:\n' + invite)
    report.check('гость просит, а не входит: чата ещё нет', asked.id === null && (await b.listChats()).length === 0 && asks(b).length === 1 && asks(b)[0].address === address(a))
    await until(() => asking(a).length === 1 && asks(b)[0].told)
    report.check('хозяин видит, кто просит: имя и адрес', asking(a).length === 1 && asking(a)[0].name === 'Борис' && asking(a)[0].address === address(b), JSON.stringify(asking(a)))
    report.check('гость знает, что просьба дошла', asks(b)[0].told === true)
    report.check('чата у хозяина от этого не появилось', (await a.listChats()).length === 0)
    // Соединение одно, и журналы на нём не называются: устройства друг для друга ещё чужие
    report.check('до согласия хранилища друг другу не показаны', a.peers().count === 0 && b.peers().count === 0, a.peers().count + ' и ' + b.peers().count)
    const { id } = await a.guests.accept(address(b))
    report.check('принят: у хозяина чат с этим человеком, просьбы больше нет', (await chatWith(a, b)).id === id && asking(a).length === 0)
    await until(async () => ((await chatWith(b, a)) || {}).state === 'ready')
    report.check('у гостя чат появился сам, просьба убрана', (await chatWith(b, a)).state === 'ready' && asks(b).length === 0)
    report.check('переписка идёт в обе стороны', (await talk(a, b, 'Привет, Борис')) && (await talk(b, a, 'Привет, Алиса')))
    const again = await b.acceptInvite(invite)
    report.check('то же приглашение ещё раз — открывается готовый чат', again.existing === true && again.id === (await chatWith(b, a)).id && asks(b).length === 0)

    // ---------------------------------------------------------------
    report.step('3. Отклонить')
    let c = await w.start('c')
    await c.acceptInvite(invite)
    await until(() => asking(a).length === 1 && asks(c)[0].told)
    report.check('по тому же приглашению просит второй; имени у него нет', asking(a).length === 1 && asking(a)[0].address === address(c) && asking(a)[0].name === '')
    await a.guests.decline(address(c))
    report.check('отклонён: из просьб исчез, чата нет', asking(a).length === 0 && (await chatWith(a, c)) === undefined)
    report.check('принять уже отклонённого нельзя', /больше нет/.test(await refusal(() => a.guests.accept(address(c)))))
    await w.stop('c')
    c = await w.start('c')
    await until(() => c.guests.handover.met().length > 0 && a.guests.handover.met().some((link) => link.identity === c.identity && link.asked))
    report.check('после перезапуска гость просит снова, но хозяин его больше не видит', asks(c).length === 1 && asking(a).length === 0)
    report.check('что ему отказали, гостю не сказано', asks(c)[0].told === true && Object.keys(asks(c)[0]).sort().join() === 'address,at,told')

    // ---------------------------------------------------------------
    report.step('4. Хозяин не на связи')
    await w.stop('a')
    const d = await w.start('d')
    await d.setName('Дина')
    await d.acceptInvite(invite)
    await h.sleep(1000)
    report.check('хозяина нет в сети: просьба ждёт', asks(d).length === 1 && asks(d)[0].told === false)
    a = await w.start('a')
    report.check('приглашение после перезапуска то же', a.guests.state().invite === invite)
    await until(() => asking(a).length === 1)
    report.check('хозяин появился, и просьба дошла сама', asking(a).length === 1 && asking(a)[0].name === 'Дина')

    // ---------------------------------------------------------------
    report.step('5. Второе своё устройство')
    const a2 = await w.pair('a2', a)
    await until(() => a2.guests.state().invite === invite && asking(a2).length === 1)
    report.check('на нём то же приглашение и та же просьба', a2.guests.state().invite === invite && asking(a2)[0].address === address(d))
    await w.stop('d')
    await a2.guests.accept(address(d))
    await until(async () => asking(a).length === 0 && (await chatWith(a, d)) !== undefined)
    report.check('приняли на втором — на первом просьбы нет, а чат есть', asking(a).length === 0 && (await chatWith(a, d)) !== undefined)
    await a.guests.stop()
    await until(() => a2.guests.state().invite === null)
    report.check('отключили на первом — отключилось и на втором', a.guests.state().invite === null && a2.guests.state().invite === null)
    await w.stop('a2')
    const late = await w.start('d')
    await until(async () => ((await chatWith(late, a)) || {}).state === 'ready')
    report.check('принятый, которого не было в сети, входит и после отключения', ((await chatWith(late, a)) || {}).state === 'ready' && asks(late).length === 0)
    await until(() => a.guests.topics.size === 0)
    report.check('после этого хозяин по старому приглашению не ищется', a.guests.topics.size === 0 && a.guests.marks.size === 0, a.guests.topics.size + ' и ' + a.guests.marks.size)

    // ---------------------------------------------------------------
    report.step('6. Отключённое и новое приглашение')
    const e = await w.start('e')
    await e.acceptInvite(invite)
    await h.sleep(4000)
    report.check('по отключённому приглашению просьба не доходит', asks(e)[0].told === false && asking(a).length === 0)
    const second = await a.guests.invite()
    report.check('новое приглашение — другая строка', second !== invite)
    await e.acceptInvite(second)
    await c.acceptInvite(second)
    await until(() => asking(a).length === 2)
    report.check('по новому просят оба, и отклонённый раньше тоже', asking(a).length === 2 && asks(e).length === 1, String(asking(a).length))
    await e.guests.cancel(address(a))
    report.check('гость передумал: просьбы у него нет', asks(e).length === 0 && e.guests.topics.size === 0)
    await a.guests.stop()
    report.check('отключили приглашение — просьбы без ответа пропали', asking(a).length === 0 && a.guests.marks.size === 0)
    await c.guests.cancel(address(a))

    // ---------------------------------------------------------------
    report.step('7. Чужие люди с этой строкой')
    const third = await a.guests.invite()
    const key = hex(decodeInvite(third).secret)
    // Вор выдаёт себя за хозяина: объявляет себя по тому же секрету. Хозяин в это время не в сети
    await w.stop('a')
    const thief = await w.start('thief')
    thief.guests.invites.set(key, { at: Date.now(), off: false })
    thief.guests.review()
    await e.acceptInvite(third)
    await until(() => [...thief.links.keys()].length > 0, 15000)
    await h.sleep(2500)
    const linked = [...thief.links.keys()].length
    report.check('соединиться с гостем он может', linked > 0, String(linked))
    report.check('но гость себя не назвал и просьбу не отправил', thief.guests.handover.met().length === 0 && asking(thief).length === 0 && asks(e)[0].told === false)
    // Другой гость с той же строкой ничего не узнаёт: гости себя в сети не объявляют
    await c.acceptInvite(third)
    await h.sleep(2500)
    report.check('гости друг друга не встречают', c.guests.handover.met().length === 0 && e.guests.handover.met().length === 0)
    await w.stop('thief')
    await c.guests.cancel(address(a))
    await e.guests.cancel(address(a))

    // Собеседник давно в чате, но просит снова: это могло быть украденное у него устройство
    a = await w.start('a')
    await until(async () => (await chatWith(a, b)).peerJoined)
    const said = []
    const fake = (who, on = key) => ({ identity: who, key: on, say: (message) => said.push(message) })
    a.guests._receive(fake(b.identity), { type: 'ask', name: 'Борис' })
    report.check('приглашение в чат тому, кто в нём уже был, не отдаётся', said.length === 0 && asking(a).length === 0, JSON.stringify(said))
    for (let i = 0; i < 150; i++) a.guests._receive(fake(hex(crypto.randomBytes(32))), { type: 'ask', name: 'Гость ' + i })
    report.check('ждущих ответа не больше ста', asking(a).length === 100 && said.length === 0, String(asking(a).length))
    const chatty = fake(asking(a).map((one) => hex(decodeAddress(one.address)))[0])
    a.guests._receive(chatty, { type: 'ask', name: 'Первое имя' })
    a.guests._receive(chatty, { type: 'ask', name: 'Второе имя' })
    report.check('одно соединение — одна просьба', asking(a).some((one) => one.name === 'Первое имя') && !asking(a).some((one) => one.name === 'Второе имя'))
    a.guests._receive(fake(hex(crypto.randomBytes(32)), hex(crypto.randomBytes(32))), { type: 'ask', name: 'Чужой' })
    report.check('по неизвестному секрету просьба не принимается', !asking(a).some((one) => one.name === 'Чужой'))
    await a.guests.stop()
    await until(() => a.guests.marks.size === 0)

    // ---------------------------------------------------------------
    report.step('8. Позвали друг друга сразу оба')
    const [f, g] = [await w.start('f'), await w.start('g')]
    await f.acceptInvite(await g.guests.invite())
    await g.acceptInvite(await f.guests.invite())
    await until(() => asking(f).length === 1 && asking(g).length === 1)
    report.check('просьба видна у обоих', asking(f).length === 1 && asking(g).length === 1)
    await f.guests.accept(address(g))
    await until(async () => ((await chatWith(g, f)) || {}).state === 'ready')
    await until(() => asking(g).length === 0, 5000)
    report.check('один принял — чат один, и у второго просить уже не о чем', (await g.listChats()).length === 1 && (await f.listChats()).length === 1 && asking(g).length === 0 && asks(f).length === 0, asking(g).length + ' и ' + asks(f).length)
    report.check('переписка между ними идёт', await talk(g, f, 'Вот мы и встретились'))
    // Чат завели мимо просьбы, по адресу: согласие уже дано, и приглашение гость получает сам
    const i = await w.start('i')
    await i.acceptInvite(g.guests.state().invite)
    await until(() => asking(g).length === 1)
    await g.createChat(address(i))
    await until(async () => ((await chatWith(i, g)) || {}).state === 'ready')
    report.check('завели чат по адресу — просьба исполнена', asking(g).length === 0 && ((await chatWith(i, g)) || {}).state === 'ready', String(asking(g).length))

    // ---------------------------------------------------------------
    report.step('9. Записи от своих устройств')
    const one = hex(crypto.randomBytes(32))
    const guest = hex(crypto.randomBytes(32))
    const mark = (state, ts, name = 'Гость') => ({ secret: one, name, at: 5, state, ts })
    a.guests.heard({ type: 'guests', invites: { [one]: { at: 5, off: false } }, marks: { [guest]: mark('new', 5) } })
    report.check('приглашение и просьба приняты', a.guests.state().invite !== null && asking(a).length === 1 && asking(a)[0].address === encodeAddress(unhex(guest)))
    a.guests.heard({ type: 'guests', invites: {}, marks: { [guest]: mark('no', 7) } })
    a.guests.heard({ type: 'guests', invites: {}, marks: { [guest]: mark('new', 6) } })
    report.check('верен более поздний ответ, в каком бы порядке они ни пришли', asking(a).length === 0 && a.guests.marks.get(guest).state === 'no')
    a.guests.heard({ type: 'guests', invites: { [one]: { at: 5, off: true } }, marks: {} })
    a.guests.heard({ type: 'guests', invites: { [one]: { at: 9, off: false } }, marks: { [guest]: mark('new', 9) } })
    report.check('отключённое не включается снова', a.guests.state().invite === null && a.guests.marks.size === 0)
    a.guests.heard({ type: 'guests', invites: { x: { at: 5, off: false }, [guest]: { at: 'вчера', off: false } }, marks: { [guest]: { ...mark('new', 9), state: 'maybe' }, y: mark('new', 9) } })
    a.guests.heard({ type: 'guests', invites: null, marks: [] })
    a.guests.heard({ type: 'guests', invites: Object.fromEntries([...Array(500).keys()].map((i) => [i.toString(16).padStart(64, '0'), { at: 5, off: false }])), marks: {} })
    report.check('негодные записи и слишком длинный список не принимаются', a.guests.state().invite === null && !a.guests.invites.has('x') && a.guests.marks.size === 0)
    report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  } finally {
    await w.end()
  }
}
