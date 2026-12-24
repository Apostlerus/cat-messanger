// Самопроверка, проход 9: два языка. Вызывается из scripts/selftest.js; отдельно — npm run selftest -- language
//
// Анна (e1) говорит с Kot по-русски, у Веры (e2) система английская. Потом Вера меняет язык в настройках. Что надпись
// переведена и влезает, смотрят на снимках (scripts/parity, language=en); здесь — что язык доходит до всех, кто
// говорит с человеком: до окна, трея, уведомлений и ядра, — и что переписка от него не зависит.
const { sleep } = require('../test/helpers')

const NAMES = ['e1', 'e2']

module.exports = async function languagePass({ report, launch, create, stop, q, chatItem }) {
  report.step('Язык. 1. Английская система')
  const anna = launch('e1')
  let vera = launch('e2', ['--language', 'en'])
  await vera.ready
  // Русское на экране и в подсказках. allowed — чужие слова: имена, сообщения, названия языков
  const russian = (app, allowed = []) =>
    app.eval(`(() => {
      const texts = [document.body.innerText, document.title]
      for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]')) for (const name of ['title', 'aria-label', 'placeholder', 'alt']) texts.push(el.getAttribute(name) || '')
      let all = texts.join('\\n')
      for (const word of ${JSON.stringify(allowed)}) all = all.split(word).join('')
      return all.split('\\n').filter((line) => /[а-яё]/i.test(line)).slice(0, 5).join(' | ')
    })()`)
  await vera.waitFor(`!!${q('setup-create')}`, 'первый экран')
  const first = await vera.eval(`({ lang: document.documentElement.lang, text: ${q('setup-create')}.textContent })`)
  report.check('первый экран сразу по-английски', first.lang === 'en' && (await russian(vera)) === '', JSON.stringify(first) + ' ' + (await russian(vera)))
  const [{ address: annaIs }, { address: veraIs }] = await Promise.all([create(anna), create(vera)])
  report.check('у Анны — по-русски', (await anna.eval(`document.documentElement.lang`)) === 'ru')

  const ask = (app, method, params) => app.eval(`window.bridge.request(${JSON.stringify(method)}, ${JSON.stringify(params)})`)
  const { result } = await ask(anna, 'chats.create', { address: veraIs })
  await ask(vera, 'chats.join', { invite: result.invite })
  for (const [app, peer] of [[anna, veraIs], [vera, annaIs]]) {
    await app.clickSel(chatItem(peer), 60000)
    await app.waitFor(`(${q('chat-state')} || { dataset: {} }).dataset.state === 'ready'`, 'чат готов', 60000)
  }
  const refused = [await ask(vera, 'chats.join', { invite: 'чепуха' }), await ask(anna, 'chats.join', { invite: 'чепуха' })]
  report.check('ядро отказывает каждому на его языке', refused.every((one) => !one.ok) && !/[а-я]/i.test(refused[0].error) && /[а-я]/i.test(refused[1].error), refused.map((one) => one.error).join(' | '))

  report.step('Язык. 2. Стикер, уведомление, трей')
  const sticker = async (app) => {
    await app.click('emoji-button')
    await app.clickSel('[data-testid="panel-section"][data-section="stickers"]')
    await app.click('sticker-tab')
    await app.clickSel('[data-testid="sticker-item"][data-sticker="hello"]')
  }
  const banner = async (app) => {
    for (const end = Date.now() + 30000; Date.now() < end; await sleep(200)) {
      const [one] = await app.command({ cmd: 'banners' })
      if (one !== undefined) return one.body
    }
    return ''
  }
  await vera.focus(false)
  await vera.command({ cmd: 'window', action: 'blur' })
  await sticker(anna)
  const toVera = await banner(vera)
  const tray = await vera.command({ cmd: 'tray' })
  report.check('уведомление о стикере по-английски', /Sticker: /.test(toVera) && !/[а-я]/i.test(toVera), toVera)
  report.check('подсказка в трее тоже', /, unread: 1$/.test(tray.tooltip), tray.tooltip)
  await vera.focus(true)
  await anna.focus(false)
  await sticker(vera)
  const toAnna = await banner(anna)
  report.check('Вера шлёт стикер из английского окна — у Анны он по-русски', /Стикер: /.test(toAnna), toAnna)
  const drawn = await vera.waitFor(`document.querySelectorAll('[data-testid="message"] [data-testid="message-sticker"]').length === 2`, 'оба стикера рисунком', 20000).catch(() => false)
  report.check('в английском окне оба стикера — рисунки, а не слова', drawn === true)
  await vera.shot('9-e2-chat-en')
  // В базе чата название «Сохранённые» и «Список дел» без названия — русские
  const kept = await ask(vera, 'saved.add', { card: { kind: 'todo', title: '', items: [{ text: 'milk' }] } })
  await vera.waitFor(`document.body.innerText.includes('milk')`, 'список дел в «Сохранённых»', 20000)
  const main = await russian(vera, [' · selftest-e1'])
  report.check('«Сохранённые» со списком дел — тоже по-английски', kept.ok && main === '', JSON.stringify(kept).slice(0, 80) + ' ' + main)

  report.step('Язык. 3. Настройки')
  const section = async (id) => {
    await vera.clickSel(`[data-testid="settings-tab"][data-section="${id}"]`)
    await vera.waitFor(`(${q('settings')} || { dataset: {} }).dataset.section === '${id}'`, 'раздел ' + id)
  }
  const openSettings = async () => {
    await vera.openMenu()
    await vera.click('settings-button')
    await vera.waitFor(`!!${q('settings')}`, 'окно настроек')
  }
  await openSettings()
  const left = []
  for (const id of ['profile', 'devices', 'passcode', 'look', 'calls', 'sounds']) {
    await section(id)
    const rest = await russian(vera, ['Русский', 'как в системе'])
    if (rest !== '') left.push(id + ': ' + rest)
  }
  report.check('русских надписей в разделах нет', left.length === 0, left.join(' ; '))
  await section('update')
  const notes = await vera.eval(`({ latest: ${q('update-notes')}.textContent, older: document.querySelectorAll('[data-testid="update-older-version"]').length })`)
  // Подпись, с которой свой стикер видят прежние версии, — часть формата: она русская и в английской заметке
  const own = notes.latest.replace('🐱 Свой стикер', '')
  report.check('заметки о выпусках — английские, и о всех прежних версиях тоже', !/[а-я]/i.test(own) && notes.older > 30, notes.older + ' ' + notes.latest.slice(0, 80))
  const chosen = () => vera.eval(`(document.querySelector('[data-testid="settings-language"][aria-checked="true"]') || { dataset: {} }).dataset.choice`)
  await section('look')
  report.check('отмечено «как в системе»', (await chosen()) === 'system')
  await vera.shot('9-e2-language-en')

  report.step('Язык. 4. Сменить язык')
  await vera.clickSel('[data-testid="settings-language"][data-choice="ru"]')
  const switched = await vera.waitFor(`document.documentElement.lang === 'ru' && !!${q('chat-list')}`, 'окно загрузилось по-русски', 20000).catch(() => false)
  report.check('окно загрузилось заново по-русски, чат на месте', switched === true && (await vera.waitFor(`!!${`document.querySelector('${chatItem(annaIs)}')`}`, 'чат', 15000).catch(() => false)) === true)
  const now = await ask(vera, 'chats.join', { invite: 'чепуха' })
  report.check('и ядро теперь отвечает по-русски', /[а-я]/i.test(now.error), now.error)
  await stop(vera)
  vera = launch('e2', ['--language', 'en'])
  await vera.ready
  await vera.waitFor(`!!${q('chat-list')}`, 'окно после перезапуска')
  report.check('выбор пережил перезапуск, хотя система английская', (await vera.eval(`document.documentElement.lang`)) === 'ru')
  await openSettings()
  await section('look')
  report.check('в настройках отмечен русский', (await chosen()) === 'ru')
  await vera.clickSel('[data-testid="settings-language"][data-choice="system"]')
  report.check('«как в системе» возвращает английский', (await vera.waitFor(`document.documentElement.lang === 'en' && !!${q('chat-list')}`, 'снова по-английски', 20000).catch(() => false)) === true)

  await Promise.all([stop(anna), stop(vera)])
}

module.exports.NAMES = NAMES
