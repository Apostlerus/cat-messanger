// Самопроверка, проход 11: несколько вложений сразу. Вызывается из scripts/selftest.js; отдельно — npm run selftest -- attach
//
// Два экземпляра. Файлы настоящие, с диска: окно получает их так же, как от человека, выбравшего их скрепкой.
// Одно вложение проверяет первый проход: здесь — порядок, предел, отказы и то, что не ушедшее не теряется.
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { encodeAddress } = require('../core/codec')
const { sleep } = require('../test/helpers')
const { pictureData } = require('./parity/core')

// x1 — Анна, x2 — Вера
const NAMES = ['x1', 'x2']
const FILES = path.join(__dirname, '..', '.data', 'selftest-attach')

module.exports = async function attachPass(tools) {
  fs.rmSync(FILES, { recursive: true, force: true })
  fs.mkdirSync(FILES, { recursive: true })
  try {
    await pass(tools)
  } finally {
    fs.rmSync(FILES, { recursive: true, force: true })
  }
}

async function pass({ report, launch, create, stop, q, chatItem }) {
  report.step('Вложения. 1. Несколько сразу скрепкой, броском и вставкой')
  const open = async (id) => {
    const app = launch(id)
    const { address } = await create(app)
    await app.waitFor(`!!${q('menu-button')}`, 'окно открыто')
    return { app, address }
  }
  const [{ app: anna, address: annaIs }, { app: vera, address: veraIs }] = await Promise.all([open('x1'), open('x2')])
  const ask = (app, method, params) => app.eval(`window.bridge.request(${JSON.stringify(method)}, ${JSON.stringify(params)}).then((r) => { if (!r.ok) throw new Error(r.error); return r.result })`)
  const { invite } = await ask(anna, 'chats.create', { address: veraIs })
  await ask(vera, 'chats.join', { invite })
  const openChat = async (app, peer) => {
    await app.clickSel(chatItem(peer), 60000)
    await app.waitFor(`(${q('chat-state')} || { dataset: {} }).dataset.state === 'ready'`, 'чат готов', 60000)
  }
  await Promise.all([openChat(anna, veraIs), openChat(vera, annaIs)])

  // Файл на диске: картинка такого размера или просто столько байтов
  const picture = (name, width, height) => put(name, Buffer.from(pictureData(width, height), 'base64'))
  const put = (name, bytes) => {
    const file = path.join(FILES, name)
    fs.writeFileSync(file, bytes)
    return file
  }
  // Выбрать файлы скрепкой. Порядок — каким его отдаёт Windows
  const pick = (app, files) => app.command({ cmd: 'pick', selector: '[data-testid="picture-input"]', files })
  // Что стоит над полем ввода, по порядку: имена. Одно вложение названо в своей полоске
  const shelf = (app) =>
    app.eval(`(() => {
      const one = ${q('picture-draft')} || ${q('file-draft')}
      if (one !== null) return [one.dataset.name || 'Картинка ' + one.dataset.width + '×' + one.dataset.height]
      return [...document.querySelectorAll('[data-testid="attach-tile"]')].map((el) => el.dataset.name)
    })()`)
  // Ждёт, пока всё выбранное не будет готово и полоска не станет такой. Возвращает последнее увиденное
  const standing = async (app, names, timeout = 20000) => {
    for (const end = Date.now() + timeout; ; await sleep(100)) {
      const now = await shelf(app)
      const ready = await app.eval(`(${q('attach-drafts')} || { dataset: { waiting: '0' } }).dataset.waiting === '0'`)
      if ((ready && now.join('|') === names.join('|')) || Date.now() > end) return now
    }
  }
  const same = (now, names) => now.join('|') === names.join('|')
  const errorOf = (app) => app.eval(`(${q('chat-error')} || {}).textContent || ''`)
  const errorIs = (app, part) => app.waitFor(`((${q('chat-error')} || {}).textContent || '').includes(${JSON.stringify(part)}) && ${q('chat-error')}.textContent`, 'отказ «' + part + '»', 15000).catch(() => '')
  const field = (app) => app.eval(`${q('composer-input')}.dataset.value`)
  // Последние сообщения ленты: что в них, что подписано и на что они отвечают
  const last = (app, count) =>
    app.eval(`[...document.querySelectorAll('[data-testid="message"]')].slice(-${count}).map((el) => {
      const picture = el.querySelector('[data-testid="message-picture"]')
      const file = el.querySelector('[data-testid="message-file"]')
      return {
        what: picture !== null ? 'Картинка ' + picture.dataset.width + '×' + picture.dataset.height : file !== null ? file.dataset.name : '',
        text: (el.querySelector('[data-testid="message-text"]') || {}).textContent || '',
        quote: el.querySelector('[data-testid="message-quote"]') !== null
      }
    })`)
  // Ждёт, пока последними в ленте не станут эти вложения в этом порядке
  const arrived = async (app, names, timeout = 40000) => {
    for (const end = Date.now() + timeout; ; await sleep(150)) {
      const now = await last(app, names.length)
      if (same(now.map((one) => one.what), names) || Date.now() > end) return now
    }
  }
  // Меню сообщения с таким текстом
  const menuOf = (app, text) =>
    app.eval(`(() => {
      const el = [...document.querySelectorAll('[data-testid="message"]')].find((one) => (one.querySelector('[data-testid="message-text"]') || {}).textContent === ${JSON.stringify(text)})
      const box = el.getBoundingClientRect()
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 20, clientY: box.top + 10 }))
    })()`)
  const say = async (app, text) => {
    await app.type('composer-input', text)
    await app.click('composer-send')
    await app.waitMessage(text)
  }

  await say(vera, 'Пришли фото с объекта')
  await anna.waitMessage('Пришли фото с объекта')

  // Нажали на первый, с зажатым Shift — на последний: последний Windows отдаёт первым
  const album = [picture('Снимок 10.png', 300, 200), put('Договор.txt', 'Договор аренды'), picture('Снимок 1.png', 400, 200), picture('Снимок 2.png', 500, 200)]
  await pick(anna, album)
  const FIRST = ['Договор.txt', 'Картинка 400×200', 'Картинка 500×200', 'Картинка 300×200']
  const chosen = await standing(anna, FIRST)
  report.check('четыре файла, выбранные скрепкой, встали над полем в том порядке, в каком лежат в папке', same(chosen, FIRST), chosen.join(' | '))
  const words = await anna.eval(`({ words: (${q('attach-words')} || {}).textContent, single: !!${q('picture-draft')} || !!${q('file-draft')}, send: !!${q('composer-send')} && !${q('composer-send')}.disabled })`)
  report.check('окно говорит, что каждое уйдёт своим сообщением, а текст — подписью к первому', /^4 вложения: каждое/.test(words.words) && !words.single && words.send, JSON.stringify(words))
  const several = await anna.shot('11-x1-several')
  report.check('снимок окна с вложениями не пустой', several.colors > 8, 'цветов ' + several.colors)

  // Ещё два — броском на чат, как из Проводника, и снимок экрана из буфера обмена
  const middle = await anna.eval(`(() => { const box = ${q('feed')}.getBoundingClientRect(); return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) } })()`)
  const sheets = ['Смета.csv', 'План.csv'].map((name) => put(name, 'раз;два'))
  const thrown = (type) => anna.command({ cmd: 'drag', type, files: sheets, ...middle })
  await thrown('dragEnter')
  const over = await anna.waitFor(`(() => { const el = ${q('picture-drop')}; return !!el && getComputedStyle(el).display !== 'none' && ${q('picture-drop-text')}.textContent })()`, 'подсказка над чатом', 5000).catch(() => '')
  await thrown('dragOver')
  await thrown('drop')
  report.check('пока несколько файлов тащат над чатом, подсказка называет их число', over === 'Отпустите, чтобы приложить 2 файла', over)
  const paste = (code) =>
    anna.eval(`(async () => {
      const canvas = document.createElement('canvas')
      ${code}
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      const data = new DataTransfer()
      data.items.add(new File([blob], 'image.png', { type: 'image/png' }))
      ${q('composer-input')}.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })()`)
  await paste('canvas.width = 640; canvas.height = 100')
  const all = [...FIRST, 'План.csv', 'Смета.csv', 'Картинка 640×100']
  const added = await standing(anna, all)
  report.check('брошенные на чат и вставленные из буфера встают после уже выбранных', same(added, all), added.join(' | '))

  // Крестик у второго
  await anna.eval(`document.querySelectorAll('[data-testid="attach-remove"]')[1].click()`)
  const kept = all.filter((_, i) => i !== 1)
  const left = await standing(anna, kept)
  report.check('крестик убирает одно вложение, остальные стоят как стояли', same(left, kept), left.join(' | '))

  report.step('Вложения. 2. Дорисовать, отвлечься на правку, отправить')
  await say(anna, 'Сейчас пришлю')
  const together = await arrived(vera, kept)
  report.check(
    'каждое ушло своим сообщением в том же порядке; текст — подпись к первому, у остальных её нет',
    same(together.map((one) => one.what), kept) && together[0].text === 'Сейчас пришлю' && together.slice(1).every((one) => one.text === ''),
    JSON.stringify(together)
  )
  report.check('над полем ввода ничего не осталось', (await standing(anna, [])).length === 0 && (await field(anna)) === '')

  const PAIR = ['Картинка 410×200', 'Картинка 420×200', 'Опись.txt']
  await pick(anna, [picture('а.png', 410, 200), picture('б.png', 420, 200), put('Опись.txt', 'Опись')])
  await standing(anna, PAIR)
  await anna.type('composer-input', 'Пометил красным')
  const thumbs = () => anna.eval(`[...document.querySelectorAll('[data-testid="attach-tile"] img')].map((img) => img.src.length + ':' + img.src.slice(-60))`)
  const before = await thumbs()
  await anna.eval(`document.querySelectorAll('[data-testid="attach-draw"]')[1].click()`)
  await anna.waitFor(`!!${q('draw-canvas')}`, 'окно рисования', 10000)
  const base = await anna.eval(`({ width: ${q('draw-canvas')}.width, height: ${q('draw-canvas')}.height })`)
  await anna.eval(`(() => {
    const canvas = ${q('draw-canvas')}
    const box = canvas.getBoundingClientRect()
    const fire = (type, part, buttons) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons, clientX: box.left + box.width * part, clientY: box.top + box.height / 2 }))
    fire('pointerdown', 0.2, 1)
    for (let i = 1; i <= 20; i++) fire('pointermove', 0.2 + (0.6 * i) / 20, 1)
    fire('pointerup', 0.8, 0)
  })()`)
  await anna.waitFor(`(${q('draw-canvas')} || { dataset: {} }).dataset.strokes === '1'`, 'штрих', 5000).catch(() => false)
  await anna.click('draw-done')
  await anna.waitFor(`!${q('draw-canvas')}`, 'окно рисования закрылось', 10000)
  for (let i = 0; i < 50 && (await thumbs())[1] === before[1]; i++) await sleep(100)
  const after = await thumbs()
  const drawn = await shelf(anna)
  report.check(
    'нажатие на картинку открывает рисование на ней; готовое встаёт на её же место, соседние не тронуты',
    base.width === 420 && base.height === 200 && same(drawn, PAIR) && after[0] === before[0] && after[1] !== before[1] && (await field(anna)) === 'Пометил красным',
    drawn.join(' | ')
  )

  // Правка своего сообщения: приложенное ждёт в стороне. Стрелка вверх при вложениях не работает, правят через меню
  await menuOf(anna, 'Сейчас пришлю')
  await anna.click('menu-edit')
  const aside = await anna.waitFor(`(${q('compose-target')} || { dataset: {} }).dataset.kind === 'edit' && !${q('attach-drafts')} && ${q('composer-input')}.dataset.value`, 'правка', 5000).catch(() => '')
  await anna.click('compose-target-cancel')
  const back = await standing(anna, PAIR)
  report.check('пока сообщение правят, вложения не видны, после правки они и набранный текст на месте', aside === 'Сейчас пришлю' && same(back, PAIR) && (await field(anna)) === 'Пометил красным', aside + ' / ' + back.join(' | '))

  // Ответ на сообщение достаётся первому
  await menuOf(anna, 'Пришли фото с объекта')
  await anna.click('menu-reply')
  await anna.waitFor(`(${q('compose-target')} || { dataset: {} }).dataset.kind === 'reply'`, 'ответ', 5000).catch(() => false)
  await anna.click('composer-send')
  const answered = await arrived(vera, PAIR)
  report.check(
    'ответ на сообщение и подпись — только у первого',
    same(answered.map((one) => one.what), PAIR) && answered[0].quote && answered[0].text === 'Пометил красным' && answered.slice(1).every((one) => !one.quote && one.text === ''),
    JSON.stringify(answered)
  )

  report.step('Вложения. 3. Предел, отказы и ничего не пропало')
  const names = Array.from({ length: 33 }, (_, i) => String(i + 1) + '.txt')
  await pick(anna, names.map((name) => put(name, 'файл ' + name)))
  const thirty = await standing(anna, names.slice(0, 30))
  const limit = await errorOf(anna)
  report.check('из тридцати трёх приложены первые тридцать, об остальных сказано', same(thirty, names.slice(0, 30)) && limit === 'За раз уходит не больше 30 вложений, лишние не приложены.', thirty.length + ' / ' + limit)
  const crowd = await anna.eval(`(() => {
    const [bar, feed] = [${q('attach-drafts')}, ${q('feed')}].map((el) => el.getBoundingClientRect())
    return { bar: Math.round(bar.height), feed: Math.round(feed.height) }
  })()`)
  report.check('тридцать вложений не вытесняют ленту: полоска прокручивается', crowd.bar < 260 && crowd.feed > 200, JSON.stringify(crowd))
  await anna.click('attach-clear')
  const cleared = await standing(anna, [])
  report.check('«Убрать все» убирает все', cleared.length === 0 && !(await anna.has('attach-drafts')) && (await anna.waitFor(`!!${q('voice-record')}`, 'микрофон', 5000).catch(() => false)) === true)

  await pick(anna, [put('Акт.txt', 'Акт'), put('Пустой.txt', ''), put('Счёт.txt', 'Счёт')])
  const good = await standing(anna, ['Акт.txt', 'Счёт.txt'])
  const refused = await errorIs(anna, 'Не приложено')
  report.check('пустой файл не приложен и назван, остальные приложены', same(good, ['Акт.txt', 'Счёт.txt']) && refused === 'Не приложено: Пустой.txt. Файл пустой.', good.join(' | ') + ' / ' + refused)
  await anna.click('attach-clear')
  await standing(anna, [])

  // Второй файл пропал с диска, пока его не отправили
  const REST = ['Б.txt', 'В.txt']
  const three = ['А.txt', 'Б.txt', 'В.txt'].map((name) => put(name, 'лист ' + name))
  await pick(anna, three)
  await standing(anna, ['А.txt', ...REST])
  fs.rmSync(three[1])
  await anna.type('composer-input', 'Три листа')
  await anna.click('composer-send')
  const stopped = await errorIs(anna, 'Ушло 1 из 3.')
  const rest = await standing(anna, REST)
  const onlyFirst = await arrived(vera, ['А.txt'])
  report.check(
    'второе не отправилось: первое ушло с подписью, второе и третье вернулись в полоску, сказано почему',
    stopped === 'Ушло 1 из 3. Файла «Б.txt» больше нет на прежнем месте: его перенесли или удалили' && same(rest, REST) && (await field(anna)) === '' && onlyFirst[0].text === 'Три листа',
    stopped + ' / ' + rest.join(' | ')
  )
  await anna.eval(`document.querySelectorAll('[data-testid="attach-remove"]')[0].click()`)
  const alone = await standing(anna, ['В.txt'])
  await anna.click('composer-send')
  const third = await arrived(vera, ['В.txt'])
  report.check('пропавший убран крестиком — последний уходит', same(alone, ['В.txt']) && third[0].what === 'В.txt', alone.join(' | '))

  // Отправили и сразу ушли в другой чат, а отправка не удалась
  const lost = ['Г.txt', 'Д.txt'].map((name) => put(name, 'лист ' + name))
  await pick(anna, lost)
  await standing(anna, ['Г.txt', 'Д.txt'])
  fs.rmSync(lost[0])
  await anna.type('composer-input', 'Последние листы')
  const other = encodeAddress(crypto.randomBytes(32))
  const { id: otherChat } = await ask(anna, 'chats.create', { address: other })
  await anna.waitFor(`!!document.querySelector('${chatItem(other)}')`, 'второй чат в списке')
  await anna.eval(`(() => { ${q('composer-send')}.click(); document.querySelector('${chatItem(other)}').click() })()`)
  await anna.waitFor(`(${q('chat')} || { dataset: {} }).dataset.chatId === '${otherChat}'`, 'второй чат', 10000).catch(() => false)
  await sleep(700)
  const elsewhere = { shelf: await shelf(anna), text: await field(anna), error: await errorOf(anna) }
  await anna.clickSel(chatItem(veraIs))
  const waited = await standing(anna, ['Г.txt', 'Д.txt'])
  const kindly = { text: await field(anna), error: await errorOf(anna) }
  report.check(
    'ушли в другой чат, а отправка не удалась: там пусто, а в этом чате ждут и вложения, и текст, и причина',
    elsewhere.shelf.length === 0 && elsewhere.text === '' && elsewhere.error === '' && same(waited, ['Г.txt', 'Д.txt']) && kindly.text === 'Последние листы' && kindly.error.startsWith('Файла «Г.txt» больше нет'),
    JSON.stringify(elsewhere) + ' / ' + waited.join(' | ') + ' / ' + JSON.stringify(kindly)
  )
  await anna.click('attach-clear')
  await anna.type('composer-input', '')

  // Отправили и сразу взялись править другое сообщение, а отправка не удалась. Правка начинается раньше, чем ядро
  // успеет ответить: ответ приходит отдельным событием, а здесь между нажатиями окно успевает только перерисоваться
  const sheet = put('Е.txt', 'лист Е')
  await pick(anna, [sheet])
  await standing(anna, ['Е.txt'])
  fs.rmSync(sheet)
  await anna.type('composer-input', 'Лист Е')
  await menuOf(anna, 'Сейчас пришлю')
  await anna.waitFor(`!!${q('menu-edit')}`, 'меню сообщения', 5000).catch(() => false)
  const cleaned = await anna.eval(`(async () => {
    ${q('composer-send')}.click()
    for (let i = 0; i < 20; i++) await null
    const text = ${q('composer-input')}.dataset.value
    ${q('menu-edit')}.click()
    return text
  })()`)
  const failed = await errorIs(anna, 'Файла «Е.txt» больше нет')
  const during = { shelf: await shelf(anna), text: await field(anna) }
  await anna.click('compose-target-cancel')
  const returned = await standing(anna, ['Е.txt'])
  report.check(
    'не ушло, пока правили другое сообщение: после правки вложение и текст снова в поле',
    cleaned === '' && failed !== '' && during.shelf.length === 0 && during.text === 'Сейчас пришлю' && same(returned, ['Е.txt']) && (await field(anna)) === 'Лист Е',
    JSON.stringify({ cleaned, failed, during, returned, text: await field(anna) })
  )
  await anna.click('picture-remove')
  await anna.type('composer-input', '')

  // Enter, пока большая картинка ещё готовится: текст без неё не уходит
  await anna.type('composer-input', 'Вид с крыши')
  const hasty = await anna.eval(`(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 3000
    canvas.height = 2000
    const ctx = canvas.getContext('2d')
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = 'hsl(' + ((i * 47) % 360) + ' 60% 50%)'
      ctx.fillRect((i * 271) % 3000, (i * 613) % 2000, 90, 70)
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    const data = new DataTransfer()
    data.items.add(new File([blob], 'image.png', { type: 'image/png' }))
    const input = ${q('composer-input')}
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    await new Promise((resolve) => setTimeout(resolve))
    const early = !!${q('composer-send')} && ${q('composer-send')}.disabled
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await new Promise((resolve) => setTimeout(resolve))
    return { early, text: input.dataset.value }
  })()`)
  await standing(anna, ['Картинка 2048×1365'])
  const stillThere = await field(anna)
  await anna.eval(`${q('composer-input')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`)
  const roof = await arrived(vera, ['Картинка 2048×1365'])
  report.check(
    'пока картинка готовится, Enter ничего не отправляет; готовая уходит вместе с текстом',
    hasty.early && hasty.text === 'Вид с крыши' && stillThere === 'Вид с крыши' && roof[0].text === 'Вид с крыши',
    JSON.stringify(hasty) + ' / ' + JSON.stringify(roof)
  )

  await vera.shot('11-x2-feed')
  await Promise.all([stop(anna), stop(vera)])
}

module.exports.NAMES = NAMES
