// Проверка «Свои вкладки» (core/tabs.js).
//
// Ядра приложения в одном процессе, соединяются через Hyperswarm с местными узлами DHT. Алиса знакома с Борисом
// и Верой, у неё есть группа с Борисом. Второе устройство Алисы подключается позже: вкладки приходят к нему
// по каналу своих устройств, а потом обратно.
const h = require('./helpers')
const { isTabId, MAX_TABS } = require('../core/tabs')

const WAIT = 40000

module.exports = async function tabsCheck(report) {
  // ---------------------------------------------------------------
  report.step('1. Имя вкладки')
  report.check('имя вкладки — t и 16 знаков hex', isTabId('t' + 'ab'.repeat(8)) && !isTabId('personal') && !isTabId('t' + 'ab'.repeat(7)) && !isTabId('T' + 'ab'.repeat(8)) && !isTabId(null))

  const w = await h.world('tabs')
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
  const chatWith = async (app, other) => (await app.listChats()).find((c) => c.group === null && c.peer === address(other))
  const groupIn = async (app, title) => (await app.listChats()).find((c) => c.group !== null && c.group.title === title)
  const tabNamed = (app, name) => app.listTabs().tabs.find((tab) => tab.name === name) || null
  // Порядок вкладок именами: готовые — как есть, свои — по имени
  const row = (app) => {
    const { tabs, order } = app.listTabs()
    return order.map((id) => (tabs.find((tab) => tab.id === id) || { name: id }).name)
  }

  try {
    const a = await w.start('a')
    const b = await w.start('b')
    const c = await w.start('c')
    await meet(a, b)
    await meet(a, c)
    await a.groups.create('Дача', [address(b)])
    await until(async () => (await groupIn(a, 'Дача')) !== undefined)

    // ---------------------------------------------------------------
    report.step('2. Ключ чата')
    const withB = await chatWith(a, b)
    const dacha = await groupIn(a, 'Дача')
    report.check('у чата на двоих ключ — p и личность собеседника', withB.key === 'p' + b.identity, String(withB.key))
    report.check('у группы ключ — g и имя группы', dacha.key === 'g' + dacha.group.key, String(dacha.key))

    // ---------------------------------------------------------------
    report.step('3. Своя вкладка')
    const empty = a.listTabs()
    report.check('сначала своих вкладок нет, готовые — «Личные» и «Группы», ничего не спрятано', empty.tabs.length === 0 && empty.order.join() === 'personal,groups' && empty.hidden.length === 0, JSON.stringify(empty))
    const work = await a.saveTab({ name: '  Работа  ', chats: [withB.key, dacha.key], personal: false, groups: false, unread: false })
    let tab = tabNamed(a, 'Работа')
    report.check('вкладка создана: имя без пробелов по краям, два чата', isTabId(work) && tab !== null && tab.id === work && tab.chats.length === 2 && tab.chats.includes(withB.key) && tab.chats.includes(dacha.key), JSON.stringify(tab))
    report.check('новая вкладка встала в конец ряда', row(a).join() === 'personal,groups,Работа', row(a).join())
    const fresh = await a.saveTab({ name: 'Новое', chats: [], personal: false, groups: false, unread: true })
    report.check('вкладка из одной галочки «только непрочитанные»', tabNamed(a, 'Новое').unread === true && tabNamed(a, 'Новое').chats.length === 0 && row(a).join() === 'personal,groups,Работа,Новое', row(a).join())
    await a.saveTab({ id: work, name: 'Работа', chats: [withB.key], personal: false, groups: true, unread: false })
    tab = tabNamed(a, 'Работа')
    report.check('правка: чат убрали, галочку «все группы» поставили, id тот же', tab.id === work && tab.chats.join() === withB.key && tab.groups === true && row(a).join() === 'personal,groups,Работа,Новое', JSON.stringify(tab))
    report.check('пустое имя не принимается', /Назовите вкладку/.test(await refusal(() => a.saveTab({ name: '   ', chats: [] }))))
    report.check('слишком длинное имя не принимается', /Назовите вкладку/.test(await refusal(() => a.saveTab({ name: 'я'.repeat(41), chats: [] }))))
    report.check('чужой ключ чата не принимается', /известные чаты/.test(await refusal(() => a.saveTab({ name: 'Х', chats: ['x1'] }))))
    report.check('правка несуществующей вкладки не принимается', /Такой вкладки нет/.test(await refusal(() => a.saveTab({ id: 't' + '00'.repeat(8), name: 'Х', chats: [] }))))

    // ---------------------------------------------------------------
    report.step('4. Порядок и спрятанные')
    await a.arrangeTabs({ order: [work, 'groups', fresh, 'personal'], hidden: ['personal'] })
    let view = a.listTabs()
    report.check('переставили: «Работа» первой, «Личные» спрятаны', row(a).join() === 'Работа,groups,Новое,personal' && view.hidden.join() === 'personal', row(a).join() + ' / ' + view.hidden.join())
    report.check('«Все» спрятать нельзя', /не бывает/.test(await refusal(() => a.arrangeTabs({ order: ['personal', 'groups'], hidden: ['all'] }))))
    await a.arrangeTabs({ order: ['groups', 't' + '11'.repeat(8)], hidden: [] })
    // «Личные» не названы — встают на своё место, первыми; свои, которых нет в порядке, — в конец
    report.check('неизвестная вкладка в порядке пропускается, пропущенные встают на место', row(a).slice(0, 2).join() === 'personal,groups' && row(a).length === 4 && row(a).includes('Работа') && row(a).includes('Новое'), row(a).join())
    await a.arrangeTabs({ order: [work, 'personal', 'groups', fresh], hidden: [] })

    // ---------------------------------------------------------------
    report.step('5. Второе своё устройство')
    const a2 = await w.pair('a2', a)
    await until(() => tabNamed(a2, 'Работа') !== null && tabNamed(a2, 'Новое') !== null && row(a2).join() === row(a).join())
    report.check('вкладки и порядок пришли на второе устройство', JSON.stringify(a2.listTabs()) === JSON.stringify(a.listTabs()), row(a2).join())
    const b2 = await chatWith(a2, b)
    report.check('ключ чата на втором устройстве тот же, хотя id свой', b2 !== undefined && b2.key === withB.key)
    await a2.saveTab({ id: work, name: 'Работа и дача', chats: [withB.key, dacha.key], personal: false, groups: false, unread: false })
    await until(() => tabNamed(a, 'Работа и дача') !== null)
    report.check('переименовали на втором — переименовалось и на первом', tabNamed(a, 'Работа') === null && tabNamed(a, 'Работа и дача').chats.length === 2)
    await a2.removeTab(fresh)
    await until(() => tabNamed(a, 'Новое') === null)
    report.check('удалили на втором — удалилась и на первом, из порядка тоже', tabNamed(a, 'Новое') === null && !a.listTabs().order.includes(fresh), row(a).join())

    // ---------------------------------------------------------------
    report.step('6. Порознь и после перезапуска')
    await w.stop('a2')
    const family = await a.saveTab({ name: 'Семья', chats: [(await chatWith(a, c)).key], personal: false, groups: false, unread: false })
    await a.arrangeTabs({ order: ['personal', family, 'groups', work], hidden: ['groups'] })
    const twin = await w.start('a2')
    await until(() => tabNamed(twin, 'Семья') !== null && row(twin).join() === row(a).join())
    report.check('созданное, пока второе устройство было выключено, дошло до него после включения', JSON.stringify(twin.listTabs()) === JSON.stringify(a.listTabs()), row(twin).join())
    const before = JSON.stringify(a.listTabs().tabs)
    await w.stop('a')
    await twin.arrangeTabs({ order: [family, 'personal', 'groups', work], hidden: [] })
    const back = await w.start('a')
    // Порядок за это время поменяли на втором и он может прийти сразу, поэтому сверяем сами вкладки
    report.check('после перезапуска вкладки на месте сразу, с диска', JSON.stringify(back.listTabs().tabs) === before, row(back).join())
    await until(() => row(back)[0] === 'Семья' && back.listTabs().hidden.length === 0)
    report.check('порядок, изменённый на втором, пока первое было выключено, дошёл и до первого', row(back).join() === row(twin).join(), row(back).join())

    // ---------------------------------------------------------------
    report.step('7. Вкладки из сети')
    const stamp = back.tabs.records.get(family).ts
    const familyNow = JSON.stringify(tabNamed(back, 'Семья'))
    back.tabs.heard({ type: 'tabs', tabs: { [family]: { name: 'Старое', chats: [], personal: false, groups: false, unread: false, ts: stamp - 1 } } })
    report.check('более ранняя запись не перебивает', JSON.stringify(tabNamed(back, 'Семья')) === familyNow)
    back.tabs.heard({ type: 'tabs', tabs: { [family]: { gone: true, ts: stamp + 1 } } })
    report.check('более поздняя «удалена» удаляет', tabNamed(back, 'Семья') === null)
    const odd = 't' + 'cd'.repeat(8)
    back.tabs.heard({
      type: 'tabs',
      tabs: {
        x1: { name: 'Х', chats: [], personal: false, groups: false, unread: false, ts: 5 },
        [odd]: { name: '', chats: [], personal: false, groups: false, unread: false, ts: 5 },
        ['t' + 'ef'.repeat(8)]: { name: 'Чужие', chats: ['p1'], personal: false, groups: false, unread: false, ts: 5 }
      },
      layout: { order: ['all'], hidden: [], ts: Date.now() + 60000 }
    })
    report.check('негодные вкладки и порядок пропускаются', !back.tabs.records.has('x1') && !back.tabs.records.has(odd) && back.tabs.records.size === 3 && row(back)[0] === 'personal', row(back).join())
    back.tabs.heard({ type: 'tabs', tabs: Object.fromEntries([...Array(300).keys()].map((i) => ['t' + i.toString(16).padStart(16, '0'), { name: 'Много', chats: [], personal: false, groups: false, unread: false, ts: 1 }])) })
    report.check('слишком длинный список не принимается целиком', back.tabs.records.size === 3, String(back.tabs.records.size))
    await until(() => tabNamed(twin, 'Семья') === null)
    report.check('принятое из сети уходит и остальным своим устройствам', tabNamed(twin, 'Семья') === null)

    // ---------------------------------------------------------------
    report.step('8. Предел')
    let made = back.listTabs().tabs.length
    while (made < MAX_TABS) {
      await back.saveTab({ name: 'Вкладка ' + made, chats: [], personal: true, groups: false, unread: false })
      made++
    }
    report.check('больше ' + MAX_TABS + ' своих вкладок не бывает', /не больше/.test(await refusal(() => back.saveTab({ name: 'Лишняя', chats: [] }))))
    report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  } finally {
    await w.end()
  }
}
