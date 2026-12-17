// Проверка «Профиль: аватарка, о себе, состояние, «был в сети»» (core/profiles.js).
//
// Ядра приложения в одном процессе, соединяются через Hyperswarm с местными узлами DHT. Алиса знакома с Борисом
// и Верой, у Алисы второе устройство. Борис и Вера знакомы только по группе. Ольга — на сборке до 0.16.0:
// профилей она не шлёт и чужих не слушает.
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const h = require('./helpers')
const { clean, merge, sniff, avatarRef, bucket } = require('../core/profiles')

const WAIT = 40000
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]
const PROFILE_TALK = ['profile', 'me', 'avatar-get', 'avatar']

// Картинка для ядра: оно её не разбирает, а узнаёт по первым байтам и сверяет отпечаток
const picture = (signature, size) => b4a.concat([b4a.from(signature), crypto.randomBytes(size - signature.length)])
const hashOf = (bytes) => b4a.toString(crypto.hash(bytes), 'hex')

module.exports = async function profileCheck(report) {
  // ---------------------------------------------------------------
  report.step('1. Правила профиля')
  const t = 1000
  const one = clean({ about: { text: 'Пишу диплом', ts: t }, state: { value: 'busy', ts: t }, extra: { ts: t } })
  report.check('годные поля остаются, лишние отбрасываются', one.about.text === 'Пишу диплом' && one.state.value === 'busy' && one.extra === undefined)
  const bad = clean({ about: { text: 'а\nб', ts: t }, state: { value: 'sleep', ts: t }, seen: { show: 'yes', ts: t }, avatar: { ref: { hash: 'x' }, ts: t } })
  report.check('негодные поля — как будто их не прислали', Object.keys(bad).length === 0, JSON.stringify(bad))
  report.check('без времени поле не принимается', Object.keys(clean({ about: { text: 'x' } })).length === 0 && Object.keys(clean(null)).length === 0)
  const later = merge(one, { state: { value: 'dnd', ts: t + 1 }, about: { text: 'старое', ts: t - 1 } })
  report.check('из двух значений верно более позднее, каждое поле само по себе', later.changed && later.profile.state.value === 'dnd' && later.profile.about.text === 'Пишу диплом')
  const tie1 = merge({ state: { value: 'away', ts: t } }, { state: { value: 'busy', ts: t } }).profile.state.value
  const tie2 = merge({ state: { value: 'busy', ts: t } }, { state: { value: 'away', ts: t } }).profile.state.value
  report.check('при равном времени итог не зависит от порядка', tie1 === tie2, tie1 + ' / ' + tie2)
  const webp = b4a.concat([b4a.from('RIFF'), b4a.alloc(4), b4a.from('WEBPVP8 ')])
  report.check(
    'по первым байтам узнаются JPEG, PNG, GIF и WebP',
    sniff(b4a.from([0xff, 0xd8, 0xff, 0xe0])) === 'image/jpeg' && sniff(picture(PNG, 20)) === 'image/png' && sniff(picture(GIF, 20)) === 'image/gif' && sniff(webp) === 'image/webp' && sniff(b4a.from('hello world')) === null
  )
  const ref = (crop) => avatarRef({ hash: 'ab'.repeat(32), mime: 'image/gif', size: 10, width: 100, height: 80, crop })
  report.check('обрезка — только квадрат внутри картинки', ref({ x: 20, y: 0, side: 80 }) !== undefined && ref({ x: 30, y: 0, side: 80 }) === undefined && ref({ x: 0, y: 0, side: 90 }) === undefined && ref(null).crop === null)
  const now = Date.now()
  report.check(
    'давность, когда время скрыто',
    bucket(now - HOUR, now) === 'recent' && bucket(now - 5 * DAY, now) === 'week' && bucket(now - 20 * DAY, now) === 'month' && bucket(now - 60 * DAY, now) === 'long' && bucket(null, now) === null
  )

  const w = await h.world('profile')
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
  }
  const groupIn = async (app, title) => (await app.listChats()).find((c) => c.group !== null && c.group.title === title) || null
  const stateIn = async (app, title) => ((await groupIn(app, title)) || {}).state
  const enter = async (app, title) => {
    if (!(await until(async () => (await stateIn(app, title)) === 'invited'))) throw new Error('приглашение в группу не дошло')
    const { id } = await groupIn(app, title)
    await app.groups.answer(id, true)
    if (!(await until(async () => (await stateIn(app, title)) === 'ready'))) throw new Error('в группу не впустили')
  }
  // Что app знает о собеседнике other по их чату на двоих
  const peerOf = async (app, other) => {
    const chat = (await app.listChats()).find((c) => c.group === null && c.peer === address(other))
    return chat === undefined ? null : chat.peerProfile
  }
  const personIn = async (app, title, other) => {
    const group = await groupIn(app, title)
    return group === null ? null : group.group.people.find((p) => p.address === address(other)) || null
  }

  try {
    const a = await w.start('a')
    let b = await w.start('b')
    await a.setName('Алиса')
    await b.setName('Борис')
    await meet(a, b)

    // ---------------------------------------------------------------
    report.step('2. О себе и состояние')
    report.check('длинное «о себе» не принимается', /не больше 70/.test(await refusal(() => a.profiles.setMine({ about: 'я'.repeat(71) }))))
    report.check('неизвестное состояние не принимается', /Неизвестное состояние/.test(await refusal(() => a.profiles.setMine({ state: 'sleep' }))))
    const me = await a.profiles.setMine({ about: '  Пишу   диплом,\nотвечаю вечером ', state: 'busy' })
    report.check('пробелы и переводы строк сводятся к одному пробелу', me.about === 'Пишу диплом, отвечаю вечером', me.about)
    const own = a.profile()
    report.check('своё видно сразу, вместе с остальным профилем устройства', own.about === me.about && own.state === 'busy' && own.showSeen === true && own.avatar === null && own.name === 'Алиса')
    await until(async () => ((await peerOf(b, a)) || {}).about === me.about)
    const seen = await peerOf(b, a)
    report.check('собеседник видит строку о себе, состояние и что Алиса на связи', seen.about === me.about && seen.state === 'busy' && seen.online === true, JSON.stringify(seen))

    // ---------------------------------------------------------------
    report.step('3. Аватарка')
    const png = picture(PNG, 3000)
    report.check('больше 2 МБ не принимается', /больше 2 МБ/.test(await refusal(() => a.profiles.setAvatar({ bytes: picture(PNG, 2 * 1024 * 1024 + 1), mime: 'image/png', width: 1, height: 1 }))))
    report.check('байты не того вида не принимаются', /Это не картинка/.test(await refusal(() => a.profiles.setAvatar({ bytes: png, mime: 'image/gif', width: 1, height: 1 }))))
    report.check('обрезка за краем не принимается', /обрезки/.test(await refusal(() => a.profiles.setAvatar({ bytes: png, mime: 'image/png', width: 100, height: 100, crop: { x: 50, y: 0, side: 60 } }))))
    const still = await a.profiles.setAvatar({ bytes: png, mime: 'image/png', width: 512, height: 512 })
    report.check('своя аватарка стоит сразу', still.avatar !== null && still.avatar.hash === hashOf(png) && still.avatar.crop === null)
    await until(async () => ((await peerOf(b, a)) || {}).avatar !== null)
    const got = await b.profiles.avatar(still.avatar.hash)
    report.check('собеседник получил картинку байт в байт', got !== null && b4a.equals(got.bytes, png) && got.mime === 'image/png')
    const gif = picture(GIF, 300000)
    const moving = await a.profiles.setAvatar({ bytes: gif, mime: 'image/gif', width: 400, height: 300, crop: { x: 60, y: 0, side: 300 } })
    await until(async () => (((await peerOf(b, a)) || {}).avatar || {}).hash === moving.avatar.hash)
    const shown = (await peerOf(b, a)).avatar
    report.check('анимация доходит как есть, с квадратом обрезки', shown.mime === 'image/gif' && shown.crop.x === 60 && shown.crop.side === 300 && b4a.equals((await b.profiles.avatar(shown.hash)).bytes, gif))
    report.check('прежняя картинка стёрта и у Алисы, и у Бориса', (await a.profiles.avatar(still.avatar.hash)) === null && (await b.profiles.avatar(still.avatar.hash)) === null)
    // Подложим Борису ссылку на картинку, которой у Алисы нет, и чужие байты под её отпечаток
    const fake = picture(PNG, 100)
    const fakeRef = { hash: hashOf(picture(PNG, 100)), mime: 'image/png', size: 100, width: 1, height: 1, crop: null }
    const person = b.profiles.people.get(a.identity)
    const real = person.profile.avatar
    person.profile.avatar = { ref: fakeRef, ts: real.ts }
    await b.profiles._take({ identity: a.identity, device: a.deviceKey }, { type: 'avatar', hash: fakeRef.hash, data: b4a.toString(fake, 'base64') }, false)
    report.check('байты, не совпавшие с отпечатком, не принимаются', !b.profiles.stored.has(fakeRef.hash))
    person.profile.avatar = real

    // ---------------------------------------------------------------
    report.step('4. Второе своё устройство')
    const a2 = await w.pair('a2', a)
    await until(() => a2.profiles.me().about === me.about && (a2.profiles.me().avatar || {}).hash === moving.avatar.hash)
    const twin = a2.profiles.me()
    report.check('профиль и аватарка приходят на второе устройство', twin.about === me.about && twin.state === 'busy' && twin.avatar.hash === moving.avatar.hash)
    await a2.profiles.setMine({ state: 'away' })
    await until(() => a.profiles.me().state === 'away')
    report.check('состояние, сменённое на втором устройстве, видно на первом', a.profiles.me().state === 'away')
    await until(async () => ((await peerOf(b, a)) || {}).state === 'away')
    report.check('и у собеседника', (await peerOf(b, a)).state === 'away')

    // ---------------------------------------------------------------
    report.step('5. Участник группы без чата на двоих')
    const c = await w.start('c')
    await c.setName('Вера')
    await meet(a, c)
    await a.groups.create('Дача', [b, c].map(address))
    await enter(b, 'Дача')
    await enter(c, 'Дача')
    await c.profiles.setMine({ about: 'Вера на даче' })
    const vera = picture(PNG, 2000)
    await c.profiles.setAvatar({ bytes: vera, mime: 'image/png', width: 512, height: 512 })
    const arrived = await until(async () => (((await personIn(b, 'Дача', c)) || {}).avatar || {}).hash === hashOf(vera))
    const inGroup = (await personIn(b, 'Дача', c)) || {}
    // Если не дошло — что знает Борис: профиль Веры, связи с ней и верит ли он им
    const why = () => {
      const person = b.profiles.people.get(c.identity)
      const links = (app, other) => app.handover.met().filter((link) => link.identity === other.identity).map((link) => (link.device === null ? 'без устройства' : app._trustedPeer(link) ? 'верит' : 'не верит'))
      return JSON.stringify({ профиль: person === undefined ? null : Object.keys(person.profile), картинка: b.profiles.stored.has(hashOf(vera)), уБориса: links(b, c), уВеры: links(c, b) })
    }
    report.check(
      'Борис видит аватарку Веры в списке группы и что она на связи',
      arrived && inGroup.online === true && inGroup.presence === 'online' && (inGroup.avatar || {}).hash === hashOf(vera),
      arrived ? '' : why()
    )
    report.check('и её строку о себе', b.profiles.about(c.identity).about === 'Вера на даче')
    const meIn = await personIn(c, 'Дача', c)
    report.check('своя строка в группе — со своей аватаркой', meIn.me && meIn.avatar !== null && meIn.avatar.hash === hashOf(vera))

    // ---------------------------------------------------------------
    report.step('6. «Был в сети»')
    const before = Date.now()
    await w.stop('c')
    await until(() => b.profiles.about(c.identity).online === false)
    const gone = b.profiles.about(c.identity)
    report.check('ушедшую видно не на связи, со временем ухода', gone.online === false && gone.state === null && gone.seen >= before && gone.seen <= Date.now() && gone.seenBucket === null, JSON.stringify(gone))
    await until(async () => ((await personIn(b, 'Дача', c)) || {}).online === false)
    report.check('и в списке группы', (await personIn(b, 'Дача', c)).online === false)

    // ---------------------------------------------------------------
    report.step('7. Скрытое время')
    await b.profiles.setMine({ showSeen: false })
    const hidden = b.profiles.about(c.identity)
    report.check('кто скрыл своё время, тот не видит и чужого точно', hidden.seen === null && hidden.seenBucket === 'recent')
    await until(() => (((a.profiles.people.get(b.identity) || {}).profile || {}).seen || {}).show === false)
    await w.stop('b')
    await until(() => a.profiles.about(b.identity).online === false)
    const bySeen = a.profiles.about(b.identity)
    report.check('у скрывшего видно только «недавно»', bySeen.seen === null && bySeen.seenBucket === 'recent', JSON.stringify(bySeen))
    const byVisible = a.profiles.about(c.identity)
    report.check('у остальных — точное время', typeof byVisible.seen === 'number' && byVisible.seenBucket === null)

    // ---------------------------------------------------------------
    report.step('8. После перезапуска')
    b = await w.start('b')
    const kept = b.profiles.about(a.identity)
    report.check('профиль Алисы и её аватарка хранятся на диске Бориса', kept.about === me.about && kept.avatar !== null && kept.avatar.hash === moving.avatar.hash && (await b.profiles.avatar(moving.avatar.hash)) !== null)
    report.check('свой профиль тоже', b.profiles.me().showSeen === false)

    // ---------------------------------------------------------------
    report.step('9. Чужим не верим')
    report.check('устройству по незнакомой базе не верим', !a._trustedPeer({ key: 'cd'.repeat(32), identity: b.identity, device: b.deviceKey }))
    report.check('и устройству, которое ещё не представилось', !a._trustedPeer({ key: [...a.chats.values()][0].now.key, identity: null, device: null }))

    // ---------------------------------------------------------------
    report.step('10. Собеседник на сборке до 0.16.0')
    const o = await w.start('o')
    // Как сборка до 0.16.0: профилей не шлёт, чужих не слушает, за собеседниками не следит
    o.profiles.review = () => {}
    const offered = o._offered.bind(o)
    o._offered = (link, message) => (PROFILE_TALK.includes(message.type) ? undefined : offered(link, message))
    await o.setName('Ольга')
    await meet(a, o)
    await until(() => a.profiles.about(o.identity).online === true)
    const old = a.profiles.about(o.identity)
    report.check('чат с ней работает, а профиль пустой: о себе ничего, аватарки нет', old.about === '' && old.avatar === null && old.state === 'online')
    report.check('на связи она видна', old.online === true)

    const ours = w.warnings.filter((text) => /профиль/.test(text))
    report.check('без предупреждений о профиле', ours.length === 0, ours.join('; '))
  } finally {
    await w.end()
  }
}
