// Самопроверка, проход 6: чат «Сохранённые». Вызывается из scripts/selftest.js; отдельно — npm run selftest -- saved
//
// Три экземпляра: Анна, её второе устройство и Борис. Правила карточек, сведение правок с двух устройств и время
// повторов проверены в ядре (test/saved.js), здесь — то, что видит и нажимает человек, и правила главного процесса:
// уведомления Windows и пароли под код-паролем.
// Настоящих уведомлений проверка не показывает и буфер обмена не трогает: главный процесс запоминает, что показал бы.
const { sleep } = require('../test/helpers')

const NAMES = ['k1', 'k2', 'k3']
const CODE = 'кот-и-ключ'
const PASSWORD = 'Zv7!хвост 42'

module.exports = async function savedPass({ report, launch, create, stop, q, chatItem }) {
  const SAVED = '[data-testid="chat-item"][data-title="Сохранённые"]'
  // Карточка нужного вида: последняя в ленте
  const cardOf = (kind) => `[...document.querySelectorAll('[data-testid="message"][data-card="${kind}"]')].pop()`
  const inCard = (kind, testId) => `((${cardOf(kind)} || document.createElement('div')).querySelector('[data-testid="${testId}"]'))`
  const textIn = (kind, testId) => `((${inCard(kind, testId)} || {}).textContent || '')`
  const clickIn = async (app, kind, testId) => {
    await app.waitFor(`(() => { const el = ${inCard(kind, testId)}; return !!el && !el.disabled })()`, 'кнопка ' + testId + ' на карточке')
    await app.eval(`${inCard(kind, testId)}.click()`)
  }
  const todo = (app) =>
    app.eval(`(() => {
      const el = ${cardOf('todo')}
      if (!el) return null
      return {
        title: el.querySelector('[data-testid="card-title"]').textContent,
        items: [...el.querySelectorAll('[data-testid="todo-item"]')].map((one) => (one.getAttribute('aria-checked') === 'true' ? '+' : '-') + one.textContent).join(),
        count: el.querySelector('[data-testid="todo-count"]').textContent
      }
    })()`)
  const waitTodo = async (app, test, timeout = 30000) => {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = await todo(app)
      if (last !== null && test(last)) return last
      await sleep(150)
    }
    return last
  }
  const remind = (app) =>
    app.eval(`(() => {
      const el = (${cardOf('remind')} || document.createElement('div')).querySelector('[data-testid="card-remind"]')
      return el === null ? null : { state: el.dataset.state, at: Number(el.dataset.at), text: el.textContent }
    })()`)
  const waitRemind = async (app, test, timeout = 30000) => {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = await remind(app)
      if (last !== null && test(last)) return last
      await sleep(150)
    }
    return last
  }
  const toasts = (app, extra = {}) => app.command({ cmd: 'toasts', ...extra })
  const waitToasts = async (app, test, timeout = 30000) => {
    const started = Date.now()
    let last = []
    while (Date.now() - started < timeout) {
      last = await toasts(app)
      if (test(last)) return last
      await sleep(150)
    }
    return last
  }
  const banner = (app) => app.eval(`[...document.querySelectorAll('[data-testid="reminder"]')].map((el) => el.querySelector('[data-testid="reminder-text"]').textContent)`)
  const newCard = async (app, kind) => {
    await app.click('card-new')
    await app.click('card-new-' + kind)
  }
  const closed = (app) => app.waitFor(`!${q('dialog')}`, 'окошко закрыто')
  // Поле выбора времени понимает время строкой по местным часам
  const field = (ms) => {
    const d = new Date(ms)
    const two = (n) => String(n).padStart(2, '0')
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + 'T' + two(d.getHours()) + ':' + two(d.getMinutes())
  }
  // Ближайшая минута, до которой не меньше пяти секунд
  const soon = () => Math.ceil((Date.now() + 5000) / 60000) * 60000
  const openSaved = async (app) => {
    await app.clickSel(SAVED)
    await app.waitFor(`(${q('chat-title')} || {}).textContent === 'Сохранённые'`, 'открыты «Сохранённые»')
  }
  const menuOf = async (app, selector) => {
    await app.waitFor(`!!${selector}`, 'сообщение для меню')
    await app.eval(`(() => {
      const el = ${selector}
      const box = el.getBoundingClientRect()
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }))
    })()`)
    await app.waitFor(`!!${q('message-menu')}`, 'меню сообщения')
  }

  // ---------------------------------------------------------------
  report.step('35. «Сохранённые»: строка вверху списка, чат без звонков и своя заметка')
  let a = launch('k1')
  const anna = await create(a)
  const b = launch('k2')
  const boris = await create(b)
  await a.menu('my-name-button')
  await a.type('my-name-input', 'Анна')
  await a.saveName()
  await b.menu('my-name-button')
  await b.type('my-name-input', 'Борис')
  await b.saveName()

  await a.waitFor(`!!${q('saved-row')}`, 'строка «Сохранённые»')
  report.check('чатов ещё нет, а строка «Сохранённые» есть', (await a.eval(`document.querySelectorAll('[data-testid="chat-item"]').length`)) === 0)
  await a.click('saved-row')
  await a.waitFor(`(${q('chat-title')} || {}).textContent === 'Сохранённые'`, 'чат открылся')
  const head = await a.waitFor(
    `(() => { const t = (${q('chat-state')} || {}).textContent; return t === 'видно только на ваших устройствах' && { calls: !!${q('call-button')}, info: !!${q('chat-info')}, row: !!${q('saved-row')}, item: !!document.querySelector('${SAVED}'), empty: ${q('feed')}.textContent } })()`,
    'шапка чата'
  ).catch(() => null)
  report.check('шапка: видно только на своих устройствах; звонка и сведений нет; вместо строки — чат', head !== null && !head.calls && !head.info && !head.row && head.item, JSON.stringify(head))
  report.check('пустой чат говорит, что в него класть', head !== null && /Список дел, напоминание и пароль/.test(head.empty))
  await a.send('Код домофона 12К34')
  await a.waitMessage('Код домофона 12К34')
  const note = await a.eval(`(() => {
    const el = [...document.querySelectorAll('[data-testid="message"]')].pop()
    return { ticks: !!el.querySelector('[class*="ticks"]'), preview: document.querySelector('${SAVED} [data-testid="chat-preview"]').textContent }
  })()`)
  report.check('заметка — обычное сообщение: без галочек доставки, в списке без «Вы:»', !note.ticks && note.preview === 'Код домофона 12К34', JSON.stringify(note))

  // Чат с Борисом: из него будем сохранять, и по нему видно, что «Сохранённые» стоят выше
  await a.menu('new-chat-button')
  await a.type('new-chat-address', boris.address)
  await a.click('new-chat-submit')
  const invite = await a.text('invite-text')
  await a.click('dialog-close')
  await closed(a)
  await b.menu('join-button')
  await b.type('join-invite', invite)
  await b.click('join-submit')
  await b.waitFor(`(document.querySelector('${chatItem(anna.address)}') || { dataset: {} }).dataset.state === 'ready'`, 'вход в чат', 60000)
  await b.waitFor(`!${q('dialog')}`, 'диалог закрыт')
  await a.clickSel(chatItem(boris.address))
  await a.waitFor(`(${q('chat-title')} || {}).textContent === 'Борис'`, 'чат с Борисом открыт')
  await b.clickSel(chatItem(anna.address))
  await b.send('Встреча в среду в семь')
  await a.waitMessage('Встреча в среду в семь')
  const order = await a.eval(`[...document.querySelectorAll('[data-testid="chat-item"]')].map((el) => el.dataset.title).join()`)
  report.check('в чате с Борисом новое, а «Сохранённые» всё равно первые', order === 'Сохранённые,Борис', order)
  const inTab = async (tab) => {
    await a.clickSel(`[data-testid="chat-tab"][data-tab="${tab}"]`)
    await a.waitFor(`(${q('chat-tabs')} || { dataset: {} }).dataset.tab === '${tab}'`, 'вкладка ' + tab)
    return a.eval(`[...document.querySelectorAll('[data-testid="chat-item"]')].map((el) => el.dataset.title).join()`)
  }
  const personal = await inTab('personal')
  const groups = await inTab('groups')
  await inTab('all')
  report.check('они и в «Личных», а в «Группах» их нет', personal === 'Сохранённые,Борис' && groups === '', personal + ' | ' + groups)
  await a.eval(`(() => {
    const el = document.querySelector('${SAVED}')
    const box = el.getBoundingClientRect()
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 40, clientY: box.top + 20 }))
  })()`)
  const chatMenu = await a.waitFor(`(${q('chat-menu')} && [...${q('chat-menu')}.querySelectorAll('button')].map((el) => el.textContent).join())`, 'меню чата')
  report.check('в меню чата ни звонка, ни сведений, ни «Выйти из группы»', chatMenu === 'Во вкладку…', chatMenu)
  await a.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)

  // ---------------------------------------------------------------
  report.step('36. «В сохранённые»: сообщение Бориса с подписью, откуда оно')
  await a.messageMenu('Встреча в среду в семь')
  await a.click('menu-keep')
  const kept = await a.waitFor(`!!${q('kept-notice')}`, 'строка «Сохранено»').catch(() => false)
  report.check('под лентой «Сохранено» и кнопка в «Сохранённые»', kept === true)
  await a.click('kept-open')
  await a.waitFor(`(${q('chat-title')} || {}).textContent === 'Сохранённые'`, 'открыты «Сохранённые»')
  const from = await a.waitFor(`(() => {
    const el = [...document.querySelectorAll('[data-testid="message"]')].find((one) => (one.querySelector('[data-testid="message-text"]') || {}).textContent === 'Встреча в среду в семь')
    return el && (el.querySelector('[data-testid="message-from"]') || {}).textContent
  })()`, 'сохранённое сообщение').catch(() => '')
  report.check('сообщение здесь, над ним — от кого и когда', /^Борис · сегодня, \d\d:\d\d$/.test(from), from)
  await a.messageMenu('Встреча в среду в семь')
  report.check('из самих «Сохранённых» ещё раз не сохранить', !(await a.has('menu-keep')) && (await a.has('menu-copy')))
  await a.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)

  // ---------------------------------------------------------------
  report.step('37. Список дел: завести, отметить, исправить')
  await newCard(a, 'todo')
  await a.type('todo-title', 'Покупки')
  // Список из нескольких строк вставляют целиком
  await a.eval(`(() => {
    const el = document.querySelector('[data-testid="todo-line"]')
    el.focus()
    const transfer = new DataTransfer()
    transfer.setData('text/plain', 'молоко\\nхлеб\\n\\nкорм коту')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }))
  })()`)
  const lines = await a.waitFor(`(() => { const all = [...document.querySelectorAll('[data-testid="todo-line"]')].map((el) => el.value); return all.length > 1 && all.join('|') })()`, 'строки списка')
  report.check('вставленный текст разложился по делам, ниже пустая строка для следующего', lines === 'молоко|хлеб|корм коту|', lines)
  await a.shot('6-a-todo-form')
  await a.click('card-save')
  await closed(a)
  let list = await waitTodo(a, () => true)
  report.check('список стоит в ленте карточкой', list !== null && list.title === 'Покупки' && list.items === '-молоко,-хлеб,-корм коту' && list.count === 'Сделано 0 из 3', JSON.stringify(list))
  await a.eval(`[...${cardOf('todo')}.querySelectorAll('[data-testid="todo-item"]')][1].click()`)
  list = await waitTodo(a, (one) => one.count === 'Сделано 1 из 3')
  report.check('дело отмечается нажатием', list.items === '-молоко,+хлеб,-корм коту', JSON.stringify(list))
  await menuOf(a, cardOf('todo'))
  await a.click('menu-edit')
  await a.waitFor(`document.querySelectorAll('[data-testid="todo-line"]').length === 4`, 'окошко правки')
  await a.eval(`document.querySelectorAll('[data-testid="todo-line-remove"]')[0].click()`)
  await a.waitFor(`document.querySelectorAll('[data-testid="todo-line"]').length === 3`, 'дело убрано')
  await a.type('todo-title', 'Покупки на среду')
  await a.click('card-save')
  await closed(a)
  list = await waitTodo(a, (one) => one.title === 'Покупки на среду')
  report.check('исправили из меню: дело убрано, отметка у хлеба осталась', list.items === '+хлеб,-корм коту', JSON.stringify(list))

  // ---------------------------------------------------------------
  report.step('38. Второе устройство: те же «Сохранённые», отметка с него')
  let a2 = launch('k3')
  await a2.ready
  await a2.click('setup-pair')
  const ask = await a2.text('pair-request')
  await a.menu('devices-button')
  await a.click('device-add')
  await a.type('attest-request', ask)
  await a.click('attest-submit')
  const answer = await a.text('attest-response')
  await a.click('dialog-close')
  await closed(a)
  await a2.type('pair-response', answer)
  await a2.click('pair-submit')
  await a2.booted
  await a2.waitFor(`(document.querySelector('${SAVED}') || { dataset: {} }).dataset.state === 'ready'`, '«Сохранённые» на втором устройстве', 60000)
  await openSaved(a2)
  const there = await waitTodo(a2, (one) => one.title === 'Покупки на среду', 40000)
  const thereFrom = await a2.waitMessage('Встреча в среду в семь')
  report.check('на втором устройстве всё то же: список, заметки, сохранённое', there !== null && there.items === '+хлеб,-корм коту' && thereFrom !== null, JSON.stringify(there))
  await a2.eval(`[...${cardOf('todo')}.querySelectorAll('[data-testid="todo-item"]')][1].click()`)
  list = await waitTodo(a, (one) => one.count === 'Всё сделано', 40000)
  report.check('отметили на втором — видно на первом', list.items === '+хлеб,+корм коту', JSON.stringify(list))

  // ---------------------------------------------------------------
  report.step('39. Напоминание: уведомление на обоих устройствах, «Готово» на одном убирает его везде')
  await newCard(a, 'remind')
  await a.type('remind-text', 'Полить цветы')
  await a.type('remind-at', field(Date.now() - 3600000))
  await a.click('card-save')
  const past = await a.text('dialog-error')
  report.check('прошедшее время не годится, набранное не пропало', past === 'Это время уже прошло' && (await a.eval(`${q('remind-text')}.value`)) === 'Полить цветы', past)
  await a.shot('6-a-remind-form')
  const at = soon()
  await a.type('remind-at', field(at))
  await a.click('card-save')
  await closed(a)
  let bell = await waitRemind(a, () => true)
  report.check('карточка ждёт своего часа', bell !== null && bell.state === 'waiting' && bell.at === at && /один раз/.test(bell.text), JSON.stringify(bell))
  report.check('до срока уведомлений нет', (await toasts(a)).length === 0 && (await banner(a)).length === 0)
  await a.clickSel(chatItem(boris.address))
  const first = await waitToasts(a, (all) => all.length === 1, 80000)
  const second = await waitToasts(a2, (all) => all.length === 1, 40000)
  report.check(
    'в срок — уведомление Windows на обоих устройствах, с кнопками',
    Date.now() >= at && [first, second].every((all) => all.length === 1 && all[0].title === 'Напоминание' && all[0].body === 'Полить цветы' && all[0].buttons.join() === 'Готово,Через 10 минут,Через час,Завтра утром'),
    JSON.stringify(first)
  )
  report.check('и полоса вверху окна, хотя открыт другой чат', (await a.waitFor(`document.querySelectorAll('[data-testid="reminder"]').length === 1`, 'полоса').catch(() => false)) === true && (await banner(a)).join() === 'Полить цветы')
  await a.shot('6-a-reminder')
  // Нажали на уведомление — открылись «Сохранённые» на этом напоминании
  await toasts(a, { action: 'click', index: 0 })
  const jumped = await a.waitFor(`(${q('chat-title')} || {}).textContent === 'Сохранённые' && (${cardOf('remind')} || { dataset: {} }).dataset.flash === 'true'`, 'переход к напоминанию').catch(() => false)
  bell = await waitRemind(a, (one) => one.state === 'due')
  report.check('нажали на уведомление — показано само напоминание, на нём «Пора»', jumped === true && /Пора: сегодня/.test(bell.text), JSON.stringify(bell))
  // «Готово» — кнопкой уведомления на втором устройстве
  await toasts(a2, { action: 'button', index: 0, button: 0 })
  const gone = [await waitToasts(a2, (all) => all.length === 0), await waitToasts(a, (all) => all.length === 0, 40000)]
  bell = await waitRemind(a, (one) => one.state === 'done')
  report.check('«Готово» на втором: уведомление и полоса пропали на обоих', gone.every((all) => all.length === 0) && (await banner(a)).length === 0 && bell.state === 'done', JSON.stringify(bell))

  report.step('40. Напоминание с повтором: отложить, «Готово» — и ждёт следующего дня')
  await newCard(a, 'remind')
  await a.type('remind-text', 'Таблетка коту')
  const daily = soon()
  await a.type('remind-at', field(daily))
  await a.eval(`(() => {
    const el = ${q('remind-repeat')}
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, 'day')
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await a.click('card-save')
  await closed(a)
  await waitToasts(a, (all) => all.length === 1, 80000)
  await a.click('reminder-snooze')
  const snoozes = await a.waitFor(`(${q('snooze-menu')} && [...${q('snooze-menu')}.querySelectorAll('button')].map((el) => el.textContent).join())`, 'меню «Отложить»')
  await a.click('snooze-10m')
  bell = await waitRemind(a, (one) => one.state === 'waiting' && one.at > daily)
  const later = bell.at - Date.now()
  report.check('отложили на 10 минут: полоса и уведомление пропали', snoozes === 'На 10 минут,На час,До завтрашнего утра' && later > 8 * 60000 && later <= 10 * 60000 && /отложено, каждый день/.test(bell.text) && (await waitToasts(a, (all) => all.length === 0)).length === 0, JSON.stringify(bell))
  await clickIn(a, 'remind', 'remind-done')
  bell = await waitRemind(a, (one) => one.at > daily + 3600000)
  const tomorrow = new Date(daily)
  tomorrow.setDate(tomorrow.getDate() + 1)
  report.check('«Готово» у ежедневного: следующий раз завтра в то же время', bell.state === 'waiting' && bell.at === tomorrow.getTime() && /завтра/.test(bell.text) && !/отложено/.test(bell.text), JSON.stringify(bell))

  // ---------------------------------------------------------------
  report.step('41. Пароль: открывает его код-пароль, на 5 минут')
  await newCard(a, 'secret')
  const noCode = await a.waitFor(`!!${q('secret-no-passcode')}`, 'просьба задать код').catch(() => false)
  const refused = await a.eval(`window.bridge.request('saved.add', { card: { kind: 'secret', title: 'т', login: '', password: 'п', site: '', note: '' } }).then((r) => r.ok ? 'принято' : r.error)`)
  report.check('код-пароль не задан — сначала Kot просит его придумать; мимо окна пароль тоже не завести', noCode === true && /задайте код-пароль/.test(refused), refused)
  await a.type('passcode-new', CODE)
  await a.type('passcode-repeat', CODE)
  await a.click('passcode-submit')
  await a.waitFor(`(${q('card-form')} || { dataset: {} }).dataset.kind === 'secret'`, 'форма пароля', 60000)
  report.check('задали код — в окне появился замок', (await a.waitFor(`!!${q('lock-button')}`, 'замок').catch(() => false)) === true)
  await a.type('secret-title', 'Почта')
  await a.type('secret-user', 'anna@example.org')
  await a.type('secret-word', PASSWORD)
  await a.type('secret-site', 'mail.example.org')
  await a.type('secret-remark', 'девичья фамилия кошки: Мурр')
  await a.shot('6-a-secret-form')
  await a.click('card-save')
  await closed(a)
  await a.waitFor(`!!${inCard('secret', 'card-secret')}`, 'карточка пароля')
  const plain = await a.eval(`(() => ({ text: ${cardOf('secret')}.textContent, page: document.body.innerHTML.includes(${JSON.stringify(PASSWORD)}) || document.body.innerHTML.includes('Мурр'), preview: document.querySelector('${SAVED} [data-testid="chat-preview"]').textContent }))()`)
  report.check('на карточке от чего он и логин, самого пароля нет ни в ленте, ни в списке чатов', /Почта/.test(plain.text) && /anna@example\.org · mail\.example\.org/.test(plain.text) && !plain.page && !plain.preview.includes(PASSWORD), JSON.stringify(plain))
  const raw = await a.eval(`Promise.all([window.bridge.request('feed.read', { id: document.querySelector('${SAVED}').dataset.chatId, limit: 50 }), window.bridge.request('saved.reveal', { id: document.querySelector('${SAVED}').dataset.chatId, pos: Number(${cardOf('secret')}.dataset.pos) })]).then(([feed, reveal]) => ({ feed: JSON.stringify(feed).includes('хвост'), reveal: JSON.stringify(reveal) }))`)
  report.check('лента окну пароля не отдаёт, прямой запрос к ядру главный процесс не пропускает', !raw.feed && /"ok":false/.test(raw.reveal), raw.reveal)

  await clickIn(a, 'secret', 'secret-show')
  const shown = await a.waitFor(textIn('secret', 'secret-password'), 'пароль показан').catch(() => '')
  report.check('код только что ввели: пароль открывается сразу, с заметкой', shown === PASSWORD && (await a.eval(textIn('secret', 'secret-note'))) === 'девичья фамилия кошки: Мурр', shown)
  const low = await a.waitFor(`(() => { const el = ${q('feed')}; return el.scrollHeight - el.scrollTop - el.clientHeight < 4 })()`, 'лента внизу', 5000).catch(() => false)
  report.check('карточка выросла, а лента осталась внизу: заметка не ушла под поле ввода', low === true)
  await a.shot('6-a-secret')
  await a.command({ cmd: 'secrets', action: 'expire' })
  report.check('прошло 5 минут — показанный пароль спрятался', (await a.waitFor(`!${inCard('secret', 'secret-password')}`, 'пароль спрятан').catch(() => false)) === true)
  await clickIn(a, 'secret', 'secret-show')
  await a.type('secret-passcode', 'не тот')
  await a.click('secret-open')
  const wrong = await a.waitFor(`(${q('dialog-error')} || {}).textContent`, 'отказ', 60000)
  report.check('снова спрашивает код; неверный не подходит', /[Кк]од/.test(wrong) && !(await a.eval(`!!${inCard('secret', 'secret-password')}`)), wrong)
  // Код набран целиком — окно проверяет его само. После неверного замок может держать паузу: набираем, пока не примет
  for (let i = 0; i < 40 && (await a.has('secret-passcode')); i++) {
    await a.type('secret-passcode', CODE).catch(() => {})
    await sleep(1500)
  }
  report.check('верный код открывает', (await a.waitFor(textIn('secret', 'secret-password'), 'пароль показан').catch(() => '')) === PASSWORD)
  await clickIn(a, 'secret', 'secret-copy')
  await a.waitFor(`!!${inCard('secret', 'secret-copied')}`, 'подпись о копировании')
  const copied = await a.command({ cmd: 'secrets' })
  const wiped = await a.command({ cmd: 'secrets', action: 'wipe' })
  report.check('«Скопировать» кладёт пароль в буфер обмена, через 30 секунд он стирается', copied.clipboard === PASSWORD && wiped.clipboard === '', JSON.stringify([copied.clipboard.length, wiped.clipboard.length]))

  // Поиск: название находится, пароль и заметка — нет
  const found = async (query) => {
    await a.type('chat-search', query)
    await a.waitFor(`(${q('chat-list')} || { dataset: {} }).dataset.foundFor === ${JSON.stringify(query)}`, 'поиск «' + query + '»')
    return Number(await a.eval(`${q('chat-list')}.dataset.found`))
  }
  const hits = [await found('mail.example'), await found('хвост'), await found('Мурр')]
  await a.type('chat-search', '')
  report.check('поиск находит пароль по сайту, но не по самому паролю и не по заметке', hits.join() === '1,0,0', hits.join())

  // Исправить: пять минут ещё идут
  await clickIn(a, 'secret', 'card-edit')
  await a.waitFor(`(${q('secret-word')} || {}).value === ${JSON.stringify(PASSWORD)}`, 'нынешний пароль в окошке')
  await a.type('secret-word', 'новый пароль')
  await a.click('card-save')
  await closed(a)
  await a.waitFor(`!!${inCard('secret', 'secret-show')}`, 'карточка после правки')
  const revealed = await a.waitFor(`window.bridge.secret('read', { id: document.querySelector('${SAVED}').dataset.chatId, pos: Number(${cardOf('secret')}.dataset.pos) }).then((r) => r.ok && r.result.password === 'новый пароль')`, 'новый пароль записан').catch(() => false)
  report.check('исправленный пароль записан', revealed === true)

  // ---------------------------------------------------------------
  report.step('42. Закрытый Kot: о чём напоминание, не видно; после ввода кода всё на месте')
  await newCard(a, 'remind')
  await a.type('remind-text', 'Секретная встреча')
  const hiddenAt = soon()
  await a.type('remind-at', field(hiddenAt))
  await a.click('card-save')
  await closed(a)
  await a.eval(`(${q('lock-button')}.click(), true)`)
  await a.waitFor(`!!${q('unlock-input')}`, 'окно закрыто кодом', 60000)
  const lockedRead = await a.eval(`window.bridge.secret('state').then((r) => r.ok ? 'ответил' : r.error)`)
  const hidden = await waitToasts(a, (all) => all.length === 1, 80000)
  report.check('закрытый Kot напоминает, но о чём — не говорит, и кнопок нет', hidden.length === 1 && hidden[0].body === 'Откройте Kot, чтобы прочитать' && hidden[0].buttons.length === 0, JSON.stringify(hidden))
  report.check('пароли закрытому окну не отдаются', /заблокировано/.test(lockedRead), lockedRead)
  await a.unlock(CODE)
  await a.waitFor(`document.querySelectorAll('[data-testid="reminder"]').length === 1`, 'полоса после разблокировки', 60000)
  report.check('открыли — полоса говорит, о чём', (await banner(a)).join() === 'Секретная встреча')
  await openSaved(a)
  await clickIn(a, 'secret', 'secret-show')
  report.check('после замка пароли снова просят код', (await a.waitFor(`!!${q('secret-passcode')}`, 'просьба кода').catch(() => false)) === true)
  await a.click('dialog-close')
  await closed(a)

  // ---------------------------------------------------------------
  report.step('43. Перезапуск: пропущенное напоминание; удаление на всех своих устройствах')
  await a.click('reminder-done')
  await a.waitFor(`!${q('reminder')}`, 'полоса пропала')
  await newCard(a2, 'remind')
  await a2.type('remind-text', 'Пока вас не было')
  const missedAt = soon()
  await a2.type('remind-at', field(missedAt))
  await a2.click('card-save')
  await closed(a2)
  await sleep(1500)
  await stop(a2)
  while (Date.now() < missedAt + 500) await sleep(300)
  a2 = launch('k3')
  await a2.ready
  const missed = await waitToasts(a2, (all) => all.length === 1, 60000)
  const missedLine = await a2.waitFor(`(${q('reminder')} || { dataset: {} }).dataset.missed === 'true' && ${q('reminder')}.textContent`, 'пропущенное в полосе').catch(() => '')
  report.check('Kot был выключен в срок — при запуске показал как пропущенное', missed.length === 1 && missed[0].title === 'Пропущенное напоминание' && missed[0].body === 'Пока вас не было' && /пропущено: сегодня/.test(missedLine), JSON.stringify(missed) + ' ' + missedLine)
  await openSaved(a2)
  await a2.waitFor(`!!${cardOf('todo')}`, 'список дел на втором устройстве')
  await menuOf(a2, cardOf('todo'))
  await a2.click('menu-remove')
  const removing = await a2.waitFor(`(${q('remove-menu')} && [...${q('remove-menu')}.querySelectorAll('button')].map((el) => el.textContent).join())`, 'вопрос об удалении')
  await a2.click('remove-all')
  const vanished = await a.waitFor(`!${cardOf('todo')}`, 'список пропал на первом', 40000).catch(() => false)
  report.check('«Удалить на всех моих устройствах»: список пропал и на первом', removing === 'Удалить на этом устройствеНа других ваших устройствах останется,Удалить на всех моих устройствахВернуть будет нельзя' && vanished === true, removing)
  // Борису ничего из этого не видно
  const others = await b.eval(`[...document.querySelectorAll('[data-testid="chat-item"]')].map((el) => el.dataset.title).join()`)
  report.check('у Бориса ничего этого нет: в списке только Анна', others === 'Анна' && (await b.has('saved-row')), others)
  for (const theme of ['dark', 'manul', 'busya']) {
    await a.chooseTheme(theme)
    await a.closeMenu()
    await a.shot('6-a-saved-' + theme)
  }
  // У первого устройства «Пока вас не было» всё ещё на экране: закрыли Kot — уведомление с текстом уходит
  const before = await toasts(a)
  await a.eval(`(${q('lock-button')}.click(), true)`)
  await a.waitFor(`!!${q('unlock-input')}`, 'окно закрыто кодом', 60000)
  const after = await toasts(a)
  report.check('Kot закрыли — уведомление с текстом напоминания ушло с экрана', before.length === 1 && before[0].body === 'Пока вас не было' && after.length === 0, JSON.stringify([before, after]))
  await stop(a)
  await stop(a2)
  await stop(b)
}
module.exports.NAMES = NAMES
