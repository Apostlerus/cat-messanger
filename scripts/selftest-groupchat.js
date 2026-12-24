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
// Сколько помощник ждёт ведущего группы: секунды вместо 30 дней
const LEAD_MS = 9000

module.exports = async function groupChatPass({ report, launch, create, stop, q, chatItem }) {
  const apps = {}
  const address = {}
  const open = async (id, first = false, extra = []) => {
    const app = launch(id, extra)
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
  await c.clickSel('[data-testid="panel-section"][data-section="stickers"]')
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
    othersLabel === 'Удалить у участниковУ вас останется с пометкой' && goneB === true && goneC === true && marked !== null && marked.removed === 'Убрано у участников группы' && quoteKept !== null && /ты тут/.test(quoteKept.quote || ''),
    othersLabel + '; ' + (marked && marked.removed)
  )

  await a.click('chat-head')
  await a.click('group-rename')
  await a.type('group-rename-input', 'Дача и сад')
  await a.click('group-rename-submit')
  const renamed = await waitItem(c, (it) => it !== null && it.title === 'Дача и сад')
  report.check('новое название видят все, в ленте строка об этом', renamed !== null && renamed.title === 'Дача и сад' && (await waitFeed(c, happened('Анна меняет название группы: «Дача и сад»'))) !== null)

  // ---------------------------------------------------------------
  report.step('27а. Вкладки «Все», «Личные», «Группы» и меню чата по правой кнопке')
  {
    // Что видно в списке чатов: какая вкладка открыта, числа у вкладок и чаты сверху вниз
    const list = (app) =>
      app.eval(`(() => {
        const tabs = ${q('chat-tabs')}
        return {
          tab: tabs ? tabs.dataset.tab : null,
          counts: Object.fromEntries([...document.querySelectorAll('[data-testid="chat-tab"]')].map((el) => [el.dataset.tab, Number(el.dataset.count)])),
          rows: [...document.querySelectorAll('[data-testid="chat-item"]')].map((el) => ({
            group: el.dataset.group === 'true',
            peer: el.dataset.peer || null,
            pinned: el.dataset.pinned === 'true',
            mark: !!el.querySelector('[data-testid="chat-pinned"]'),
            unread: Number(el.dataset.unread)
          })),
          empty: (${q('chat-tab-empty')} || {}).textContent || null
        }
      })()`)
    const waitList = async (app, test, timeout = 30000) => {
      const started = Date.now()
      let last = null
      while (Date.now() - started < timeout) {
        last = await list(app)
        if (test(last)) return last
        await sleep(150)
      }
      return last
    }
    const tab = (app, id) => app.clickSel(`[data-testid="chat-tab"][data-tab="${id}"]`)
    const menuAt = async (app, selector) => {
      await app.waitFor(
        `(() => { const el = document.querySelector('${selector}'); if (!el) return false; el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 })); return true })()`,
        'чат для меню'
      )
      await app.waitFor(`!!${q('chat-menu')}`, 'меню чата')
      return app.eval(`[...${q('chat-menu')}.querySelectorAll('button[data-testid^="chat-menu-"]')].map((el) => el.dataset.testid + (el.disabled ? '-' : ''))`)
    }
    const toAnna = chatItem(address.h1)

    const first = await list(b)
    report.check(
      'над списком вкладки «Все», «Личные», «Группы»; сначала открыта «Все» с обоими чатами',
      first.tab === 'all' && Object.keys(first.counts).join() === 'all,personal,groups' && first.rows.length === 2,
      JSON.stringify(first)
    )
    await tab(b, 'groups')
    const groups = await waitList(b, (l) => l.tab === 'groups')
    await tab(b, 'personal')
    const personal = await waitList(b, (l) => l.tab === 'personal')
    report.check(
      '«Группы» — только группа, «Личные» — только чат с Анной',
      groups.rows.length === 1 && groups.rows[0].group && personal.rows.length === 1 && personal.rows[0].peer === address.h1,
      JSON.stringify([groups.rows, personal.rows])
    )
    report.check('выбранная вкладка запоминается', (await b.eval(`localStorage.getItem('kot.chats.tab')`)) === 'personal')

    // Борис на «Личных» читает Анну, а в группе пишут: число у «Групп» и «Всех»
    await b.clickSel(toAnna)
    await a.send('Для вкладок')
    const counted = await waitList(b, (l) => l.counts.groups === 1)
    report.check(
      'в группе новое — у «Групп» и «Всех» число чатов с непрочитанным, у «Личных» нет',
      counted.counts.groups === 1 && counted.counts.all === 1 && counted.counts.personal === 0,
      JSON.stringify(counted.counts)
    )
    await b.type('chat-search', 'а')
    const searching = await waitList(b, (l) => l.tab === null)
    report.check('пока ищут, вкладок нет: поиск идёт по всем чатам', searching.tab === null && searching.rows.some((r) => r.group), JSON.stringify(searching))
    await b.click('chat-search-clear')
    await tab(b, 'all')
    await waitList(b, (l) => l.tab === 'all')
    await b.shot('6-b-chat-tabs')

    // Меню чата: у группы звонок только голосом, есть «Выйти»; у чата на двоих — и видео
    const groupMenu = await menuAt(b, GROUP)
    await b.shot('6-b-chat-menu')
    report.check(
      'меню группы: позвонить, сведения, закрепить, уведомления, во вкладку, прочитано, выйти; видео нет',
      groupMenu.join() === 'chat-menu-call,chat-menu-info,chat-menu-pin,chat-menu-notify,chat-menu-tabs,chat-menu-read,chat-menu-leave',
      groupMenu.join()
    )
    await b.click('chat-menu-read')
    const read = await waitList(b, (l) => l.counts.groups === 0)
    report.check('«Отметить прочитанным» — счётчик пропал, а открыт по-прежнему чат с Анной', read.counts.groups === 0 && read.rows.find((r) => r.group).unread === 0 && !(await b.has('chat-menu')))
    const annaMenu = await menuAt(b, toAnna)
    report.check('меню чата на двоих: позвонить, видеозвонок, сведения, закрепить, уведомления, во вкладку', annaMenu.join() === 'chat-menu-call,chat-menu-video,chat-menu-info,chat-menu-pin,chat-menu-notify,chat-menu-tabs', annaMenu.join())
    await b.click('chat-menu-pin')
    const pinned = await waitList(b, (l) => l.rows.length > 0 && l.rows[0].pinned)
    report.check('«Закрепить вверху»: чат с Анной встал первым, у него булавка', pinned.rows[0].peer === address.h1 && pinned.rows[0].mark, JSON.stringify(pinned.rows))
    await a.send('Группа не обгоняет закреплённый')
    const below = await waitList(b, (l) => l.rows.some((r) => r.group && r.unread > 0))
    report.check('свежее сообщение в группе не поднимает её над закреплённым', below.rows[0].peer === address.h1 && below.rows[1].group, JSON.stringify(below.rows))
    const pinMenu = await menuAt(b, toAnna)
    const unpinLabel = await b.text('chat-menu-pin')
    await b.click('chat-menu-pin')
    const unpinned = await waitList(b, (l) => l.rows.every((r) => !r.pinned))
    report.check('пункт теперь «Открепить»; открепили — булавки нет, первой снова группа', pinMenu.includes('chat-menu-pin') && /Открепить/.test(unpinLabel) && unpinned.rows[0].group, unpinLabel)

    // Сведения и выход из меню: открывается чат, а в нём окно группы, для выхода — сразу с вопросом
    await menuAt(b, GROUP)
    await b.click('chat-menu-info')
    const info = await b.waitFor(`!!${q('group-title')} && ${q('group-title')}.textContent`, 'окно группы', 10000).catch(() => '')
    const opened = await b.eval(`(${q('chat-title')} || {}).textContent || ''`)
    report.check('«Сведения о группе» открывают группу и её окно', info === 'Дача и сад' && opened === 'Дача и сад', info + ' / ' + opened)
    await closeDialog(b)
    await b.clickSel(toAnna)
    await menuAt(b, GROUP)
    await b.click('chat-menu-leave')
    const asked = await b.waitFor(`!!${q('group-leave-question')} && ${q('group-leave-question')}.textContent`, 'вопрос о выходе', 10000).catch(() => '')
    report.check('«Выйти из группы…» сразу спрашивает, выйти ли; сам выход — только по кнопке в вопросе', /Выйти/.test(asked) && !!(await b.has('group-leave-confirm')), asked)
    await closeDialog(b)
    report.check('отказались — Борис в группе', inState('ready')(await item(b)))
    await menuAt(b, GROUP)
    await b.click('chat-menu-call')
    const room = await b.waitFor(`!!${q('room-submit')}`, 'выбор, кому звонить', 10000).catch(() => false)
    report.check('«Позвонить» у группы открывает выбор, кому звонить, как кнопка в шапке', room === true)
    await closeDialog(b)
  }

  // ---------------------------------------------------------------
  report.step('27б. Свои вкладки: новая, правка, вкладки чата, «только непрочитанные», спрятать, переставить, удалить')
  {
    // Вкладки в ряду по порядку и чаты в списке: группа или Анна
    const row = (app) =>
      app.eval(`[...document.querySelectorAll('[data-testid="chat-tab"]')].map((el) => ({
        id: el.dataset.tab,
        label: el.querySelector('span').textContent,
        custom: el.dataset.custom === 'true',
        count: Number(el.dataset.count),
        on: el.getAttribute('aria-selected') === 'true'
      }))`)
    const rows = (app) => app.eval(`[...document.querySelectorAll('[data-testid="chat-item"]')].map((el) => (el.dataset.group === 'true' ? 'group' : 'anna'))`)
    const until = async (read, test, timeout = 15000) => {
      const started = Date.now()
      let last = null
      while (Date.now() - started < timeout) {
        last = await read()
        if (test(last)) return last
        await sleep(150)
      }
      return last
    }
    const ids = (tabs) => tabs.map((t) => (t.custom ? t.label : t.id)).join()
    const tabEl = (id) => `document.querySelector('[data-testid="chat-tab"][data-tab="${id}"]')`
    const rightClick = async (app, selector, menu) => {
      await app.eval(`${selector}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 140, clientY: 140 }))`)
      await app.waitFor(`!!${q(menu)}`, menu)
      return app.eval(`[...${q(menu)}.querySelectorAll('button[data-testid^="${menu}-"]')].map((el) => el.dataset.testid)`)
    }
    const save = async (app) => {
      await app.click('tab-save')
      await app.waitFor(`!${q('dialog')}`, 'окно вкладки закрыто')
    }
    const toAnna = chatItem(address.h1)
    const groupId = await b.eval(`document.querySelector('${GROUP}').dataset.chatId`)
    await b.clickSel('[data-testid="chat-tab"][data-tab="all"]')

    // «+»: новая вкладка «Дача», в ней группа, отмеченная вручную
    await b.click('tab-new')
    await b.waitFor(`!!${q('tab-editor')}`, 'правка вкладки')
    const nothing = await b.has('tab-nothing')
    await b.type('tab-name', 'Дача')
    await b.clickSel(`[data-testid="tab-chat"][data-chat-id="${groupId}"]`)
    const hint = await b.has('tab-nothing')
    await b.shot('6-b-tab-new')
    await save(b)
    let tabs = await until(() => row(b), (t) => t.some((x) => x.custom))
    const dacha = tabs.find((x) => x.custom) || {}
    report.check(
      '«+» — новая вкладка «Дача»: встала в конец ряда и сразу открыта, в ней только группа',
      nothing && !hint && ids(tabs) === 'all,personal,groups,Дача' && dacha.on && (await until(() => rows(b), (r) => r.join() === 'group')).join() === 'group',
      ids(tabs) + ' / ' + (await rows(b)).join()
    )

    // Убрать группу из вкладки прямо из её меню. Вкладка у группы последняя: сначала окно, и «Отмена» ничего не меняет
    const groupEl = `document.querySelector('${GROUP}')`
    const pickIn = (id) => `[data-testid="chat-tab-pick"][data-tab="${id}"]`
    const openTab = (id) => b.clickSel(`[data-testid="chat-tab"][data-tab="${id}"]`)
    const untabMenu = await rightClick(b, groupEl, 'chat-menu')
    await b.click('chat-menu-untab')
    const warned = await b.waitFor(`(${q('tab-part-question')} || {}).textContent`, 'вопрос о последней вкладке').catch(() => '')
    await b.shot('6-b-untab')
    await b.click('tab-part-cancel')
    const stayed = await rows(b)
    await rightClick(b, groupEl, 'chat-menu')
    await b.click('chat-menu-untab')
    await b.click('tab-part-confirm')
    const emptied = await until(() => rows(b), (r) => r.length === 0)
    report.check(
      '«Убрать из вкладки…»: окно говорит, что вкладка у чата последняя; «Отмена» — группа на месте, «Убрать» — вкладка пустая',
      untabMenu.includes('chat-menu-untab') && /последняя из ваших вкладок/.test(warned) && stayed.join() === 'group' && emptied.length === 0 && !(await b.has('dialog')),
      warned + ' / ' + stayed.join() + ' / ' + emptied.join()
    )
    await openTab('all')
    const outside = await rightClick(b, groupEl, 'chat-menu')
    await b.click('chat-menu-tabs')
    await b.waitFor(`!!${q('chat-tabs')}`, 'вкладки чата')
    const nowhere = await b.has('chat-tabs-nowhere')
    await b.clickSel(pickIn(dacha.id))
    await b.waitFor(`document.querySelector('${pickIn(dacha.id)}').getAttribute('aria-checked') === 'true'`, 'группа снова во вкладке')
    const somewhere = await b.has('chat-tabs-nowhere')
    await b.click('chat-tabs-done')
    await openTab(dacha.id)
    const again = await until(() => rows(b), (r) => r.join() === 'group')
    report.check(
      'в «Все» убирать не из чего; «Во вкладку…» говорит, что чата нет ни в одной своей вкладке; отметили — он снова там',
      !outside.includes('chat-menu-untab') && nowhere && !somewhere && again.join() === 'group',
      outside.join() + ' / ' + nowhere + ' / ' + somewhere + ' / ' + again.join()
    )

    // Правка из меню вкладки: имя и галочка «все чаты на двоих»
    const ownMenu = await rightClick(b, tabEl(dacha.id), 'tab-menu')
    report.check('меню своей вкладки: изменить, удалить, новая, настроить', ownMenu.join() === 'tab-menu-edit,tab-menu-remove,tab-menu-new,tab-menu-list', ownMenu.join())
    await b.click('tab-menu-edit')
    await b.waitFor(`${q('tab-editor')} && ${q('tab-editor')}.dataset.tabId === '${dacha.id}'`, 'правка «Дачи»')
    await b.type('tab-name', 'Дача и Анна')
    await b.click('tab-personal')
    await save(b)
    tabs = await until(() => row(b), (t) => t.some((x) => x.label === 'Дача и Анна'))
    const both = await until(() => rows(b), (r) => r.length === 2)
    report.check('переименовали и добавили «все чаты на двоих»: во вкладке и группа, и Анна', ids(tabs) === 'all,personal,groups,Дача и Анна' && both.length === 2, ids(tabs) + ' / ' + both.join())

    // Анна во вкладке галочкой: по одной её не убрать, и пункт говорит почему
    await rightClick(b, `document.querySelector('${toAnna}')`, 'chat-menu')
    const locked = await b.eval(`({ off: ${q('chat-menu-untab')}.disabled, why: ${q('chat-menu-untab')}.title })`)
    await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await b.waitFor(`!${q('chat-menu')}`, 'меню закрыто')
    report.check('чат, который во вкладке галочкой, по одному не убрать, и сказано почему', locked.off === true && /все чаты на двоих/.test(locked.why), JSON.stringify(locked))

    // Ничего не выбрали — вкладка пустая. Группу кладём в неё и убираем: у группы есть и другая вкладка, вопроса нет
    await b.click('tab-new')
    await b.waitFor(`!!${q('tab-editor')}`, 'правка вкладки')
    const said = await b.text('tab-nothing')
    await b.type('tab-name', 'Пустая')
    await save(b)
    tabs = await until(() => row(b), (t) => t.some((x) => x.label === 'Пустая' && x.on))
    const blank = (tabs.find((x) => x.label === 'Пустая') || {}).id
    const blankText = await b.waitFor(`(${q('chat-tab-empty')} || {}).textContent`, 'пустая вкладка').catch(() => '')
    report.check('ничего не выбрали — вкладка создаётся пустой', /будет пустой/.test(said) && (await rows(b)).length === 0 && /пока нет чатов/.test(blankText), said + ' / ' + blankText)
    await openTab('all')
    await rightClick(b, groupEl, 'chat-menu')
    await b.click('chat-menu-tabs')
    await b.clickSel(pickIn(blank))
    await b.waitFor(`document.querySelector('${pickIn(blank)}').getAttribute('aria-checked') === 'true'`, 'группа в «Пустой»')
    await b.click('chat-tabs-done')
    await openTab(blank)
    const put = await until(() => rows(b), (r) => r.join() === 'group')
    await rightClick(b, groupEl, 'chat-menu')
    const plain = await b.text('chat-menu-untab')
    await b.click('chat-menu-untab')
    const took = await until(() => rows(b), (r) => r.length === 0)
    report.check('чат есть и в другой своей вкладке — убирается сразу, без вопроса', put.join() === 'group' && !plain.includes('…') && took.length === 0 && !(await b.has('dialog')), plain + ' / ' + put.join() + ' / ' + took.join())
    await rightClick(b, tabEl(blank), 'tab-menu')
    await b.click('tab-menu-edit')
    await b.click('tab-remove')
    const sureText = await b.waitFor(`(${q('tab-remove-question')} || {}).textContent`, 'вопрос об удалении').catch(() => '')
    await b.shot('6-b-tab-remove')
    await b.click('tab-remove-confirm')
    await b.waitFor(`!${q('dialog')}`, 'окна закрыты')
    tabs = await until(() => row(b), (t) => !t.some((x) => x.label === 'Пустая'))
    report.check('«Удалить вкладку…» в правке спрашивает отдельным окном; удалили — открыта «Все»', /никуда не денутся/.test(sureText) && !tabs.some((x) => x.label === 'Пустая') && tabs[0].on, sureText + ' / ' + ids(tabs))
    await openTab(dacha.id)
    await until(() => rows(b), (r) => r.length === 2)

    // «Во вкладку…» из меню группы: снять группу с вкладки
    await rightClick(b, `document.querySelector('${GROUP}')`, 'chat-menu')
    await b.click('chat-menu-tabs')
    await b.waitFor(`!!${q('chat-tabs')}`, 'вкладки чата')
    const pick = pickIn(dacha.id)
    const before = await b.eval(`document.querySelector('${pick}').getAttribute('aria-checked')`)
    await b.shot('6-b-chat-in-tabs')
    await b.clickSel(pick)
    await b.waitFor(`document.querySelector('${pick}').getAttribute('aria-checked') === 'false'`, 'группа снята с вкладки')
    await b.click('chat-tabs-done')
    const anna = await until(() => rows(b), (r) => r.join() === 'anna')
    report.check('«Во вкладку…»: группа была отмечена, сняли — во вкладке осталась только Анна (галочкой)', before === 'true' && anna.join() === 'anna', before + ' / ' + anna.join())

    // «Только непрочитанные»: Борис читает Анну, новое в группе появляется во вкладке
    await b.clickSel('[data-testid="chat-tab"][data-tab="all"]')
    await b.clickSel(toAnna)
    if (await b.eval(`Number(document.querySelector('${GROUP}').dataset.unread) > 0`)) {
      await rightClick(b, `document.querySelector('${GROUP}')`, 'chat-menu')
      await b.click('chat-menu-read')
      await b.waitFor(`Number(document.querySelector('${GROUP}').dataset.unread) === 0`, 'группа прочитана')
    }
    const allMenu = await rightClick(b, tabEl('all'), 'tab-menu')
    report.check('у «Все» в меню нет «изменить», «спрятать», «удалить»', allMenu.join() === 'tab-menu-new,tab-menu-list', allMenu.join())
    await b.click('tab-menu-new')
    await b.waitFor(`!!${q('tab-editor')}`, 'новая вкладка')
    await b.type('tab-name', 'Новое')
    await b.click('tab-unread')
    await save(b)
    tabs = await until(() => row(b), (t) => t.some((x) => x.label === 'Новое' && x.on))
    // Вкладок уже больше, чем помещается в ряд: открытую ряд прокручивает так, чтобы её было видно целиком
    const visible = await b.eval(`(() => {
      const box = ${q('chat-tabs')}.getBoundingClientRect()
      const tab = document.querySelector('[data-testid="chat-tab"][aria-selected="true"]').getBoundingClientRect()
      return { fits: tab.left >= box.left - 1 && tab.right <= box.right + 1, wide: ${q('chat-tabs')}.scrollWidth > ${q('chat-tabs')}.clientWidth }
    })()`)
    report.check('вкладки не помещаются в ряд, но открытую «Новое» видно целиком', visible.wide && visible.fits, JSON.stringify(visible))
    const quietText = await b.waitFor(`(${q('chat-tab-empty')} || {}).textContent`, 'пустая вкладка').catch(() => '')
    await a.send('Для вкладки «Новое»')
    const fresh = await until(() => rows(b), (r) => r.join() === 'group')
    tabs = await until(() => row(b), (t) => (t.find((x) => x.label === 'Новое') || {}).count === 1)
    report.check(
      '«Только непрочитанные»: пока всё прочитано — пусто; пришло в группе — группа во вкладке, у вкладки 1',
      /всё прочитано/.test(quietText) && fresh.join() === 'group' && (tabs.find((x) => x.label === 'Новое') || {}).count === 1,
      quietText + ' / ' + fresh.join() + ' / ' + JSON.stringify(tabs)
    )
    const novoe = tabs.find((x) => x.label === 'Новое').id
    // Открыли группу из этой вкладки и прочитали — она остаётся, пока открыта
    await b.clickSel(GROUP)
    if (await b.eval(`Number(document.querySelector('${GROUP}').dataset.unread) > 0`)) {
      await rightClick(b, `document.querySelector('${GROUP}')`, 'chat-menu')
      await b.click('chat-menu-read')
    }
    await b.waitFor(`Number(document.querySelector('${GROUP}').dataset.unread) === 0`, 'группа прочитана')
    const stays = await rows(b)
    await b.clickSel('[data-testid="chat-tab"][data-tab="all"]')
    await b.clickSel(toAnna)
    await b.clickSel(`[data-testid="chat-tab"][data-tab="${novoe}"]`)
    const gone = await until(() => rows(b), (r) => r.length === 0)
    report.check(
      'прочитанная группа остаётся во вкладке, пока открыта; открыли другой чат — её там нет, а Анна, открытая во «Все», туда не попала',
      stays.join() === 'group' && gone.length === 0,
      stays.join() + ' / ' + gone.join()
    )
    await b.shot('6-b-tabs-row')

    // Спрятать «Личные» и вернуть в «Настроить вкладки»
    const builtMenu = await rightClick(b, tabEl('personal'), 'tab-menu')
    await b.click('tab-menu-hide')
    tabs = await until(() => row(b), (t) => !t.some((x) => x.id === 'personal'))
    report.check('у готовой вкладки в меню «Спрятать»; спрятали — «Личных» в ряду нет', builtMenu.join() === 'tab-menu-hide,tab-menu-new,tab-menu-list' && ids(tabs) === 'all,groups,Дача и Анна,Новое', builtMenu.join() + ' / ' + ids(tabs))
    await rightClick(b, tabEl('all'), 'tab-menu')
    await b.click('tab-menu-list')
    await b.waitFor(`!!${q('tab-list-view')}`, 'все вкладки')
    const hiddenShown = await b.eval(`document.querySelector('[data-testid="tab-list-item"][data-tab="personal"]').dataset.shown`)
    await b.clickSel('[data-testid="tab-list-item"][data-tab="personal"] [data-testid="tab-list-show"]')
    await b.waitFor(`document.querySelector('[data-testid="tab-list-item"][data-tab="personal"]').dataset.shown === 'true'`, '«Личные» снова показаны')
    // Стрелкой «выше»: «Новое» перед «Дачей и Анной»
    await b.clickSel(`[data-testid="tab-list-item"][data-tab="${novoe}"] [data-testid="tab-list-up"]`)
    await b.shot('6-b-tab-list')
    await closeDialog(b)
    tabs = await until(() => row(b), (t) => ids(t) === 'all,personal,groups,Новое,Дача и Анна')
    report.check('в «Настроить вкладки» «Личные» спрятаны; вернули — снова в ряду; стрелкой «Новое» поднялось выше', hiddenShown === 'false' && ids(tabs) === 'all,personal,groups,Новое,Дача и Анна', ids(tabs))

    // Перетащить мышью: «Дачу и Анну» — перед «Личными»
    await b.eval(`(() => {
      const from = ${tabEl(dacha.id)}
      const to = ${tabEl('personal')}
      const box = to.getBoundingClientRect()
      const transfer = new DataTransfer()
      const at = { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: box.left + 3, clientY: box.top + box.height / 2 }
      from.dispatchEvent(new DragEvent('dragstart', at))
      return new Promise((done) => setTimeout(() => {
        to.dispatchEvent(new DragEvent('dragover', at))
        setTimeout(() => {
          to.dispatchEvent(new DragEvent('drop', at))
          from.dispatchEvent(new DragEvent('dragend', at))
          done(true)
        }, 50)
      }, 50))
    })()`)
    tabs = await until(() => row(b), (t) => ids(t) === 'all,Дача и Анна,personal,groups,Новое')
    report.check('вкладку перетащили мышью перед «Личными»; «Все» осталась первой', ids(tabs) === 'all,Дача и Анна,personal,groups,Новое', ids(tabs))

    // Удалить открытую вкладку: список возвращается на «Все», чаты на месте
    await b.clickSel(`[data-testid="chat-tab"][data-tab="${novoe}"]`)
    await rightClick(b, tabEl(novoe), 'tab-menu')
    await b.click('tab-menu-remove')
    const asked = await b.waitFor(`(${q('tab-remove-question')} || {}).textContent`, 'вопрос об удалении').catch(() => '')
    await b.click('tab-remove-cancel')
    const kept = (await row(b)).some((x) => x.label === 'Новое')
    await rightClick(b, tabEl(novoe), 'tab-menu')
    await b.click('tab-menu-remove')
    await b.click('tab-remove-confirm')
    tabs = await until(() => row(b), (t) => !t.some((x) => x.label === 'Новое'))
    const back = await until(() => rows(b), (r) => r.length === 2)
    report.check(
      '«Удалить вкладку…» спрашивает отдельным окном, «Отмена» оставляет вкладку; удалили открытую — открыта «Все», оба чата на месте',
      /никуда не денутся/.test(asked) && kept && ids(tabs) === 'all,Дача и Анна,personal,groups' && tabs[0].on && back.length === 2,
      asked + ' / ' + ids(tabs) + ' / ' + back.join()
    )
    // Дальше проверки ждут открытой группу
    await b.clickSel(GROUP)
  }

  // ---------------------------------------------------------------
  report.step('27в. Упоминания и выбор, о чём уведомлять')
  {
    const options = (app) => app.eval(`[...document.querySelectorAll('[data-testid="mention-option"]')].map((el) => el.dataset.tag + (el.getAttribute('aria-selected') === 'true' ? '*' : ''))`)
    const waitOptions = async (app, test) => {
      const started = Date.now()
      let last = []
      while (Date.now() - started < 10000) {
        last = await options(app)
        if (test(last)) return last
        await sleep(100)
      }
      return last
    }
    const field = (app) => app.eval(`${q('composer-input')}.textContent`)
    const press = (app, key) => app.eval(`${q('composer-input')}.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true }))`)
    const marks = (app, text) => app.eval(`(() => { const el = ${bubble(text)}; return el ? [...el.querySelectorAll('[data-testid="message-mention"]')].map((m) => m.textContent + (m.dataset.strong === 'true' ? '!' : '')).join() : null })()`)
    const seen = async (app, text) => ((await app.waitFor(`!!(${bubble(text)})`, 'сообщение «' + text + '»', 40000).catch(() => false)) ? marks(app, text) : null)
    // Строка группы в списке и показанные уведомления системы
    const state = (app) =>
      app.eval(`(() => {
        const el = document.querySelector('${GROUP}')
        return { notify: el.dataset.notify, called: Number(el.dataset.called), unread: Number(el.dataset.unread), at: !!el.querySelector('[data-testid="chat-called"]'), bell: !!el.querySelector('[data-testid="chat-quiet"]'), all: Number((document.querySelector('[data-testid="chat-tab"][data-tab="all"]') || { dataset: {} }).dataset.count) }
      })()`)
    const waitState = async (app, test) => {
      const started = Date.now()
      let last = null
      while (Date.now() - started < 30000) {
        last = await state(app)
        if (test(last)) return last
        await sleep(150)
      }
      return last
    }
    const banners = async (app, more = {}) => (await app.command({ cmd: 'banners', ...more })).filter((one) => /^Дача и сад/.test(one.title))
    const waitBanner = async (app, test) => {
      const started = Date.now()
      let last = []
      while (Date.now() - started < 15000) {
        last = await banners(app)
        if (test(last)) return last
        await sleep(150)
      }
      return last
    }
    const choose = async (app, level) => {
      await app.eval(`document.querySelector('${GROUP}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 }))`)
      await app.click('chat-menu-notify')
      const levels = await app.waitFor(`(() => { const all = [...document.querySelectorAll('[data-testid="notify-option"]')]; return all.length > 0 && all.map((el) => el.dataset.level + (el.getAttribute('aria-checked') === 'true' ? '*' : '')).join() })()`, 'выбор уведомлений')
      await app.clickSel(`[data-testid="notify-option"][data-level="${level}"]`)
      await app.waitFor(`!${q('dialog')}`, 'выбор сделан')
      return levels
    }

    if (await a.has('dialog')) await closeDialog(a)
    await a.clickSel(GROUP)
    await c.clickSel(GROUP)
    await b.clickSel(chatItem(address.h1))
    await a.type('composer-input', 'Смотри, @')
    const everyone = await waitOptions(a, (list) => list.length === 4)
    report.check('набрали «@» — подсказка: участники без самой Анны, затем @all и @here', everyone.join() === '@Борис*,@Вера,@all,@here', everyone.join())
    await a.shot('6-a-mention-list')
    await press(a, 'ArrowDown')
    const second = await options(a)
    await press(a, 'Escape')
    const refused = await waitOptions(a, (list) => list.length === 0)
    report.check('стрелка выбирает следующего, Esc убирает подсказку, набранное на месте', second.join() === '@Борис,@Вера*,@all,@here' && refused.length === 0 && (await field(a)) === 'Смотри, @', second.join())
    await a.type('composer-input', '@бо')
    const byName = await waitOptions(a, (list) => list.length === 1)
    await press(a, 'Enter')
    const picked = await a.waitFor(`${q('composer-input')}.textContent.startsWith('@Борис') && ${q('composer-input')}.textContent`, 'имя в поле', 5000).catch(() => '')
    report.check('набрали «@бо» — остался Борис; Enter ставит имя, а не отправляет', byName.join() === '@Борис*' && picked.trim() === '@Борис', byName.join() + ' / ' + picked)
    await a.send('@Борис, где ключи от дачи?')
    const calledB = await waitState(b, (one) => one.called === 1)
    report.check('у Бориса в списке чатов рядом с числом «@»', calledB.at && calledB.called === 1 && calledB.unread >= 1, JSON.stringify(calledB))
    const told = await waitBanner(b, (list) => list.length === 1 && /ключи/.test(list[0].body))
    report.check('и уведомление Windows: чья группа, кто и что написал, без звука системы', told.length === 1 && told[0].body === 'Анна: @Борис, где ключи от дачи?' && told[0].silent === true, JSON.stringify(told))
    report.check('у Веры имя Бориса выделено, но её не зовут', (await seen(c, '@Борис, где ключи от дачи?')) === '@Борис')
    await b.command({ cmd: 'banners', action: 'click', index: (await b.command({ cmd: 'banners' })).findIndex((one) => /ключи/.test(one.body)) })
    const opened = await b.waitFor(`(${q('chat-title')} || {}).textContent === 'Дача и сад'`, 'группа открылась', 10000).catch(() => false)
    report.check('нажал на уведомление — открылась группа, имя Бориса выделено заливкой', opened === true && (await seen(b, '@Борис, где ключи от дачи?')) === '@Борис!')
    await b.shot('6-b-mention')
    const readB = await waitState(b, (one) => one.unread === 0)
    report.check('прочитал — ни «@», ни уведомления', readB.called === 0 && !readB.at && (await waitBanner(b, (list) => list.length === 0)).length === 0, JSON.stringify(readB))

    // «Только когда зовут»
    await b.clickSel(chatItem(address.h1))
    const levels = await choose(b, 'mentions')
    const chosen = await waitState(b, (one) => one.notify === 'mentions')
    report.check('у группы можно выбрать: обо всём, когда зовут, ни о чём; у выбранной — перечёркнутый колокольчик', levels === 'all*,mentions,none' && chosen.notify === 'mentions' && chosen.bell, levels + ' ' + JSON.stringify(chosen))
    await a.send('Просто так')
    const plain = await waitState(b, (one) => one.unread === 1)
    report.check('никого не зовут — уведомления нет, и на вкладке числа нет', plain.unread === 1 && plain.all === 0 && (await banners(b)).length === 0, JSON.stringify(plain))
    await a.send('@all выезжаем в девять')
    const all = await waitBanner(b, (list) => list.length === 1)
    const allState = await waitState(b, (one) => one.called === 1)
    report.check('@all зовёт и его: уведомление, «@» и число на вкладке', all.length === 1 && all[0].body === 'Анна: @all выезжаем в девять' && allState.at && allState.all === 1, JSON.stringify([all, allState]))
    report.check('@all выделено заливкой и у Веры', (await seen(c, '@all выезжаем в девять')) === '@all!')
    await b.shot('6-b-notify-mentions')
    await b.clickSel(GROUP)
    await waitState(b, (one) => one.unread === 0)
    await b.clickSel(chatItem(address.h1))
    await choose(b, 'none')
    await a.send('@here кто дома?')
    const none = await waitState(b, (one) => one.called === 1)
    report.check('«Ни о чём» — «@» в списке есть, уведомления нет', none.at && none.notify === 'none' && none.all === 0 && (await banners(b)).length === 0, JSON.stringify(none))
    await choose(b, 'all')
    const back = await waitState(b, (one) => one.notify === 'all')
    report.check('вернули «Обо всех» — о прежнем непрочитанном не уведомляет', back.notify === 'all' && (await banners(b)).length === 0, JSON.stringify(back))

    // Звали выше видимого: полоса ведёт к сообщению
    for (let i = 1; i <= 24; i++) await a.send('Строка ' + i)
    await waitState(b, (one) => one.unread >= 25)
    await b.clickSel(GROUP)
    const missed = await b.waitFor(`!!${q('missed-calls')} && ${q('missed-calls')}.textContent`, 'полоса «Вас здесь звали»', 10000).catch(() => '')
    await b.shot('6-b-missed-calls')
    await b.click('missed-calls-show')
    const shown = await b
      .waitFor(`(() => { const el = ${bubble('@here кто дома?')}; const feed = ${q('feed')}.getBoundingClientRect(); if (!el) return false; const box = el.getBoundingClientRect(); return box.top >= feed.top && box.bottom <= feed.bottom && !${q('missed-calls')} })()`, 'сообщение на экране', 10000)
      .catch(() => false)
    report.check('звали выше видимого — полоса говорит об этом и показывает сообщение', /^Вас здесь звали/.test(missed) && shown === true, missed)

    // Выключатель в настройках
    await b.clickSel(chatItem(address.h1))
    await b.menu('settings-button')
    await b.clickSel('[data-testid="settings-tab"][data-section="sounds"]')
    await b.click('banners-switch')
    await b.waitFor(`${q('banners-switch')}.getAttribute('aria-checked') === 'false'`, 'уведомления выключены')
    await a.send('@Борис, это молча')
    await waitState(b, (one) => one.called === 1)
    await sleep(500)
    const off = await banners(b)
    await b.click('banners-switch')
    const on = await b.waitFor(`${q('banners-switch')}.getAttribute('aria-checked') === 'true'`, 'уведомления включены').catch(() => false)
    report.check('уведомления выключены в настройках — их нет ни о чём; включаются обратно', off.length === 0 && on === true, JSON.stringify(off))
    await closeDialog(b)
    await b.clickSel(GROUP)
    await waitState(b, (one) => one.unread === 0)
  }

  // ---------------------------------------------------------------
  report.step('28. Позвать ещё одного, исключить, передать, выйти')
  await a.click('chat-head')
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
  report.check('ведущая видит кнопку выхода, и окно называет, кому перейдёт группа: Глебу, он в сети', leadCanLeave && /Вести её дальше будет Глеб: сейчас в сети/.test(question), question)
  await closeDialog(c)

  // ---------------------------------------------------------------
  report.step('28а. Помощник: назначить, что он может, кто прочитал')
  {
    await c.click('chat-head')
    await c.clickSel(person('h4', 'button'))
    const offered = await c.eval(`(${'document.querySelector(' + JSON.stringify(person('h4', '[data-testid="person-help"]')) + ')'} || {}).textContent`)
    await c.clickSel(person('h4', '[data-testid="person-help"]'))
    await c.waitFor(`!!document.querySelector(${JSON.stringify(person('h4', '[data-testid="person-confirm"]'))})`, 'вопрос о помощнике')
    // У всех в группе Kot один и тот же, поэтому предупреждать не о ком
    const warned = await c.has('person-outdated')
    await c.shot('6-c-group-help')
    await c.clickSel(person('h4', '[data-testid="person-confirm"]'))
    const helped = await waitRows(c, 'group-person', (list) => list.some((p) => p.state === 'helper'))
    report.check('Вера сделала Глеба помощником: у него пометка, строка — сразу под ведущей', offered === 'Сделать помощником' && !warned && names(helped) === 'Вера,Глеб' && helped[1].state === 'helper', brief(helped) + ' ' + warned)
    const label = await c.eval(`document.querySelector(${JSON.stringify(person('h4', ''))}).textContent`)
    report.check('пометка так и называется, а пункт теперь «Снять помощника»', /помощник/.test(label) && /Снять помощника/.test(label), label)
    await c.click('group-leave')
    const toHelper = await c.text('group-leave-question')
    report.check('если ведущая выйдет, группа перейдёт помощнику', /будет Глеб: это ваш помощник/.test(toHelper), toHelper)
    await closeDialog(c)
    report.check('у Глеба в ленте строка об этом', (await waitFeed(d, happened('Вера назначает вас помощником'))) !== null)

    // Глеб зовёт Анну, с которой знаком только он и Вера
    await d.clickSel(GROUP)
    await d.click('chat-head')
    await d.waitFor(`!!${q('group-invite-open')} && !!${q('group-rename')}`, 'кнопки помощника')
    await d.clickSel(person('h3', 'button'))
    const overLead = await d.eval(`['person-remove', 'person-help', 'person-hand'].some((id) => document.querySelector('[data-testid="' + id + '"]') !== null)`)
    report.check('помощник может звать и менять название, а ведущую — ни исключить, ни сместить', !overLead && !(await d.has('group-vacant')))
    await d.shot('6-d-group-helper')
    await d.click('group-invite-open')
    await pick(d, 'h1')
    await d.click('group-invite-submit')
    report.check('Глеб позвал Анну обратно — она вступила', inState('ready')(await join(a)) && (await waitFeed(c, happened('Глеб добавляет в группу: Анна'))) !== null)
    await waitRows(d, 'group-person', (list) => names(list) === 'Вера,Глеб,Анна')
    await closeDialog(d)

    // Кто прочитал
    await c.focus(true)
    await c.send('Кто прочитал?')
    for (const app of [a, d]) {
      await waitFeed(app, said('Кто прочитал?'))
      await app.focus(true)
    }
    const ticks = `(() => { const el = ${bubble('Кто прочитал?')}; return el ? { read: Number(el.dataset.read || 0), title: el.querySelector('[data-testid="message-ticks"]').title } : null })()`
    const both = await c.waitFor(`(() => { const one = ${ticks}; return one !== null && one.read === 2 && one })()`, 'прочитали двое', 30000).catch(() => null)
    report.check('прочитали двое: галочки у Веры это показывают', both !== null && /^Прочитали: 2/.test(both.title), both && both.title)
    await menuOn(c, 'Кто прочитал?')
    const readers = await c.text('menu-readers')
    await c.click('menu-readers')
    const list = await c.waitFor(`(() => { const all = [...document.querySelectorAll('[data-testid="reader"]')]; return all.length === 2 && all.map((el) => el.textContent) })()`, 'кто прочитал', 10000).catch(() => [])
    report.check('в меню «Прочитали: 2», в нём — кто и когда', /Прочитали: 2/.test(readers) && list.some((t) => /Анна.*сегодня, \d/.test(t)) && list.some((t) => /Глеб.*сегодня, \d/.test(t)) && !(await c.has('readers-note')), list.join(' | '))
    await sleep(300)
    await c.shot('6-c-group-readers')
    await c.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await menuOn(d, 'Кто прочитал?')
    report.check('у чужого сообщения такого пункта нет', !(await d.has('menu-readers')))
    await d.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)

    // Помощник исключает: ключ меняет он сам
    await d.click('chat-head')
    await d.clickSel(person('h1', 'button'))
    await d.clickSel(person('h1', '[data-testid="person-remove"]'))
    await d.clickSel(person('h1', '[data-testid="person-confirm"]'))
    report.check('Глеб исключил Анну, и это видят все', inState('removed')(await waitItem(a, inState('removed'))) && (await waitFeed(c, happened('Глеб исключает из группы: Анна'))) !== null)
    await closeDialog(d)

    // Сняли и назначили снова: следующий шаг проверит, что помощник остаётся им и после перезапуска
    const turn = async (text) => {
      await c.clickSel(person('h4', '[data-testid="person-help"]'))
      await c.clickSel(person('h4', '[data-testid="person-confirm"]'))
      return waitFeed(d, happened(text))
    }
    await c.click('chat-head')
    await c.clickSel(person('h4', 'button'))
    const fired = await turn('Вера снимает вас с помощников')
    await waitRows(c, 'group-person', (rows) => rows.every((p) => p.state !== 'helper'))
    await d.click('chat-head')
    const plain = await d.waitFor(`!${q('group-invite-open')} && !${q('group-rename')}`, 'кнопок помощника нет', 20000).catch(() => false)
    await closeDialog(d)
    report.check('сняли помощника: у Глеба строка об этом, кнопок больше нет', fired !== null && plain === true)
    await turn('Вера назначает вас помощником')
    await waitRows(c, 'group-person', (rows) => rows.some((p) => p.state === 'helper'))
    await closeDialog(c)
  }

  // ---------------------------------------------------------------
  report.step('28б. Удалить группу, в которой нас больше нет')
  {
    const count = (app) => app.eval(`document.querySelectorAll('${GROUP}').length`)
    const without = (app) => app.waitFor(`document.querySelectorAll('${GROUP}').length === 0`, 'группы в списке нет', 20000).catch(() => false)
    const rightClick = async (app) => {
      await app.eval(`document.querySelector('${GROUP}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 140, clientY: 140 }))`)
      await app.waitFor(`!!${q('chat-menu')}`, 'меню чата')
    }
    // Участник удалить группу не может: сначала нужно выйти
    await rightClick(c)
    const member = { erase: await c.has('chat-menu-erase'), leave: await c.has('chat-menu-leave') }
    await c.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    report.check('у участника пункта «Удалить группу…» нет, есть «Выйти»', !member.erase && member.leave && !(await c.has('left-notice')), JSON.stringify(member))

    // Борис: из меню чата, сначала передумал
    await rightClick(b)
    const outside = { erase: await b.has('chat-menu-erase'), leave: await b.has('chat-menu-leave') }
    await b.click('chat-menu-erase')
    const asked = await b.text('group-erase-question')
    await sleep(300)
    await b.shot('6-b-group-erase')
    await b.click('group-erase-cancel')
    report.check(
      'у Бориса, которого исключили, такой пункт есть; окно говорит, что исчезнет и у кого',
      outside.erase && !outside.leave && /«Дача и сад» исчезнет со всех ваших устройств/.test(asked) && /У остальных участников всё останется/.test(asked),
      asked
    )
    report.check('«Отмена» — группа на месте', (await count(b)) === 1 && !(await b.has('dialog')) && said('Всем привет')(await feed(b)))
    await b.click('left-erase')
    await b.click('group-erase-confirm')
    report.check('кнопкой над полем ввода удалил: группы в списке нет, чат закрыт, чат с Анной на месте', (await without(b)) === true && (await b.waitFor(`!!${q('empty')}`, 'пусто', 10000).catch(() => false)) === true && (await b.has('chat-item')))

    // Анна: из сведений о группе
    await a.clickSel(GROUP)
    await a.click('chat-head')
    await a.click('group-erase')
    await a.click('group-erase-cancel')
    const back = await a.waitFor(`!!${q('group-title')}`, 'снова сведения о группе', 10000).catch(() => false)
    await a.click('group-erase')
    await a.click('group-erase-confirm')
    report.check('Анна удалила из сведений о группе; «Отмена» там возвращает к сведениям', back === true && (await without(a)) === true)

    await stop(b)
    b = await open('h2')
    await b.waitFor(`!!${q('chat-item')}`, 'список чатов')
    report.check('после перезапуска группы у Бориса по-прежнему нет', (await count(b)) === 0)
    report.check('у Веры и Глеба всё осталось', said('Без Бориса')(await feed(c)) && (await count(d)) === 1)
  }

  // ---------------------------------------------------------------
  report.step('29. После перезапуска и в теме «Буся»')
  await d.clickSel('[data-testid="chat-tab"][data-tab="groups"]')
  await stop(d)
  d = await open('h4')
  const again = await waitItem(d, inState('ready'))
  report.check('после перезапуска открыта та же вкладка, «Группы»', (await d.eval(`(${q('chat-tabs')} || { dataset: {} }).dataset.tab`)) === 'groups')
  await d.clickSel(GROUP)
  const kept = await waitFeed(d, said('Без Бориса'))
  report.check('группа на месте, с именами и событиями', again !== null && again.title === 'Дача и сад' && kept !== null && happened('Анна исключает из группы: Борис')(kept), kept === null ? '' : kept.filter((m) => m.event).map((m) => m.text).join(' / '))
  await c.send('Нас двое')
  const two2 = (await waitFeed(d, said('Нас двое'))) || []
  report.check('и работает дальше', (two2.find((m) => m.text === 'Нас двое') || {}).author === 'Вера')
  await d.click('chat-head')
  const still = await waitRows(d, 'group-person', (list) => list.length === 2)
  report.check('Глеб по-прежнему помощник', still.map((p) => p.name + ':' + p.state).join() === 'Вера:admin,Глеб:helper' && (await d.has('group-invite-open')), still.map((p) => p.name + ':' + p.state).join())
  await closeDialog(d)
  await d.chooseTheme('busya')
  await d.closeMenu()
  await d.shot('6-d-group-busya')

  // ---------------------------------------------------------------
  report.step('30. Ведущей давно не видно: помощник ведёт группу сам')
  await stop(d)
  d = await open('h4', false, ['--lead-ms', String(LEAD_MS)])
  await waitItem(d, inState('ready'))
  await d.clickSel(GROUP)
  await d.click('chat-head')
  await waitRows(d, 'group-person', (list) => list.length === 2)
  await sleep(LEAD_MS + 3000)
  report.check('пока Вера в сети, вести группу Глебу не предлагают, сколько бы ни прошло', !(await d.has('group-vacant')))
  await stop(c)
  const vacant = await d.waitFor(`!!${q('group-vacant')} && ${q('group-vacant')}.textContent`, 'предложение вести группу', LEAD_MS + 30000).catch(() => '')
  report.check('Веры нет дольше срока — окно предлагает вести группу', /больше 30 дней/.test(vacant), vacant)
  await d.click('group-takeover')
  await d.waitFor(`!!${q('group-takeover-confirm')}`, 'вопрос')
  await sleep(300)
  await d.shot('6-d-group-vacant')
  await d.click('group-takeover-confirm')
  const taken = await waitRows(d, 'group-person', (list) => list.some((p) => p.name === 'Глеб' && p.state === 'admin'))
  const roles = (list) => list.map((p) => p.name + ':' + p.state).join()
  report.check('теперь группу ведёт Глеб, а Вера — помощник', roles(taken) === 'Глеб:admin,Вера:helper' && !(await d.has('group-vacant')), roles(taken))
  await closeDialog(d)
  report.check('в ленте об этом строка', (await waitFeed(d, (list) => list.some((m) => m.event === 'took' && /Вера/.test(m.text)))) !== null, ((await feed(d)).filter((m) => m.event).pop() || {}).text)
  c = await open('h3')
  await waitItem(c, inState('ready'))
  await c.clickSel(GROUP)
  await c.click('chat-head')
  const back = await waitRows(c, 'group-person', (list) => list.some((p) => p.name === 'Глеб' && p.state === 'admin'))
  report.check('Вера вернулась — и видит то же', roles(back) === 'Глеб:admin,Вера:helper' && (await c.has('group-invite-open')), roles(back))
  await closeDialog(c)
  await c.send('Я вернулась')
  report.check('и переписка идёт дальше', (await waitFeed(d, said('Я вернулась'))) !== null)
  for (const app of [a, b, c, d]) await stop(app)
}

module.exports.NAMES = NAMES
