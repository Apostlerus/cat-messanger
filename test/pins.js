// Проверка «Закреплённые чаты» (core/pins.js).
//
// Ядра приложения в одном процессе, соединяются через Hyperswarm с местными узлами DHT. Алиса знакома с Борисом
// и Верой, у неё есть группа с Борисом. Второе устройство Алисы подключается позже: закрепление приходит к нему
// по каналу своих устройств, а потом обратно.
const h = require('./helpers')
const { isPinKey } = require('../core/pins')

const WAIT = 40000

module.exports = async function pinsCheck(report) {
  // ---------------------------------------------------------------
  report.step('1. Ключ чата')
  const key = 'ab'.repeat(32)
  report.check('ключ — g или p и 64 знака hex', isPinKey('g' + key) && isPinKey('p' + key) && !isPinKey('x' + key) && !isPinKey('g' + key.slice(2)) && !isPinKey(key) && !isPinKey(null))

  const w = await h.world('pins')
  const until = (fn, timeout = WAIT) => h.until(fn, timeout)
  const address = (app) => app.profile().address
  const refusal = async (action) => {
    try {
      await action()
      return ''
    } catch (err) {
      return err.message
    }
  }
  const meet = async (first, second) => {
    const { id, invite } = await first.createChat(address(second))
    await second.acceptInvite(invite)
    await until(async () => {
      const mine = (await first.listChats()).find((c) => c.id === id)
      const theirs = (await second.listChats()).find((c) => c.peer === address(first))
      return mine.peerJoined && theirs !== undefined && theirs.state === 'ready' && theirs.peerJoined
    })
    return id
  }
  // Как app называет чаты сверху вниз: имя группы или адрес собеседника
  const order = async (app) => (await app.listChats()).map((c) => (c.group !== null ? c.group.title : c.peer))
  const chatWith = async (app, other) => (await app.listChats()).find((c) => c.group === null && c.peer === address(other))
  const groupIn = async (app, title) => (await app.listChats()).find((c) => c.group !== null && c.group.title === title)

  try {
    const a = await w.start('a')
    const b = await w.start('b')
    const c = await w.start('c')
    const withB = await meet(a, b)
    const withC = await meet(a, c)
    await a.groups.create('Дача', [address(b)])
    await until(async () => (await groupIn(a, 'Дача')) !== undefined)

    // ---------------------------------------------------------------
    report.step('2. Закрепить и открепить')
    const before = await order(a)
    report.check('сначала не закреплено ничего', (await a.listChats()).every((chat) => chat.pinned === null), before.join(' / '))
    await a.pinChat(withB, true)
    let list = await a.listChats()
    report.check('закреплённый чат встал первым, с временем закрепления', list[0].id === withB && Number.isSafeInteger(list[0].pinned) && list.slice(1).every((chat) => chat.pinned === null), (await order(a)).join(' / '))
    // Новое сообщение в незакреплённом чате не поднимает его над закреплённым
    await c.send((await chatWith(c, a)).id, 'Привет от Веры')
    await until(async () => ((await chatWith(a, c)).last || {}).text === 'Привет от Веры')
    list = await a.listChats()
    report.check('свежая переписка встаёт под закреплённым, а не над ним', list[0].id === withB && list[1].id === withC, (await order(a)).join(' / '))
    const dacha = (await groupIn(a, 'Дача')).id
    await a.pinChat(dacha, true)
    list = await a.listChats()
    report.check('группу тоже можно закрепить; последний закреплённый — первым', list[0].id === dacha && list[1].id === withB, (await order(a)).join(' / '))
    await a.pinChat(withB, true)
    report.check('повторное «закрепить» порядок не меняет', (await a.listChats())[0].id === dacha)
    report.check('чужой id не принимается', /Такого чата нет/.test(await refusal(() => a.pinChat('00'.repeat(8), true))))

    // ---------------------------------------------------------------
    report.step('3. Второе своё устройство')
    const a2 = await w.pair('a2', a)
    const pinnedAt = async (app, other) => ((await chatWith(app, other)) || {}).pinned || null
    const groupPinned = async (app) => ((await groupIn(app, 'Дача')) || {}).pinned || null
    await until(async () => (await pinnedAt(a2, b)) !== null && (await groupPinned(a2)) !== null)
    report.check('закрепление пришло на второе устройство, время то же', (await pinnedAt(a2, b)) === (await pinnedAt(a, b)) && (await groupPinned(a2)) === (await groupPinned(a)))
    const top = async (app) => {
      const first = (await app.listChats())[0]
      return first === undefined ? null : first.group !== null ? first.group.title : first.peer
    }
    report.check('и порядок тот же: группа первой, Борис за ней', (await top(a2)) === 'Дача' && (await order(a2))[1] === address(b), (await order(a2)).join(' / '))
    await a2.pinChat((await chatWith(a2, b)).id, false)
    await until(async () => (await pinnedAt(a, b)) === null)
    report.check('открепили на втором — открепилось и на первом', (await pinnedAt(a, b)) === null && (await groupPinned(a)) !== null)

    // ---------------------------------------------------------------
    report.step('4. Порознь и после перезапуска')
    await w.stop('a2')
    await a.pinChat(withC, true)
    let twin = await w.start('a2')
    await until(async () => (await pinnedAt(twin, c)) !== null)
    report.check('закреплённое, пока второе устройство было выключено, дошло до него после включения', (await pinnedAt(twin, c)) === (await pinnedAt(a, c)))
    report.check('откреплённое до выключения так и осталось откреплённым', (await pinnedAt(twin, b)) === null)
    const atC = await pinnedAt(a, c)
    await w.stop('a')
    await twin.pinChat((await groupIn(twin, 'Дача')).id, false)
    const back = await w.start('a')
    report.check('после перезапуска закреплённое на месте сразу, с диска', (await pinnedAt(back, c)) === atC)
    await until(async () => (await groupPinned(back)) === null)
    report.check('открепили на втором, пока первое было выключено, — открепилось и на первом', (await groupPinned(back)) === null)

    // ---------------------------------------------------------------
    report.step('5. Отметки из сети')
    const keyC = 'p' + c.identity
    back.pins.heard({ type: 'pins', pins: { [keyC]: { on: false, ts: atC - 1 } } })
    report.check('более ранняя отметка не перебивает', (await pinnedAt(back, c)) === atC)
    back.pins.heard({ type: 'pins', pins: { [keyC]: { on: false, ts: atC } } })
    report.check('при равном времени остаётся «закреплён»: итог не зависит от порядка', (await pinnedAt(back, c)) === atC)
    const odd = 'g' + 'cd'.repeat(32)
    back.pins.heard({ type: 'pins', pins: { [keyC]: { on: false, ts: atC + 1 }, x1: { on: true, ts: 5 }, [odd]: { on: 'yes', ts: 5 } } })
    report.check('более поздняя снимает, негодные ключи и отметки пропускаются', (await pinnedAt(back, c)) === null && !back.pins.marks.has('x1') && !back.pins.marks.has(odd))
    await until(async () => (await pinnedAt(twin, c)) === null)
    report.check('принятое из сети уходит и остальным своим устройствам', (await pinnedAt(twin, c)) === null)
    back.pins.heard({ type: 'pins', pins: Object.fromEntries([...Array(5000).keys()].map((i) => ['p' + i.toString(16).padStart(64, '0'), { on: true, ts: 1 }])) })
    report.check('слишком длинный список не принимается целиком', back.pins.marks.size < 10, String(back.pins.marks.size))
    report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  } finally {
    await w.end()
  }
}
