// Самопроверка, проход 4: групповой чат. Вызывается из scripts/selftest.js; отдельно — npm run selftest -- groupchat
//
// Четыре экземпляра: Анна заводит группу, Борис, Вера и Глеб в неё вступают. Каждый знаком только с Анной:
// друг о друге участники узнают уже в группе. Правила группы, смена ключа и встречи врозь проверены в ядре
// (test/groupchat.js), здесь — то, что видит и нажимает человек.
const { sleep } = require('../test/helpers')

const PEOPLE = [
  { id: 'h1', name: 'Анна' },
  { id: 'h2', name: 'Борис' },
  { id: 'h3', name: 'Вера' },
  { id: 'h4', name: 'Глеб' }
]
const NAMES = PEOPLE.map(({ id }) => id)

module.exports = async function groupChatPass({ report, launch, create, stop, q, chatItem }) {
  const apps = {}
  const address = {}
  const open = async (id, first = false) => {
    const app = launch(id)
    const profile = first ? await create(app) : await app.ready
    address[id] = profile.address
    await app.waitFor(`!!${q('menu-button')}`, 'окно открыто')
    apps[id] = app
    return app
  }

  const GROUP = '[data-testid="chat-item"][data-group="true"]'
  // Группа в списке чатов: как названа, в каком она состоянии и что под названием
  const item = (app) =>
    app.eval(`(() => {
      const el = document.querySelector('${GROUP}')
      if (!el) return null
      return {
        title: el.dataset.title,
        state: el.dataset.state,
        preview: el.querySelector('[data-testid="chat-preview"]').textContent,
        asked: !!el.querySelector('[data-testid="chat-asked"]'),
        unread: Number(el.dataset.unread)
      }
    })()`)
  const waitItem = async (app, test, timeout = 40000) => {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = await item(app)
      if (test(last)) return last
      await sleep(150)
    }
    return last
  }
  const inState = (state) => (one) => one !== null && one.state === state
  // Лента группы: у сообщений — автор (он подписан над первым в пачке), у событий — их текст
  const feed = (app) =>
    app.eval(`[...document.querySelectorAll('[data-testid="message"], [data-testid="group-event"]')].map((el) => ({
      event: el.dataset.kind || null,
      text: el.dataset.kind ? el.textContent : (el.querySelector('[data-testid="message-text"]') || {}).textContent || '',
      sticker: el.dataset.sticker || null,
      author: el.dataset.author || null,
      label: (el.querySelector('[data-testid="message-author"]') || {}).textContent || null,
      face: !!el.querySelector('[data-testid="avatar"]'),
      mine: el.dataset.mine === 'true',
      fixed: el.dataset.fixed === 'true'
    }))`)
  const waitFeed = async (app, test, timeout = 40000) => {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      const list = await feed(app)
      if (test(list)) return list
      await sleep(150)
    }
    return null
  }
  const said = (text) => (list) => list.some((one) => one.text === text)
  const happened = (text) => (list) => list.some((one) => one.event !== null && one.text === text)
  // Строки окна «Группа»: участники или приглашённые
  const rows = (app, testId) =>
    app.eval(`[...document.querySelectorAll('[data-testid="${testId}"]')].map((el) => ({
      name: el.querySelector('[data-testid="person-name"]').textContent,
      hint: el.querySelector('[data-testid="person-hint"]').textContent,
      state: el.dataset.state
    }))`)
  const waitRows = async (app, testId, test, timeout = 40000) => {
    const started = Date.now()
    let last = []
    while (Date.now() - started < timeout) {
      last = await rows(app, testId)
      if (test(last)) return last
      await sleep(150)
    }
    return last
  }
  const brief = (list) => list.map((one) => one.name + ' (' + one.hint + ')').join('; ')
  const names = (list) => list.map((one) => one.name).join()
  const person = (id, testId) => `[data-testid="group-person"][data-address="${address[id]}"] ${testId}`
  const pick = async (app, ...ids) => {
    for (const id of ids) {
      const chat = await app.waitFor(`(document.querySelector('${chatItem(address[id])}') || { dataset: {} }).dataset.chatId`, 'чат с ' + id)
      await app.clickSel(`[data-testid="group-candidate"][data-chat-id="${chat}"]`)
    }
  }
  const closeDialog = async (app) => {
    await app.click('dialog-close')
    await app.waitFor(`!${q('dialog')}`, 'диалог закрыт')
  }
  // Согласиться на приглашение, уже открытое в окне, и дождаться входа
  const join = async (app) => {
    await waitItem(app, inState('invited'))
    await app.clickSel(GROUP)
    await app.click('group-invite-yes')
    return waitItem(app, inState('ready'))
  }

  // ---------------------------------------------------------------
  report.step('25. Новая группа: название и люди из своих чатов')
  for (const id of NAMES) await open(id, true)
  let [a, b, c, d] = NAMES.map((id) => apps[id])
  for (const { id, name } of PEOPLE) {
    await apps[id].menu('my-name-button')
    await apps[id].type('my-name-input', name)
    await apps[id].saveName()
  }
  for (const id of ['h2', 'h3', 'h4']) {
    await a.menu('new-chat-button')
    await a.type('new-chat-address', address[id])
    await a.click('new-chat-submit')
    const invite = await a.text('invite-text')
    await closeDialog(a)
    await apps[id].menu('join-button')
    await apps[id].type('join-invite', invite)
    await apps[id].click('join-submit')
    await apps[id].waitFor(`(document.querySelector('${chatItem(address.h1)}') || { dataset: {} }).dataset.state === 'ready'`, 'вход в чат', 60000)
    await apps[id].waitFor(`!${q('dialog')}`, 'диалог закрыт')
  }
  await a.waitFor(`['Борис', 'Вера', 'Глеб'].every((name) => [...document.querySelectorAll('[data-testid="chat-item"]')].some((el) => el.dataset.title === name))`, 'имена дошли', 30000)

  await a.menu('new-group-button')
  const choice = await a
    .waitFor(`(() => { const all = [...document.querySelectorAll('[data-testid="group-candidate"]')]; return all.length === 3 && all.every((el) => el.dataset.state === 'online') && all.map((el) => el.textContent) })()`, 'люди в списке')
    .catch(() => null)
  report.check('в списке — собеседники из чатов, и видно, что они на связи', choice !== null, choice === null ? '' : choice.join(' | '))
  report.check('без названия группу не создать', await a.eval(`${q('new-group-submit')}.disabled`))
  await a.type('new-group-title', 'Дача')
  await pick(a, 'h2', 'h3')
  await a.shot('6-a-new-group')
  await a.click('new-group-submit')
  await a.waitFor(`(${q('chat-title')} || {}).textContent === 'Дача'`, 'группа открылась')
  await a.waitFor(`!${q('dialog')}`, 'диалог закрыт')
  const alone = await a.text('chat-state')
  report.check('группа открылась; пока никто не вступил, в ней один человек', alone === '1 участник, шифруется', alone)
  report.check('пока в группе никого нет, звонить некому', await a.eval(`${q('call-button')}.disabled`))
  await a.send('Всем привет')
  const first = await waitFeed(a, said('Всем привет'))
  report.check('в ленте — событие «создана» и своё сообщение с одной галочкой', first !== null && happened('Вы создали группу «Дача»')(first) && first.find((one) => one.text === 'Всем привет').fixed === false, (first || []).map((one) => one.text).join(' / '))

  // ---------------------------------------------------------------
  report.step('26. Приглашение: один вступает, другая сначала отказывается')
  const asked = await waitItem(b, inState('invited'))
  report.check('у Бориса в списке приглашение', asked !== null && asked.asked && asked.title === 'Дача' && asked.preview === 'Анна зовёт вас в группу', JSON.stringify(asked))
  await b.clickSel(GROUP)
  const offer = await b.text('group-invite-title')
  report.check('окно говорит, кто и куда зовёт, а переписки ещё нет', offer === 'Анна зовёт вас в группу «Дача»' && (await feed(b)).length === 0, offer)
  report.check('писать до согласия нельзя', (await b.eval(`${q('composer-input')}.getAttribute('aria-disabled')`)) === 'true')
  await b.shot('6-b-invite')
  const joined = await join(b)
  report.check('Борис вступил', inState('ready')(joined), JSON.stringify(joined))
  const old = await waitFeed(b, said('Всем привет'))
  const hello = (old || []).find((one) => one.text === 'Всем привет') || {}
  report.check('и видит прежнее сообщение: подписано именем, рядом кружок', hello.label === 'Анна' && hello.face === true && hello.mine === false, JSON.stringify(hello))
  report.check('у Анны теперь ✓✓ и строка о новом участнике', (await waitFeed(a, (list) => happened('Вы добавили в группу: Борис')(list) && list.find((one) => one.text === 'Всем привет').fixed)) !== null)

  await waitItem(c, inState('invited'))
  await c.clickSel(GROUP)
  await c.click('group-invite-no')
  report.check('Вера отказалась: группы в её списке нет', (await waitItem(c, (one) => one === null)) === null)
  await a.click('chat-head')
  const refusal = await waitRows(a, 'group-invited', (list) => list.length === 1 && list[0].state === 'no')
  report.check('Анна видит отказ', refusal.length === 1 && refusal[0].name === 'Вера' && refusal[0].hint === 'приглашение отклонено', brief(refusal))
  await a.shot('6-a-group-info')
  await a.click('invited-again')
  report.check('позвали снова — Вера согласилась', inState('ready')(await join(c)))
  // Строка Веры появляется сразу, а имя — когда её устройство получит ключ группы и запишет его туда
  const three = await waitRows(a, 'group-person', (list) => names(list) === 'Анна,Борис,Вера')
  report.check('в группе трое, ведёт её Анна', names(three) === 'Анна,Борис,Вера' && three[0].state === 'admin', brief(three))
  await closeDialog(a)

  // ---------------------------------------------------------------
  report.step('27. Переписка: имена, стикеры, непрочитанные, название')
  await b.send('Привет от Бориса')
  const fromB = ((await waitFeed(c, said('Привет от Бориса'))) || []).find((one) => one.text === 'Привет от Бориса') || {}
  report.check('Вера с Борисом не знакома, а его сообщение видит под именем', fromB.label === 'Борис' && fromB.face === true, JSON.stringify(fromB))
  await b.send('И ещё одно')
  const pair = (await waitFeed(c, said('И ещё одно'))) || []
  const [one, two] = ['Привет от Бориса', 'И ещё одно'].map((text) => pair.find((m) => m.text === text) || {})
  report.check('в пачке имя стоит над первым сообщением, кружок — у последнего', one.label === 'Борис' && one.face === false && two.label === null && two.face === true)
  await c.click('emoji-button')
  await c.click('sticker-tab')
  await c.clickSel('[data-testid="sticker-item"][data-sticker="hello"]')
  const sticker = await waitFeed(a, (list) => list.some((m) => m.sticker !== null && m.author === 'Вера'))
  report.check('стикер Веры дошёл и подписан', sticker !== null && sticker.find((m) => m.sticker !== null).label === 'Вера')
  await a.waitFor(`document.querySelectorAll('[data-testid="message"]').length >= 4`, 'лента у Анны')
  await sleep(500)
  await a.shot('6-a-group-feed')
  await c.shot('6-c-group-feed')

  await b.clickSel(chatItem(address.h1))
  await a.send('Борис, ты тут?')
  const counted = await waitItem(b, (it) => it !== null && it.unread > 0 && /ты тут/.test(it.preview))
  report.check('у Бориса открыт другой чат: в списке счётчик и «Анна: …»', counted !== null && counted.unread >= 1 && counted.preview === 'Анна: Борис, ты тут?', JSON.stringify(counted))
  await b.clickSel(GROUP)
  report.check('открыл — прочитано', (await waitItem(b, (it) => it !== null && it.unread === 0)).unread === 0)

  // Ответ, реакции и удаление в группе
  const bubble = (text) =>
    `[...document.querySelectorAll('[data-testid="message"]')].find((m) => (m.querySelector('[data-testid="message-text"]') || {}).textContent === ${JSON.stringify(text)})`
  const look = (app, text) =>
    app.eval(`(() => {
      const el = ${bubble(text)}
      if (!el) return null
      return {
        quote: (el.querySelector('[data-testid="message-quote"]') || {}).textContent || null,
        removed: (el.querySelector('[data-testid="message-removed"]') || {}).textContent || null,
        reactions: [...el.querySelectorAll('[data-testid="reaction"]')].map((r) => r.dataset.cat + ':' + r.dataset.count + ' ' + r.title).join('; ')
      }
    })()`)
  const waitLook = async (app, text, test, timeout = 30000) => {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = await look(app, text)
      if (test(last)) return last
      await sleep(150)
    }
    return last
  }
  const menuOn = async (app, text) => {
    await app.waitFor(
      `(() => { const el = ${bubble(text)}; if (!el) return false; el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 })); return true })()`,
      'сообщение ' + text
    )
    await app.waitFor(`!!${q('message-menu')}`, 'меню сообщения')
  }
  await menuOn(c, 'Борис, ты тут?')
  await c.click('menu-reply')
  await c.send('Вера отвечает Анне')
  const quoted = await waitLook(b, 'Вера отвечает Анне', (one) => one !== null && one.quote !== null)
  const quotedA = await waitLook(a, 'Вера отвечает Анне', (one) => one !== null && one.quote !== null)
  report.check(
    'ответ в группе: в цитате имя автора, у самой Анны — «Вы»',
    quoted !== null && /^Анна/.test(quoted.quote) && /ты тут/.test(quoted.quote) && quotedA !== null && /^Вы/.test(quotedA.quote),
    (quoted && quoted.quote) + ' / ' + (quotedA && quotedA.quote)
  )
  for (const app of [b, c]) {
    await menuOn(app, 'Борис, ты тут?')
    await app.clickSel('[data-testid="menu-reaction"][data-cat="laugh"]')
  }
  const laughed = await waitLook(a, 'Борис, ты тут?', (one) => one !== null && /^laugh:2 /.test(one.reactions))
  report.check('две реакции в группе, в подсказке — кто их поставил', laughed !== null && /Борис/.test(laughed.reactions) && /Вера/.test(laughed.reactions), laughed && laughed.reactions)
  await a.shot('6-a-group-notes')
  await menuOn(a, 'Борис, ты тут?')
  await a.click('menu-remove')
  const othersLabel = await a.text('remove-others')
  await a.click('remove-others')
  const marked = await waitLook(a, 'Борис, ты тут?', (one) => one !== null && one.removed !== null)
  const goneC = await c.waitFor(`!(${bubble('Борис, ты тут?')})`, 'пропало у Веры', 30000).catch(() => false)
  const goneB = await b.waitFor(`!(${bubble('Борис, ты тут?')})`, 'пропало у Бориса', 30000).catch(() => false)
  const quoteKept = await look(c, 'Вера отвечает Анне')
  report.check(
    '«у участников»: пропало у Бориса и Веры, у Анны с пометкой, цитата в ответе Веры осталась',
    othersLabel === 'Удалить у участников' && goneB === true && goneC === true && marked !== null && marked.removed === 'Убрано у участников группы' && quoteKept !== null && /ты тут/.test(quoteKept.quote || ''),
    othersLabel + '; ' + (marked && marked.removed)
  )

  await a.click('chat-head')
  await a.click('group-rename')
  await a.type('group-rename-input', 'Дача и сад')
  await a.click('group-rename-submit')
  const renamed = await waitItem(c, (it) => it !== null && it.title === 'Дача и сад')
  report.check('новое название видят все, в ленте строка об этом', renamed !== null && renamed.title === 'Дача и сад' && (await waitFeed(c, happened('Анна меняет название группы: «Дача и сад»'))) !== null)

  // ---------------------------------------------------------------
  report.step('28. Позвать ещё одного, исключить, передать, выйти')
  await a.click('group-invite-open')
  const warning = await a.text('group-history-warning')
  report.check('до приглашения окно говорит, что новичок увидит прежнюю переписку', /прежнюю переписку/.test(warning), warning)
  const left = await a.waitFor(`(() => { const all = [...document.querySelectorAll('[data-testid="group-candidate"]')]; return all.length > 0 && all.map((el) => el.textContent) })()`, 'кого позвать')
  report.check('тех, кто уже в группе, в списке нет', left.length === 1 && /Глеб/.test(left[0]), left.join(' | '))
  await pick(a, 'h4')
  await a.shot('6-a-group-invite')
  await a.click('group-invite-submit')
  report.check('Глеб вступил и видит переписку с начала', inState('ready')(await join(d)) && (await waitFeed(d, said('Всем привет'))) !== null)

  await waitRows(a, 'group-person', (list) => list.length === 4)
  await a.clickSel(person('h2', 'button'))
  const shown = await a.eval(`${'document.querySelector(' + JSON.stringify(person('h2', '[data-testid="person-address"]')) + ')'}.textContent`)
  report.check('нажали на участника — виден его адрес', shown === address.h2)
  await a.clickSel(person('h2', '[data-testid="person-remove"]'))
  await a.shot('6-a-group-remove')
  await a.clickSel(person('h2', '[data-testid="person-confirm"]'))
  const out = await waitItem(b, inState('removed'))
  const shut = await b.eval(`({ off: ${q('composer-input')}.getAttribute('aria-disabled') === 'true', hint: ${q('composer-input')}.getAttribute('aria-placeholder'), status: ${q('chat-state')}.textContent })`)
  report.check('Бориса исключили: окно это говорит, писать нельзя, переписка осталась', inState('removed')(out) && shut.off && /исключили/.test(shut.hint) && /исключили/.test(shut.status) && said('Всем привет')(await feed(b)), JSON.stringify(shut))
  await b.shot('6-b-removed')
  await waitRows(a, 'group-person', (list) => list.length === 3)

  await a.clickSel(person('h3', 'button'))
  await a.clickSel(person('h3', '[data-testid="person-hand"]'))
  await a.clickSel(person('h3', '[data-testid="person-confirm"]'))
  const passed = await waitRows(a, 'group-person', (list) => list.some((p) => p.name === 'Вера' && p.state === 'admin'))
  report.check('группу передали: ведёт её Вера', names(passed) === 'Вера,Анна,Глеб', brief(passed))
  await a.waitFor(`!${q('group-invite-open')}`, 'управление группой у Анны пропало')
  await closeDialog(a)
  await a.send('Без Бориса')
  report.check('Вера и Глеб читают новое, Борис — нет', (await waitFeed(c, said('Без Бориса'))) !== null && (await waitFeed(d, said('Без Бориса'))) !== null && !said('Без Бориса')(await feed(b)))

  await a.click('chat-head')
  await a.click('group-leave')
  await a.click('group-leave-confirm')
  const gone = await waitItem(a, inState('left'))
  report.check('Анна вышла: прежняя переписка у неё осталась', inState('left')(gone) && said('Без Бориса')(await feed(a)), JSON.stringify(gone))
  report.check('остальные это видят', (await waitFeed(d, happened('Анна выходит из группы'))) !== null)

  // С 0.16.0 тот, кто ведёт группу, выходит и сам: окно называет, к кому группа перейдёт. Здесь только вопрос —
  // сам выход и ожидание, пока кто-нибудь появится в сети, проверены в ядре (test/groupchat.js)
  await c.clickSel(GROUP)
  await c.click('chat-head')
  await c.waitFor(`!!${q('group-leave')} && !${q('group-leave-hint')}`, 'кнопка выхода у ведущей', 10000).catch(() => false)
  const leadCanLeave = await c.eval(`!!${q('group-leave')}`)
  if (leadCanLeave) await c.click('group-leave')
  const question = leadCanLeave ? await c.text('group-leave-question') : ''
  report.check('ведущая видит кнопку выхода, и окно называет, кому перейдёт группа: Глебу, он в сети', leadCanLeave && /Вести её дальше будет Глеб/.test(question), question)
  await closeDialog(c)

  // ---------------------------------------------------------------
  report.step('29. После перезапуска и в теме «Буся»')
  await stop(d)
  d = await open('h4')
  const again = await waitItem(d, inState('ready'))
  await d.clickSel(GROUP)
  const kept = await waitFeed(d, said('Без Бориса'))
  report.check('группа на месте, с именами и событиями', again !== null && again.title === 'Дача и сад' && kept !== null && happened('Анна исключает из группы: Борис')(kept), kept === null ? '' : kept.filter((m) => m.event).map((m) => m.text).join(' / '))
  await c.send('Нас двое')
  const two2 = (await waitFeed(d, said('Нас двое'))) || []
  report.check('и работает дальше', (two2.find((m) => m.text === 'Нас двое') || {}).author === 'Вера')
  await d.chooseTheme('busya')
  await d.closeMenu()
  await d.shot('6-d-group-busya')
  for (const app of [a, b, c, d]) await stop(app)
}

module.exports.NAMES = NAMES
