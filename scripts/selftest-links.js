// Самопроверка, проход 8: ссылки в сообщениях, их превью, набор стикеров, открытый из переписки, и свои гифки.
// Вызывается из scripts/selftest.js; отдельно — npm run selftest -- links
//
// Два экземпляра и местный сайт на этом же компьютере: по его журналу видно, кто и сколько раз на него ходил.
// Браузер самопроверка не открывает: главный процесс запоминает, какой адрес открыл бы.
const http = require('http')
const { sleep, blinkingGif } = require('../test/helpers')
const { pictureData } = require('./parity/core')

// l1 — Анна, l2 — Вера
const NAMES = ['l1', 'l2']

// Сайт: /cat — страница с картинкой, /moved ведёт на неё, /plain — без картинки
async function openSite() {
  const seen = []
  const picture = Buffer.from(pictureData(800, 420), 'base64')
  const server = http.createServer((req, res) => {
    seen.push({ path: req.url, agent: req.headers['user-agent'], cookie: req.headers.cookie ?? null, referer: req.headers.referer ?? null })
    if (req.url === '/moved') return res.writeHead(302, { location: '/cat' }).end()
    if (req.url === '/cat.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(picture)
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'who=anna' })
    const image = req.url === '/cat' ? '<meta property="og:image" content="/cat.png">' : ''
    res.end(`<html><head><title>x</title><meta property="og:title" content="Манул &amp; Ко${req.url}"><meta property="og:description" content="Спит в коробке">${image}</head><body></body></html>`)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { seen, server, url: 'http://127.0.0.1:' + server.address().port, asked: (path) => seen.filter((one) => one.path === path).length }
}

module.exports = async function linksPass({ report, launch, create, stop, q, chatItem }) {
  const site = await openSite()
  try {
    await pass({ report, launch, create, stop, q, chatItem, site })
  } finally {
    site.server.closeAllConnections()
    site.server.close()
  }
}

async function pass({ report, launch, create, stop, q, chatItem, site }) {
  report.step('Ссылки. 1. Превью у того, кто пишет')
  const open = async (id) => {
    const app = launch(id)
    const { address } = await create(app)
    await app.waitFor(`!!${q('menu-button')}`, 'окно открыто')
    return { app, address }
  }
  const [{ app: anna, address: annaIs }, { app: vera, address: veraIs }] = await Promise.all([open('l1'), open('l2')])
  const ask = (app, method, params) => app.eval(`window.bridge.request(${JSON.stringify(method)}, ${JSON.stringify(params)}).then((r) => { if (!r.ok) throw new Error(r.error); return r.result })`)
  const { invite } = await ask(anna, 'chats.create', { address: veraIs })
  await ask(vera, 'chats.join', { invite })
  for (const [app, peer] of [[anna, veraIs], [vera, annaIs]]) {
    await app.clickSel(chatItem(peer), 60000)
    await app.waitFor(`(${q('chat-state')} || { dataset: {} }).dataset.state === 'ready'`, 'чат готов', 60000)
  }
  // Сообщение, в тексте которого есть part: что в нём со ссылкой и превью
  const message = (app, part, more = 'true', timeout = 40000) =>
    app
      .waitFor(
        `(() => {
          const el = [...document.querySelectorAll('[data-testid="message"]')].find((one) => one.textContent.includes(${JSON.stringify(part)}))
          if (!el) return null
          const card = el.querySelector('[data-testid="message-preview"]')
          const img = card && card.querySelector('img')
          const m = { text: el.querySelector('[data-testid="message-text"]').textContent, link: (el.querySelector('[data-testid="message-link"]') || {}).textContent || null, card: card && card.textContent, picture: img && img.complete ? img.naturalWidth : 0 }
          return ${more} ? m : null
        })()`,
        'сообщение ' + part,
        timeout
      )
      .catch(() => null)
  const shown = (app, timeout = 15000) => app.waitFor(`(${q('link-preview')} || {}).textContent`, 'превью над полем', timeout).catch(() => null)

  await anna.type('composer-input', 'Смотри: ' + site.url + '/cat')
  const bar = await shown(anna)
  report.check('над полем ввода встало превью: заголовок и описание со страницы', bar !== null && bar.includes('Манул & Ко/cat') && bar.includes('Спит в коробке'), String(bar))
  report.check('страница и картинка загружены по разу', site.asked('/cat') === 1 && site.asked('/cat.png') === 1 && site.seen.length === 2, site.seen.map((one) => one.path).join(' '))
  report.check('сайт не узнал, что это Kot', site.seen.every(({ agent, cookie, referer }) => agent === 'Mozilla/5.0' && cookie === null && referer === null), JSON.stringify(site.seen[0]))
  await anna.shot('8-l1-draft')
  await anna.click('composer-send')
  const own = await message(anna, 'Смотри', 'm.picture > 0')
  report.check('у отправителя сообщение с карточкой, полоски над полем больше нет', own !== null && own.picture === 560 && !(await anna.has('link-preview')), JSON.stringify(own))

  report.step('Ссылки. 2. У получателя')
  const got = await message(vera, 'Смотри', 'm.picture > 0')
  report.check('дошли текст, ссылка и карточка с картинкой', got !== null && got.text === 'Смотри: ' + site.url + '/cat' && got.link === site.url + '/cat' && got.card.startsWith('127.0.0.1Манул & Ко/cat') && got.picture === 560, JSON.stringify(got))
  await sleep(1000)
  report.check('получатель на сайт не заходил', site.seen.length === 2, site.seen.map((one) => one.path).join(' '))
  await vera.shot('8-l2-card')
  await vera.click('message-link')
  await vera.click('message-preview')
  const opened = await vera.waitFor('true', 'нажатия').then(() => vera.command({ cmd: 'links' }))
  report.check('ссылка и карточка открывают страницу в браузере', opened.length === 2 && opened.every((url) => url === site.url + '/cat'), opened.join(' '))
  report.check('само окно никуда не перешло', (await vera.has('chat')) && site.seen.length === 2)
  const wild = []
  for (const url of ['file:///C:/Windows/System32/calc.exe', 'ms-settings:privacy', 'javascript:alert(1)', 'не адрес']) wild.push(await vera.eval(`window.bridge.links('open', { url: ${JSON.stringify(url)} })`))
  report.check('адрес другого вида главный процесс не открывает', wild.every((reply) => reply.ok === false) && (await vera.command({ cmd: 'links' })).length === 2, JSON.stringify(wild))

  report.step('Ссылки. 3. Без превью')
  await anna.type('composer-input', 'Вторая ' + site.url + '/plain')
  await shown(anna)
  await anna.click('link-preview-refuse')
  await sleep(1000)
  report.check('от превью отказались — полоска ушла и не вернулась', !(await anna.has('link-preview')))
  await anna.click('composer-send')
  const second = await message(vera, 'Вторая')
  report.check('сообщение ушло обычной ссылкой', second !== null && second.link === site.url + '/plain' && second.card === null, JSON.stringify(second))
  // Отправили сразу, превью ещё не нашлось; ссылка к тому же ведёт на другую страницу
  await anna.type('composer-input', 'Третья ' + site.url + '/moved')
  await anna.click('composer-send')
  const third = await message(vera, 'Третья', 'm.card')
  report.check('отправили, не дожидаясь: превью всё равно ушло, переадресация пройдена', third !== null && third.card.includes('Манул & Ко/cat') && site.asked('/moved') === 1, JSON.stringify(third))
  await anna.openMenu()
  await anna.click('settings-button')
  await anna.clickSel('[data-testid="settings-tab"][data-section="look"]')
  await anna.click('link-previews-switch')
  report.check('выключатель в «Оформлении» выключился', (await anna.eval(`${q('link-previews-switch')}.getAttribute('aria-checked')`)) === 'false')
  await anna.click('dialog-close')
  const before = site.seen.length
  await anna.type('composer-input', 'Четвёртая ' + site.url + '/off')
  await sleep(1500)
  await anna.click('composer-send')
  const fourth = await message(vera, 'Четвёртая')
  report.check('превью выключены — на сайт не ходит и отправитель', fourth !== null && fourth.card === null && site.seen.length === before, site.seen.map((one) => one.path).join(' '))

  report.step('Стикеры. Набор, открытый из переписки')
  await anna.click('emoji-button')
  await anna.clickSel('[data-testid="panel-section"][data-section="stickers"]')
  await anna.click('sticker-tab')
  await anna.clickSel('[data-testid="sticker-item"][data-sticker="hello"]')
  await vera.click('message-sticker')
  const set = await vera
    .waitFor(
      `(() => {
        const all = [...document.querySelectorAll('[data-testid="sticker-set-item"]')]
        const images = all.map((el) => el.querySelector('img'))
        if (all.length === 0 || !images.every((img) => img.complete)) return null
        return { set: ${q('sticker-set')}.dataset.set, count: all.length, loaded: images.every((img) => img.naturalWidth > 0) }
      })()`,
      'набор стикеров'
    )
    .catch(() => null)
  report.check('нажатие на стикер показало весь его набор', set !== null && set.set === 'manul' && set.count === 28 && set.loaded, JSON.stringify(set))
  await vera.shot('8-l2-sticker-set')
  await vera.clickSel('[data-testid="sticker-set-item"][data-sticker="hug"]')
  const hug = await anna.waitFor(`!!document.querySelector('[data-testid="message"][data-sticker="hug"]')`, 'стикер из набора').catch(() => false)
  report.check('выбранный из набора ушёл собеседнику, окно набора закрылось', hug === true && !(await vera.has('sticker-set')))

  report.step('Свои гифки')
  // Свой блок: имена проверки гифок не пересекаются с прежними
  {
    const gif = blinkingGif()
    const chatOf = (app) => app.eval(`${q('chat')}.dataset.chatId`)
    await ask(anna, 'picture.send', { id: await chatOf(anna), data: gif.toString('base64'), mime: 'image/gif', width: 64, height: 64, text: '' })
    const lastPicture = `[...document.querySelectorAll('[data-testid="message-picture"][data-mime="image/gif"][data-state="ready"]')].at(-1)`
    await vera.waitFor(`!!${lastPicture}`, 'гифка у Веры', 40000)
    await vera.eval(`${lastPicture}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }))`)
    await vera.waitFor(`!!${q('message-menu')}`, 'меню гифки')
    report.check('у гифки в меню есть «В гифки»', await vera.has('menu-keep-gif'))
    await vera.click('menu-keep-gif')
    await vera.click('gif-added-open')
    const ready = (n) => `document.querySelectorAll('[data-testid="gif-item"][data-ready="yes"]').length === ${n}`
    const inPanel = await vera.waitFor(ready(1), 'гифка в панели').catch(() => false)
    report.check('«Открыть гифки» открыло панель на своих гифках, гифка там', inPanel === true && (await vera.eval(`${q('emoji-panel')}.dataset.section`)) === 'gifs')
    await vera.shot('8-l2-gifs')
    const before = await ask(anna, 'feed.read', { id: await chatOf(anna), limit: 1, before: null }).then((page) => page.entries[0].pos)
    await vera.click('gif-item')
    const got = await anna
      .waitFor(
        `window.bridge.request('feed.read', { id: ${q('chat')}.dataset.chatId, limit: 1, before: null }).then((r) => { const e = r.result.entries[0]; return e.pos > ${before} && !e.mine && e.image !== null && e.image.mime === 'image/gif' && e.image.state === 'ready' ? e.pos : null })`,
        'гифка у Анны',
        40000
      )
      .catch(() => null)
    const same = got === null ? null : await ask(anna, 'picture.read', { id: await chatOf(anna), pos: got })
    report.check('нажатие отправило её: у Анны та же гифка', same !== null && same.data === gif.toString('base64'))
    report.check('панель после отправки закрылась', !(await vera.has('emoji-panel')))

    // Из файла: тот же файл не ложится, другой ложится первым
    const offer = (bytes) =>
      vera.eval(`(() => {
        const bytes = Uint8Array.from(atob(${JSON.stringify(bytes.toString('base64'))}), (ch) => ch.charCodeAt(0))
        const files = new DataTransfer()
        files.items.add(new File([bytes], 'kot.gif', { type: 'image/gif' }))
        const input = ${q('gif-file')}
        input.files = files.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })()`)
    await vera.click('emoji-button')
    await vera.waitFor(ready(1), 'панель на гифках')
    await offer(gif)
    const twice = await vera.waitFor(`(${q('gif-error')} || {}).textContent`, 'отказ').catch(() => '')
    report.check('тот же файл второй раз не ложится', /уже есть/.test(twice), twice)
    const first = await vera.eval(`${q('gif-item')}.dataset.own`)
    await offer(blinkingGif([30, 160, 60], [240, 200, 40]))
    const added = await vera.waitFor(ready(2), 'вторая гифка').catch(() => false)
    report.check('другой файл лёг первым', added === true && (await vera.eval(`${q('gif-item')}.dataset.own`)) !== first)

    // Убрать: вопрос — отдельное окно, и нажатие в нём панель не закрывает
    await vera.click('gif-remove')
    await vera.waitFor(`!!${q('gif-remove-question')}`, 'вопрос «убрать?»')
    await vera.eval(`${q('gif-remove-confirm')}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`)
    report.check('пока окно с вопросом открыто, панель на месте', await vera.has('emoji-panel'))
    await vera.shot('8-l2-gif-remove')
    await vera.click('gif-remove-confirm')
    const removed = await vera.waitFor(ready(1), 'одна гифка').catch(() => false)
    report.check('убранной в панели больше нет, панель открыта', removed === true && (await vera.eval(`${q('gif-item')}.dataset.own`)) === first && (await vera.has('emoji-panel')))
    await vera.click('emoji-button')
  }

  report.step('Свои стикеры')
  {
    const chatOf = (app) => app.eval(`${q('chat')}.dataset.chatId`)
    const tiles = (n) => `document.querySelectorAll('[data-testid="own-sticker-item"][data-ready="yes"]').length === ${n}`
    const openOwn = async (app) => {
      await app.click('emoji-button')
      await app.clickSel('[data-testid="panel-section"][data-section="stickers"]')
      await app.clickSel('[data-testid="sticker-tab"][data-set="own"]')
      await app.waitFor(`!!${q('own-sticker-grid')}`, 'вкладка «Мои»')
    }
    // Картинку для файла рисует само окно: круг на прозрачном или сплошной лист
    const offer = (app, { width, height, clear, name = 'kot.png', type = 'image/png' }) =>
      app.eval(`(async () => {
        const canvas = document.createElement('canvas')
        canvas.width = ${width}
        canvas.height = ${height}
        const context = canvas.getContext('2d')
        context.fillStyle = '#e8963c'
        if (${clear}) {
          context.arc(${width / 2}, ${height / 2}, ${Math.min(width, height) / 2.2}, 0, 7)
          context.fill()
        } else context.fillRect(0, 0, ${width}, ${height})
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        const files = new DataTransfer()
        files.items.add(new File([blob], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }))
        const input = ${q('own-sticker-file')}
        input.files = files.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })()`)
    await openOwn(anna)
    const hint = await anna.waitFor(`/Своих стикеров пока нет/.test(${q('own-sticker-title')}.textContent)`, 'подсказка').catch(() => false)
    report.check('пока своих нет, панель говорит, как их добавить', hint === true)
    await offer(anna, { width: 900, height: 600, clear: true })
    await anna.waitFor(tiles(1), 'первый стикер')
    const [cut] = await ask(anna, 'stickers.list', {})
    const cutPicture = await ask(anna, 'picture.read', { id: cut.chat, pos: cut.pos })
    report.check('прозрачный рисунок уменьшен до 512 и остался PNG', cut.width === 512 && cut.height === 341 && cutPicture.mime === 'image/png', JSON.stringify([cut.width, cut.height, cutPicture.mime]))
    const corner = await anna.eval(`(async () => {
      const image = new Image()
      image.src = 'data:image/png;base64,${cutPicture.data}'
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      return [context.getImageData(1, 1, 1, 1).data[3], context.getImageData(256, 170, 1, 1).data[3]]
    })()`)
    report.check('прозрачное в нём осталось прозрачным', corner[0] === 0 && corner[1] === 255, corner.join(' '))
    await offer(anna, { width: 300, height: 300, clear: false })
    await anna.waitFor(tiles(2), 'второй стикер')
    const [solid] = await ask(anna, 'stickers.list', {})
    const solidPicture = await ask(anna, 'picture.read', { id: solid.chat, pos: solid.pos })
    report.check('рисунок без прозрачного ушёл в JPEG, новый стоит первым', solidPicture.mime === 'image/jpeg' && solid.width === 300 && solid.id !== cut.id, solidPicture.mime)
    await offer(anna, { width: 20, height: 20, clear: false, name: 'kot.bmp', type: 'image/bmp' })
    const refused = await anna.waitFor(`(${q('own-sticker-error')} || {}).textContent`, 'отказ').catch(() => '')
    report.check('другой вид файла не подходит, и панель говорит, какие подходят', /PNG, WebP, JPEG и GIF/.test(refused), refused)
    await anna.shot('8-l2-own-stickers')

    // Отправить: у собеседника это стикер, без пузыря и без подписи
    await anna.clickSel(`[data-testid="own-sticker-item"][data-own="${cut.id}"]`)
    const shown = `[...document.querySelectorAll('[data-testid="message"][data-sticker="own"]')].at(-1)`
    const seen = await vera
      .waitFor(
        `(() => {
          const message = ${shown}
          const image = message && message.querySelector('[data-testid="message-sticker"] img')
          return image && image.complete ? { wide: image.naturalWidth, side: Math.round(image.getBoundingClientRect().width), text: message.querySelector('[data-testid="message-text"]') === null } : null
        })()`,
        'стикер у Веры',
        40000
      )
      .catch(() => null)
    report.check('у Веры это стикер: рисунок виден, подписи нет', seen !== null && seen.wide === 512 && seen.side === 176 && seen.text, JSON.stringify(seen))
    const preview = await vera.waitFor(`(() => { const text = document.querySelector('[data-testid="chat-item"][data-chat-id="' + ${q('chat')}.dataset.chatId + '"]').textContent; return text.includes('Стикер') ? text : null })()`, 'строка в списке').catch(() => '')
    report.check('в списке чатов — «Стикер», а не «Картинка» и не подпись', preview !== '' && !preview.includes('Свой стикер'), preview)

    // Взять к себе
    await vera.eval(`${shown}.querySelector('[data-testid="message-sticker"]').click()`)
    await vera.waitFor(`!!document.querySelector('[data-testid="take-sticker"] img')`, 'окошко стикера')
    await vera.shot('8-l2-take-sticker')
    await vera.click('take-sticker-add')
    await vera.waitFor(`!!${q('own-sticker-added')}`, 'строка «Стикер добавлен»')
    await vera.click('own-sticker-added-open')
    const taken = await vera.waitFor(tiles(1), 'стикер в своих').catch(() => false)
    report.check('«Открыть стикеры» открыло панель на своих, стикер там', taken === true && (await vera.eval(`${q('emoji-panel')}.dataset.set`)) === 'own')
    const [mine] = await ask(vera, 'stickers.list', {})
    report.check('картинка у Веры та же, байт в байт', (await ask(vera, 'picture.read', { id: mine.chat, pos: mine.pos })).data === cutPicture.data)
    await vera.click('own-sticker-item')
    await anna.waitFor(`(() => { const message = ${shown}; return !!message && message.dataset.mine === 'false' })()`, 'стикер у Анны', 40000)
    report.check('Вера отправила его в ответ, панель закрылась', !(await vera.has('emoji-panel')))

    // Стикер уже свой: по нажатию — все свои, он отмечен
    await anna.eval(`${shown}.querySelector('[data-testid="message-sticker"]').click()`)
    await anna.waitFor(`!!${q('own-stickers')} && ${tiles(2)}`, 'свои стикеры')
    report.check('стикер, который у Анны уже есть, открыл её стикеры и отмечен', (await anna.eval(`document.querySelector('[data-testid="own-sticker-item"][data-selected="yes"]').dataset.own`)) === cut.id)
    await anna.shot('8-l2-own-known')
    await anna.key('Escape')
    await anna.waitFor(`!${q('own-stickers')}`, 'окно закрылось')

    // Убрать: из панели он уходит, в переписке остаётся
    await openOwn(vera)
    await vera.waitFor(tiles(1), 'панель на своих')
    await vera.click('own-sticker-remove')
    await vera.waitFor(`!!${q('own-sticker-remove-question')}`, 'вопрос «убрать?»')
    await vera.click('own-sticker-remove-confirm')
    const gone = await vera.waitFor(tiles(0), 'пустая вкладка').catch(() => false)
    report.check('убранного в панели нет, а в переписке он остался', gone === true && (await vera.eval(`${shown}.querySelector('img').naturalWidth`)) === 512)
    await vera.click('emoji-button')
  }

  for (const app of [anna, vera]) await stop(app)
}
module.exports.NAMES = NAMES
