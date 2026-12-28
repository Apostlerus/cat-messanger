// То, что на телефоне такое же, как на компьютере: эмодзи и «аськины» смайлики, поиск в чате, кто прочитал и кто поставил
// реакцию, свои устройства, фон, звуки, прежние версии, рисование. Части 32–37 проверки на эмуляторе
// (scripts/androidtest.js)
const fs = require('fs')
const path = require('path')
const h = require('../test/helpers')
const { phone: fakePhone } = require('../test/fakephone')

const ok = (reply) => {
  if (!reply.ok) throw new Error(reply.error)
  return reply.result
}
// Сколько на экране того, что подходит
const seen = (kit, id) => kit.screen().filter((one) => one.id === id && kit.visible(one))

// Точки нужного цвета внутри рамки
function count({ width, data }, [left, top, right, bottom], fits) {
  let found = 0
  for (let y = Math.max(0, top); y < bottom; y++) {
    for (let x = Math.max(0, left); x < right; x++) {
      const at = (y * width + x) * 4
      if (fits(data[at], data[at + 1], data[at + 2])) found++
    }
  }
  return found
}
// Жёлтый: им нарисованы лица и у Fluent, и у колобков. В буквах, фоне и кнопках его нет
const YELLOW = (red, green, blue) => red > 225 && green > 165 && blue < 110

async function emoji(kit) {
  // Кусок отдельно: KOT_PIECES=flood
  if (process.env.KOT_PIECES === 'flood') return flood(kit)
  const { pc, feed, chat, screen, see, need, gone, tap, hold, type, key, back, keyboard, points, visible, middle, shell, check, shot, toPeer, toChats } = kit
  const last = async () => (await feed(chat.id)).at(-1)
  const came = async (text) => h.until(async () => { const one = await last(); return !one.mine && one.text === text }, 30000)
  // В точках вёрстки: у телефонов разное число точек на то же место
  const yellow = (node) => Math.round(count(points(), node.box, YELLOW) / kit.density() ** 2)
  const field = () => need('message-input')
  // Нижний из тех, что подошли: ждёт, пока такой появится
  const lowest = async (fits, what) => {
    let node
    await h.until(async () => (node = screen().filter((one) => visible(one) && fits(one)).at(-1)) !== undefined, 30000)
    if (node === undefined) throw new Error('На экране нет ' + what)
    return node
  }
  // Плитка панели: подпись у неё — сам смайлик, а у колобка — что он делает и код. Чего не видно — до того листают
  const face = async (what) => {
    for (let i = 0; i < 6; i++) {
      const node = screen().find((one) => one.id === 'emoji-item' && one.desc.endsWith(what) && visible(one))
      if (node !== undefined) {
        shell('input tap ' + middle(node).join(' '))
        return h.sleep(400)
      }
      const [left, top, right, bottom] = (await need('emoji-grid')).box
      const [x, low] = [Math.round((left + right) / 2), Math.min(bottom, kit.shown()[1]) - 60]
      shell(`input swipe ${x} ${low} ${x} ${Math.round(low - (low - top) * 0.6)} 500`)
      await h.sleep(700)
    }
    throw new Error('В панели нет ' + what)
  }

  // Лента: картинки вместо кодов, а текст прежний
  await toPeer()
  const WORDS = 'Ну что :) гуляем *WALL* 😺'
  await pc('msg.send', { id: chat.id, text: 'Ну что, гуляем' })
  await pc('msg.send', { id: chat.id, text: WORDS })
  await need({ id: 'message-text', text: WORDS }, 30000)
  await h.sleep(800)
  // Места — когда лента уже встала
  const plain = await need({ id: 'message-text', text: 'Ну что, гуляем' })
  const drawn = await need({ id: 'message-text', text: WORDS })
  shot('90-лента')
  check('в ленте на месте «:)» и «*WALL*» картинки, а сам текст прежний', yellow(plain) === 0 && yellow(drawn) > 80, yellow(plain) + ' и ' + yellow(drawn))
  const looks = new Set()
  for (let i = 0; i < 8; i++) looks.add(count(points(), drawn.box, YELLOW))
  check('колобки двигаются', looks.size > 1, [...looks].join())
  await pc('msg.send', { id: chat.id, text: ':)' })
  const lone = (one) => one.id === 'message-text' && one.text.trim().startsWith(':)')
  await lowest(lone, 'сообщения из одного смайлика')
  await h.sleep(600)
  const big = await lowest(lone, 'сообщения из одного смайлика')
  check('сообщение из одного смайлика крупное', big.box[3] - big.box[1] > 1.3 * (drawn.box[3] - drawn.box[1]), JSON.stringify([big.box, drawn.box]))

  // Панель: смайлик встаёт к курсору, код отделяется пробелами и стирается целиком. Поле занимает всё место до кнопок
  const wide = async () => Math.abs((await field()).box[2] - (await need('attach-button')).box[0]) < 4
  check('поле во всю ширину', await wide(), JSON.stringify((await field()).box))
  await tap('stickers-button')
  await need('emoji-grid')
  await h.sleep(700)
  shot('90-панель')
  await tap('message-input')
  check('нажатие на поле возвращает клавиатуру', (await gone('stickers', 5000)) && (await keyboard()))
  // С большой буквы: первую клавиатура иногда делает такой сама
  await type('message-input', 'One two')
  for (let i = 0; i < 3; i++) key('DPAD_LEFT')
  const above = (await field()).box[3]
  await tap('stickers-button')
  await need('emoji-grid')
  await h.sleep(600)
  check('панель на месте клавиатуры, поле ввода не сдвинулось', Math.abs((await field()).box[3] - above) < 4, above + ' и ' + (await field()).box[3])
  await tap('emoji-tab-faces')
  await face('😀')
  check('смайлик встал туда, где курсор', (await field()).text === 'One 😀two', (await field()).text)
  await tap('emoji-tab-icq')
  await h.sleep(900)
  shot('90-панель-колобки')
  await face('  :)')
  check('код встал отдельно от соседних слов', (await field()).text === 'One 😀 :) two', (await field()).text)
  await h.sleep(500)
  shot('90-поле')
  check('в поле оба картинками', yellow(await field()) > 120, yellow(await field()))
  check('с панелью вместо клавиатуры поле всё той же ширины', await wide(), JSON.stringify((await field()).box))
  await tap('emoji-erase')
  check('стирается он целиком, вместе со своим пробелом', (await field()).text === 'One 😀 two', (await field()).text)
  await tap('emoji-erase')
  await tap('emoji-erase')
  check('смайлик Юникода тоже', (await field()).text === 'One two', (await field()).text)
  await face('  *WALL*')
  await tap('send')
  check('на компьютер ушёл сам код', await came('One *WALL* two'), (await last()).text)
  check('поле пустое, панель открыта', (await see('emoji-grid', 2000)) !== null && !(await field()).text.includes('One'), (await field()).text)

  // Набрано руками
  await tap('message-input')
  await gone('stickers', 5000)
  await type('message-input', 'Hi ;)')
  await h.sleep(600)
  check('код, набранный руками, сразу картинка', yellow(await field()) > 40, yellow(await field()))
  shot('90-набрано')
  await type('message-input', 'x')
  await h.sleep(500)
  check('а приписанный к слову — снова знаки', (await field()).text === 'Hi ;)x' && yellow(await field()) === 0, (await field()).text + ' ' + yellow(await field()))
  key('DEL')
  await h.sleep(300)
  key('DEL')
  await h.sleep(500)
  check('стирание клавишей убирает код целиком', (await field()).text === 'Hi ', JSON.stringify((await field()).text))
  await type('message-input', ':D')
  await tap('send')
  check('набранное дошло', await came('Hi :D'), (await last()).text)

  // Ответ, цитата, правка, вопрос об удалении, список чатов
  await hold({ id: 'message-text', text: WORDS })
  await tap('menu-reply')
  await h.sleep(700)
  shot('90-ответ')
  await type('message-input', 'Ok :)')
  await tap('send')
  check('ответ дошёл', await came('Ok :)'), (await last()).text)
  await h.sleep(1200)
  shot('90-цитата')
  await hold({ id: 'message-text', text: 'Ok :)' })
  await tap('menu-edit')
  await h.sleep(800)
  check('в правке смайлик тоже картинкой', (await field()).text === 'Ok :)' && yellow(await field()) > 40, (await field()).text + ' ' + yellow(await field()))
  shot('90-правка')
  await tap('target-cancel')
  check('правку отменили — поле пустое', await h.until(async () => !(await field()).text.includes('Ok'), 5000), (await field()).text)
  if (await see('stickers', 300)) await back()
  await toChats()
  const row = await need({ text: 'Ok :)' })
  await h.sleep(600)
  check('и в списке чатов', yellow(row) > 12, yellow(row))
  shot('90-список')

  await flood(kit)
}

// Прислать могут что угодно, и тысячи смайликов подряд тоже. Насколько телефон ими занят, меряем обычным текстом той же
// длины: его Android тоже раскладывает заметное время
async function flood({ pc, feed, chat, screen, visible, see, gone, tap, type, back, lower, check, shot, toPeer, toChats, shell, pid }) {
  await toPeer()
  await h.sleep(1500)
  const cost = async (text) => {
    const before = busy({ shell, pid })
    const { pos } = (await feed(chat.id)).at(-1)
    await pc('msg.send', { id: chat.id, text })
    // Пока Kot работает, на экран не смотрим: uiautomator просит у него весь текст заново, и со ссылками это дороже самого показа
    let now = busy({ shell, pid })
    await h.sleep(2000)
    await h.until(async () => {
      const last = now
      await h.sleep(1000)
      now = busy({ shell, pid })
      return now.every((ms, index) => ms - last[index] < 100)
    }, 30000)
    const spent = now.map((ms, index) => ms - before[index])
    const shown = await h.until(() => screen().some((one) => one.id === 'message-text' && visible(one) && one.text.startsWith(text.slice(0, 20))), 10000)
    return { shown, spent, pos: (await feed(chat.id)).find((one) => one.pos > pos && one.text === text).pos }
  }
  const usual = await cost('A plain long text. '.repeat(852).trim())
  // Сами знаки Android раскладывает раз в пять дольше букв, тут уже ничего не сделать. Без предела в 200 картинок и 200 ссылок
  // такие сообщения не показывались и через полминуты
  const quick = (what, spent) => check(what, spent.every((ms, index) => ms < 5 * usual.spent[index] + 2000), spent.join(' и ') + ' мс, а обычным текстом той же длины ' + usual.spent.join(' и ') + ' мс')
  const bearable = async (what, text, name) => {
    const one = await cost(text)
    shot(name)
    check(what + ' видно', usual.shown && one.shown)
    quick('и телефон занят им недолго', one.spent)
    return one
  }
  // Поиск по двум буквам нашёл бы в нём тысячи мест
  await tap('chat-find-open')
  const still = busy({ shell, pid })
  await type('chat-find-input', 'a t')
  check('поиск по двум буквам находит длинный текст', (await see({ id: 'chat-find-count', text: '1 из ' }, 20000)) !== null)
  await h.sleep(3000)
  quick('и телефон занят подсветкой недолго', busy({ shell, pid }).map((now, index) => now - still[index]))
  shot('90-тысячи-найденных')
  await lower()
  await back()
  await gone('chat-find', 10000)
  // Поиск увёл ленту к началу текста, а новое придёт в самый низ
  await toChats()
  await toPeer()
  await h.sleep(1000)
  const mixed = await bearable('сообщение из смайликов вперемешку со ссылками', 'ya.ru :) 😺 '.repeat(1360).trim(), '90-тысячи-со-ссылками')
  const many = await bearable('сообщение из тысяч смайликов', ':) 😺 '.repeat(2700).trim(), '90-тысячи')
  // Список чатов: в строке у него начало того же текста
  const before = busy({ shell, pid })
  await toChats()
  await h.sleep(2500)
  const list = busy({ shell, pid }).map((now, index) => now - before[index])
  check('в списке чатов он тоже не помеха', Math.max(...list) < 2500, list.join(' и ') + ' мс')
  for (const { pos } of [many, mixed, usual]) await pc('msg.remove', { id: chat.id, pos, scope: 'all' })
}

// Сколько миллисекунд работали главный поток Kot и поток, в котором живёт окно
function busy({ shell, pid }) {
  const main = pid()
  const took = { [main]: 0, mqt_v_js: 0 }
  for (const line of shell(`cat /proc/${main}/task/*/stat`, { quiet: true }).split('\n')) {
    const [, id, name, rest] = /^(\d+) \((.*)\) (.*)$/.exec(line.trim()) ?? []
    if (id === undefined) continue
    const key = id === main ? main : name
    if (key in took) took[key] += rest.split(' ').slice(11, 13).reduce((sum, ticks) => sum + Number(ticks) * 10, 0)
  }
  return Object.values(took)
}

// ---------------------------------------------------------------- 33. Поиск в чате, кто прочитал и кто поставил реакцию

async function finding(kit) {
  const { pc, feed, chat, address, bootstrap, need, see, gone, tap, hold, type, key, back, lower, reveal, roll, keyboard, shell, middle, check, shot, toPeer, toChats } = kit
  const inFeed = (text) => seen(kit, 'message-text').some((one) => one.text.includes(text))
  const comes = (text) => h.until(() => inFeed(text), 15000)
  const count = (text, ms = 10000) => see({ id: 'chat-find-count', exact: text }, ms)

  await toPeer()
  await pc('msg.send', { id: chat.id, text: 'The first MANUL was here' })
  for (let i = 1; i <= 24; i++) await pc('msg.send', { id: chat.id, text: 'Строка для длины ' + i })
  await pc('msg.send', { id: chat.id, text: 'The last manul' })
  await need({ id: 'message-text', text: 'The last manul' }, 30000)
  // Первую букву клавиатура может сделать большой
  await type('message-input', 'My draft')
  await lower()
  await tap('chat-find-open')
  check('поиск открылся, и в нём уже можно набирать', (await see('chat-find-input')) !== null && (await keyboard()))
  await type('chat-find-input', 'manul')
  check('найдены оба, на экране последнее', (await count('1 из 2')) !== null && (await comes('The last manul')))
  await h.sleep(600)
  shot('91-поиск')
  check('позже него ничего нет, раньше есть', !(await need('chat-find-newer')).enabled && (await need('chat-find-older')).enabled)
  await tap('chat-find-older')
  check('«Раньше» ведёт к первому, хоть оно и далеко', (await count('2 из 2')) !== null && (await comes('The first MANUL')))
  await h.sleep(600)
  shot('91-поиск-раньше')
  await pc('msg.send', { id: chat.id, text: 'Another manul' })
  check('пришло ещё одно: счёт вырос, а стоим на том же', (await count('3 из 3')) !== null && inFeed('The first MANUL'))
  await tap('chat-find-newer')
  check('«Позже» возвращает', (await count('2 из 3')) !== null && (await comes('The last manul')))
  await type('chat-find-input', 'zzz')
  check('ничего не нашлось — так и сказано', (await count('Ничего не нашлось')) !== null)
  await lower()
  await back()
  check('«Назад» закрывает поиск, а не чат', (await gone('chat-find', 5000)) && (await see('chat-header', 2000)) !== null)
  check('набранное до поиска на месте', (await need('message-input')).text === 'My draft', (await need('message-input')).text)
  await tap('send')
  check('и уходит как обычно', await h.until(async () => (await feed(chat.id)).some((one) => one.text === 'My draft'), 30000))

  // Группа: своё сообщение, его прочитали, ему поставили реакцию
  const group = await pc('groups.create', { title: 'Читатели', people: [address] })
  await toChats()
  await tap({ text: 'Читатели' }, 30000)
  await tap('group-invite-yes', 30000)
  await need('message-input', 60000)
  await type('message-input', 'Who reads')
  await tap('send')
  const theirs = async () => (await feed(group.id)).find((one) => one.text === 'Who reads')
  await h.until(async () => (await theirs()) !== undefined, 40000)
  await lower()
  const mine = { id: 'message-text', text: 'Who reads' }
  await h.sleep(1500)
  await hold(mine)
  const about = await see('menu-read', 5000)
  check('пока никто не прочитал, меню словами говорит, дошло ли', about !== null && about.text === 'Сообщение есть хотя бы у одного участника: до остальных оно дойдёт и без вас', about && about.text)
  shot('91-дошло')
  await back()
  const { pos } = await theirs()
  await pc('feed.seen', { id: group.id, pos })
  await pc('msg.react', { id: group.id, pos, cat: 'love', on: true })
  await need('reaction', 30000)
  await hold(mine)
  await tap({ id: 'menu-readers' })
  check('«Прочитали» показывает, кто и когда', (await see('readers', 5000)) !== null && (await see({ exact: 'Барсик' }, 5000)) !== null && seen(kit, 'who').length === 1 && (await see('readers-note', 500)) === null)
  await h.sleep(500)
  shot('91-прочитали')
  await back()
  await hold(mine)
  await tap('menu-reactors')
  check('«Реакции» — кто какую', (await see('reactors', 5000)) !== null && seen(kit, 'who').length === 1)
  await h.sleep(500)
  shot('91-реакции')
  await back()
  await hold('reaction')
  check('то же по долгому нажатию на саму реакцию', (await see('reactors', 5000)) !== null)
  await back()
  await pc('msg.send', { id: group.id, text: 'An answer', reply: (await theirs()).pos })
  await need('message-quote', 30000)
  await hold(mine)
  await tap('menu-keep')
  // Полоска уходит сама через шесть секунд, а экран медленного эмулятора читается по две
  const open = await see('kept-open', 8000)
  if (open !== null) shell('input tap ' + middle(open).join(' '))
  check('положили в «Сохранённые»: об этом сказано, и туда можно перейти', open !== null)
  check('там видно, из какого оно чата', (await see({ id: 'message-from', text: 'Вы, группа «Читатели» · ' }, 15000)) !== null)
  await h.sleep(500)
  shot('91-откуда')

  // Ключ чата сменили, а у собеседника нового ещё нет: Мурка вошла в чат и выключила Kot
  const murka = fakePhone(h.tmpRoot('android-key'), { bootstrap, deviceName: 'Мурка' })
  await murka.host.start()
  ok(await murka.ask('setup', 'create'))
  ok(await murka.ask('request', 'profile.rename', { name: 'Мурка' }))
  const pair = ok(await murka.ask('request', 'chats.create', { address }))
  const invite = ok(await murka.ask('request', 'chats.invite', { id: pair.id }))
  await toChats()
  await tap('add-button')
  await tap('join-button')
  await type('join-invite', invite)
  await tap('join-submit')
  await need('message-input', 60000)
  await h.until(async () => ok(await murka.ask('request', 'chats.list')).some((one) => one.id === pair.id && one.peerJoined), 60000)
  await h.sleep(1500)
  await murka.host.close()
  await lower()
  await tap('chat-header')
  check('в сведениях сказано, что имя ничего не доказывает', (await see('peer-address', 10000)) !== null && (await roll({ text: 'Имя ничего не доказывает' }, 4)) !== null)
  await reveal('chat-key-change')
  check('смена ключа сначала спрашивает', (await see('chat-key-sheet', 5000)) !== null && (await see({ id: 'chat-key-question', text: 'Собеседник получит новый ключ сам' }, 1000)) !== null)
  await h.sleep(400)
  shot('91-ключ')
  await tap('chat-key-confirm')
  await gone('chat-key-sheet', 10000)
  await back()
  check('собеседник не в сети: в чате сказано, почему сообщения ждут', (await see('key-notice', 15000)) !== null && (await see({ text: 'а собеседник нового ещё не получил' }, 3000)) !== null)
  shot('91-ключ-ждёт')
  await toChats()
}

// ---------------------------------------------------------------- 34. Свои устройства

async function devices(kit) {
  const { APP, chat, feed, bootstrap, configure, open, shell, screen, visible, need, see, gone, tap, type, key, back, lower, pick, reveal, scroll, check, shot, toPeer, toChats } = kit
  const rows = () => seen(kit, 'device').length
  const tablet = fakePhone(h.tmpRoot('android-tablet'), { bootstrap, deviceName: 'Планшет' })
  const laptop = fakePhone(h.tmpRoot('android-laptop'), { bootstrap, deviceName: 'Ноутбук' })
  const toDevices = async () => {
    await toChats()
    await tap('settings-button')
    await pick('open-devices')
    await need('device', 20000)
  }
  let closed = false
  try {
    for (const one of [tablet, laptop]) await one.host.start()
    await toDevices()
    check('устройство одно, и отозвать само себя оно не предлагает', rows() === 1 && (await see('device-revoke', 500)) === null)
    const name = (await need('device-name')).text
    await tap('device-rename')
    await tap('device-rename-input')
    key('MOVE_END')
    shell("input text '%s2'")
    await h.sleep(300)
    await lower()
    await reveal('device-rename-submit')
    check('имя устройства меняется здесь же', (await see({ id: 'device-name', exact: name + ' 2' }, 10000)) !== null)

    // Планшет подключается через телефон, ноутбук — через планшет
    const join = async (one, attest) => {
      const { request } = ok(await one.ask('setup', 'pair'))
      ok(await one.ask('setup', 'finish', { response: await attest(request) }))
    }
    await join(tablet, async (request) => {
      await reveal('device-add')
      await type('attest-request', request)
      await lower()
      await reveal('attest-submit')
      return (await need('attest-response', 30000)).text
    })
    await scroll(true)
    check('планшет появился в списке', (await see({ id: 'device-name', exact: 'Планшет' }, 60000)) !== null)
    await join(laptop, async (request) => ok(await tablet.ask('request', 'devices.attest', { request })))
    const known = async (one) => ok(await one.ask('request', 'devices.list')).devices
    check('на другом устройстве имя телефона тоже новое', await h.until(async () => (await known(laptop)).some((one) => one.name === name + ' 2'), 60000))
    await h.until(async () => (await known(laptop)).length === 3, 60000)
    // Все должны быть в чате с Барсиком: иначе отзывать оттуда нечего
    await h.until(async () => ok(await laptop.ask('request', 'chats.list')).some((one) => one.state === 'ready' && one.peer !== null), 60000)
    await h.sleep(1500)
    shot('92-устройства')

    // Давно молчат: порог для проверки — несколько секунд
    for (const one of [tablet, laptop]) await one.host.close()
    closed = true
    configure({ bootstrap, tone: 440, silentAfter: 8000 })
    await h.sleep(9000)
    shell('am force-stop ' + APP)
    open()
    const reminder = await see('reminder', 60000)
    check('над списком чатов — кто давно не в сети', reminder !== null && screen().some((one) => visible(one) && one.text.startsWith('Давно не в сети: ') && one.text.includes('«Планшет»')), JSON.stringify(screen().filter((one) => one.text.includes('Давно')).map((one) => one.text)))
    shot('92-молчат')
    await tap('reminder-open')
    check('кнопка ведёт к устройствам, у молчащего написано, что делать', (await see('device-silent', 20000)) !== null)
    await h.sleep(500)
    shot('92-молчат-список')

    // На карточке устройства — то, что подошло; листая вниз, пока не покажется. На маленьком экране карточка одна
    const onCard = async (title, fits) => {
      await scroll(true)
      for (let i = 0; i < 10; i++) {
        const nodes = screen().filter(visible)
        const top = nodes.find((one) => one.id === 'device-name' && one.text === title)
        const next = top === undefined ? undefined : nodes.find((one) => one.id === 'device-name' && one.box[1] > top.box[1])
        const found = top === undefined ? undefined : nodes.find((one) => fits(one) && one.box[1] >= top.box[1] && (next === undefined || one.box[1] < next.box[1]))
        if (found !== undefined) return found
        const [width, height] = kit.shown()
        shell(`input swipe ${width / 2} ${Math.round(height * 0.7)} ${width / 2} ${Math.round(height * 0.5)} 400`)
        await h.sleep(600)
      }
      return null
    }
    // Отозвать планшет: через него подключён ноутбук, и он свой
    shell('input tap ' + kit.middle(await onCard('Планшет', (one) => one.id === 'device-revoke')).join(' '))
    check('отзыв спрашивает и называет подключённых через него', (await see('revoke-question', 5000)) !== null && (await see({ id: 'revoke-connected' }, 1000)) !== null && (await see({ text: 'Ноутбук' }, 1000)) !== null)
    await h.sleep(400)
    shot('92-отзыв')
    check('пока ноутбук не отмечен, отзовутся оба', (await see({ id: 'device-revoke-confirm', text: '' }, 1000)) !== null && (await see({ exact: 'Отозвать 2 устройства' }, 1000)) !== null, JSON.stringify(screen().filter((one) => one.text.startsWith('Отозвать')).map((one) => one.text)))
    await tap('revoke-own')
    check('отметили своим — только планшет', (await see({ exact: 'Отозвать' }, 3000)) !== null && !screen().some((one) => one.text.startsWith('Отозвать 2')))
    await tap('device-revoke-confirm')
    check('панель закрылась', await gone('revoke-sheet', 20000))
    const revoked = await h.until(async () => (await onCard('Планшет', (one) => one.text === 'отозвано')) !== null, 60000)
    check('планшет отозван везде', revoked, JSON.stringify(screen().filter((one) => /отоз|отзыв/.test(one.text)).map((one) => one.text)))
    await h.sleep(500)
    shot('92-отозвано')
    check('ещё раз отозвать его не предлагают, а ноутбук остался своим', (await onCard('Планшет', (one) => one.id === 'device-revoke')) === null && (await onCard('Ноутбук', (one) => one.id === 'device-revoke')) !== null)
    await toPeer()
    await type('message-input', 'After revoke')
    await tap('send')
    check('чат с тем же собеседником работает дальше', await h.until(async () => (await feed(chat.id)).some((one) => one.text === 'After revoke'), 60000))
  } finally {
    if (!closed) for (const one of [tablet, laptop]) await one.host.close().catch(() => {})
    configure({ bootstrap, tone: 440 })
  }
  await back()
  await toChats()
}

// ---------------------------------------------------------------- 35. Фон чата, звуки, что нового

// Картинка одного цвета
function plainPng(png, [width, height], color) {
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) row.set(color, 1 + x * 3)
  row[0] = 0
  return png(width, height, 2, new Array(height).fill(row))
}
const near = (color, wanted, by = 12) => color.every((value, i) => Math.abs(value - wanted[i]) <= by)

async function looks(kit) {
  const { APP, pc, chat, shell, need, see, gone, tap, key, back, pick, reveal, scroll, check, shot, toPeer, toChats, pixel, png, put, choosePhoto, inGallery, adb } = kit
  const toLook = async () => {
    await toChats()
    await tap('settings-button')
    await pick('open-look')
    await need('look')
  }
  // Цвет фона в чате: у левого края ленты пузырей и дат нет
  const papers = async () => {
    await toPeer()
    await h.sleep(900)
    const [, top, , bottom] = (await need('feed')).box
    return [0.04, 0.96].map((part) => pixel([3, Math.round(top + (bottom - top) * part)]))
  }
  const [plainTop, plainBottom] = await papers()

  await toLook()
  await reveal('wallpaper-sea')
  check('фон выбран, и образец отмечен', await h.until(() => seen(kit, 'wallpaper-sea').some((one) => one.checked), 5000))
  await h.sleep(300)
  shot('93-фоны')
  const [seaTop, seaBottom] = await papers()
  shot('93-море')
  check('в чате он сразу другой', !near(seaTop, plainTop) && !near(seaBottom, plainBottom) && !near(seaTop, seaBottom), JSON.stringify([plainTop, seaTop, seaBottom]))
  // Тема — своя, Kot: на эмуляторе с Android 10 системную не сменить, она там заперта
  const theme = async (title) => {
    await toLook()
    await tap('theme-' + title)
    await h.sleep(800)
  }
  await theme('dark')
  const [darkTop] = await papers()
  shot('93-море-тёмное')
  check('в тёмной теме у него свои цвета', Math.max(...darkTop) < 90, darkTop.join())
  await theme('system')

  // Своя картинка: ставится, меняется, прежняя с телефона уходит
  shell('rm -rf /storage/emulated/0/Pictures/* /storage/emulated/0/DCIM/Camera/*')
  put(plainPng(png, [1500, 2600], [32, 80, 208]), 'Pictures/kot-blue.png')
  const files = () => shell(`run-as ${APP} ls files/wallpaper 2>/dev/null`, { quiet: true }).split(/\s+/).filter((name) => name !== '')
  await toLook()
  await reveal('wallpaper-pick')
  await choosePhoto('kot-blue')
  check('своя картинка из галереи', await h.until(() => seen(kit, 'wallpaper-custom').some((one) => one.checked), 20000))
  const first = files()
  await h.sleep(500)
  shot('93-своя')
  const [ownTop, ownBottom] = await papers()
  shot('93-своя-в-чате')
  check('в чате она на весь экран, чуть приглушённая', near(ownTop, ownBottom, 4) && ownTop[2] > ownTop[0] + 60, JSON.stringify([ownTop, ownBottom]))
  const field = await need('message-input')
  await tap('message-input')
  await kit.keyboard()
  await h.sleep(700)
  shot('93-своя-клавиатура')
  check('клавиатура картинку не двигает', near(pixel([3, (await need('feed')).box[1] + 20]), ownTop, 4) && field !== null)
  await back()
  await toLook()
  await reveal('wallpaper-pick')
  await choosePhoto('kot-blue')
  check('выбрали другую — прежней на телефоне больше нет', await h.until(() => files().length === 1 && files()[0] !== first[0], 20000), JSON.stringify([first, files()]))
  // Kot убили и открыли: фон на месте
  await reveal('wallpaper-custom')
  shell('am force-stop ' + APP)
  kit.open()
  await need('chats', 60000)
  const [againTop] = await papers()
  check('после нового запуска фон тот же', near(againTop, ownTop, 4), JSON.stringify([againTop, ownTop]))
  await toLook()
  await reveal('wallpaper-theme')
  check('вернули фон темы', near((await papers())[0], plainTop))

  // Звуки. У Android звук принадлежит каналу уведомлений, и у готового канала его не сменить. Удалённые каналы он помнит
  // и тоже показывает
  const channels = () => [...shell('dumpsys notification --noredact | grep "mId=.messages"', { quiet: true }).matchAll(/mId='(messages[^']*)'.*?mSound=([^,]*).*?mDeleted=(\w+)/g)].filter((one) => one[3] === 'false').map(([, id, sound]) => id + ' ' + sound)
  const toSounds = async () => {
    await toChats()
    await tap('settings-button')
    await pick('open-sounds')
    await need('sounds')
  }
  await toSounds()
  check('пока не выбирали, звук — как в телефоне', (await see({ id: 'sound-message', text: '' }, 1000)) !== null && seen(kit, 'sounds').length === 1)
  shot('94-звуки')
  await tap('sound-message')
  await need('sound-sheet')
  await h.sleep(400)
  shot('94-выбор')
  await tap('tune-meow')
  check('выбранный сразу отмечен', await h.until(() => seen(kit, 'tune-meow').some((one) => one.selected), 5000))
  await tap('sound-done')
  await gone('sound-sheet', 5000)
  check('канал уведомлений теперь со своим звуком, прежнего нет', channels().every((one) => one === 'messages.meow android.resource://' + APP + '/raw/kot_message_meow') && channels().length > 0, JSON.stringify(channels()))
  const rings = async (text, channel) => {
    key('HOME')
    await h.sleep(1500)
    await pc('msg.send', { id: chat.id, text })
    const there = await h.until(() => shell('dumpsys notification --noredact').split('NotificationRecord(').slice(1).some((part) => part.includes('pkg=' + APP) && part.includes(text) && new RegExp("channel=\\S*" + channel.replace('.', '\\.') + "[\\s,']").test(part)), 40000)
    kit.open()
    await need('sounds', 20000)
    return there
  }
  check('уведомление приходит уже в него', await rings('Мяу ли это', 'messages.meow'))
  await tap('sound-message')
  await tap('tune-none')
  await tap('sound-done')
  check('без звука — тоже свой канал', channels().join() === 'messages.none null', JSON.stringify(channels()))
  await tap('sound-message')
  await tap('tune-usual')
  await tap('sound-done')
  check('вернули как в телефоне', channels().length === 1 && /^messages (?!null)/.test(channels()[0]), JSON.stringify(channels()))
  for (const kind of ['call', 'video', 'outgoing']) {
    await tap('sound-' + kind)
    await need('sound-sheet')
    check('у гудков звука «как в телефоне» нет, у звонков есть: ' + kind, ((await see('tune-usual', 500)) === null) === (kind === 'outgoing'))
    await back()
    await gone('sound-sheet', 5000)
  }

  // Что нового
  await toChats()
  await tap('settings-button')
  await pick('open-update')
  check('что нового в этой версии', (await see('update-notes', 10000)) !== null)
  await h.sleep(400)
  shot('95-обновление')
  // Кнопка под списком нового, а он бывает и на несколько экранов
  for (let i = 0; i < 12 && (await see('update-older', 500)) === null; i++) await scroll()
  await pick('update-older')
  // Первой в прежних — предпоследняя: последняя вся на экране до этого
  const before = [...fs.readFileSync(path.join(__dirname, '..', 'docs', 'release-notes.md'), 'utf8').matchAll(/^### (\d+\.\d+\.\d+)/gm)][1][1]
  check('и в прежних', (await see('news', 10000)) !== null && (await see({ text: before }, 5000)) !== null, before)
  await h.sleep(400)
  shot('95-прежние')
  await scroll()
  shot('95-прежние-ниже')
  await back()
  await back()
  await toChats()
}

// ---------------------------------------------------------------- 36. Рисование и картинка в буфере обмена

const RED = [229, 57, 53]
const BLUE = [30, 91, 216]
const YELLOW_INK = [253, 216, 53]
const WHITE = [255, 255, 255]

async function drawing(kit) {
  const { pc, feed, chat, root, shell, need, see, gone, tap, hold, key, back, lower, turn, check, shot, toPeer, toChats, pixel, png, media, keyboard } = kit
  const last = async () => (await feed(chat.id)).at(-1)
  const after = async (before) => {
    let one
    await h.until(async () => (one = await last()).pos > before && !one.mine && (one.image === null || one.image.state === 'ready'), 60000)
    return one
  }
  // Что в картинке, пришедшей на компьютер: размер и цвета углов
  const look = async (one) => {
    const file = path.join(root, 'drawn-' + one.pos)
    fs.writeFileSync(file, Buffer.from((await pc('picture.read', { id: chat.id, pos: one.pos })).data, 'base64'))
    return media('picture', file)
  }
  // Место на листе долями от его ширины и высоты. Сам лист внутри отведённого ему места стоит по середине
  let ratio = 960 / 1280
  const box = async () => {
    const [left, top, right, bottom] = (await need('draw-sheet')).box
    const width = Math.min(right - left, (bottom - top) * ratio)
    const height = width / ratio
    return [(left + right - width) / 2, (top + bottom - height) / 2, (left + right + width) / 2, (top + bottom + height) / 2]
  }
  // Цвета на узком экране в строку не помещаются: она листается
  const swatch = async (id) => {
    if ((await see(id, 500)) === null) {
      const [, top, , bottom] = (await need('draw-color-e53935')).box
      const y = Math.round((top + bottom) / 2)
      shell(`input swipe ${Math.round(kit.shown()[0] * 0.8)} ${y} ${Math.round(kit.shown()[0] * 0.2)} ${y} 300`)
      await h.sleep(600)
    }
    await tap(id)
  }
  const at = ([left, top, right, bottom], x, y) => [Math.round(left + (right - left) * x), Math.round(top + (bottom - top) * y)]
  const stroke = async (from, to) => {
    const sheet = await box()
    shell('input swipe ' + [...at(sheet, ...from), ...at(sheet, ...to)].join(' ') + ' 350')
    await h.sleep(500)
  }
  const color = async (x, y) => pixel(at(await box(), x, y))

  await toPeer()
  const start = (await last()).pos
  await tap('attach-button')
  await tap('attach-draw')
  check('открылся чистый лист', (await see('draw-sheet', 10000)) !== null && !(await need('draw-done')).enabled)
  await h.sleep(700)
  await stroke([0.2, 0.35], [0.8, 0.35])
  check('линия под пальцем красная, от начала и до конца', near(await color(0.5, 0.35), RED) && near(await color(0.205, 0.35), RED) && near(await color(0.795, 0.35), RED), (await color(0.795, 0.35)).join())
  await swatch('draw-color-1e5bd8')
  await tap('draw-size-l')
  await stroke([0.5, 0.2], [0.5, 0.75])
  // Толстая кисть — 24 точки листа, средняя — 10: в девяти точках от середины линии синее только у толстой
  check('другой цвет и толще', near(await color(0.5, 0.6), BLUE) && near(await color(0.5 - 9 / 960, 0.6), BLUE), (await color(0.5 - 9 / 960, 0.6)).join())
  shot('96-рисунок')
  await tap('draw-undo')
  check('«Отменить» убирает последнюю', near(await color(0.5, 0.6), WHITE) && near(await color(0.5, 0.35), RED), (await color(0.5, 0.6)).join())
  await tap('draw-redo')
  check('«Вернуть» — возвращает', near(await color(0.5, 0.6), BLUE))
  await tap('draw-eraser')
  await stroke([0.3, 0.6], [0.7, 0.6])
  check('ластик стирает до листа', near(await color(0.5, 0.6), WHITE) && near(await color(0.5, 0.7), BLUE), (await color(0.5, 0.6)).join())
  await swatch('draw-more')
  await need('draw-shades')
  await h.sleep(300)
  shot('96-оттенки')
  await back()
  check('с нарисованным «Назад» спрашивает', (await see('draw-asking', 5000)) !== null)
  await h.sleep(300)
  shot('96-вопрос')
  await tap('draw-keep')
  if ((await see('draw-shades', 300)) !== null) await swatch('draw-more')
  await swatch('draw-color-fdd835')
  await tap('draw-fill')
  await h.sleep(400)
  check('заливка меняет лист, а линии целы', near(await color(0.1, 0.1), YELLOW_INK) && near(await color(0.5, 0.7), BLUE) && near(await color(0.5, 0.6), YELLOW_INK), (await color(0.1, 0.1)).join())
  shot('96-залит')
  await turn(1)
  await need('draw-sheet')
  await h.sleep(800)
  shot('96-на-боку')
  check('на боку рисунок тот же', near(await color(0.5, 0.35), RED, 60) || near(await color(0.5, 0.7), BLUE, 60), (await color(0.5, 0.35)).join())
  await turn(0)
  await need('draw-sheet')
  await h.sleep(800)
  await tap('draw-done')
  check('рисунок встал к отправке', (await gone('draw', 10000)) && (await see('attach-draw-on', 20000)) !== null)
  await h.sleep(500)
  shot('96-к-отправке')
  await tap('attach-draw-on')
  await need('draw-sheet')
  await h.sleep(1200)
  check('его можно дорисовать, заливки у картинки нет', near(await color(0.1, 0.1), YELLOW_INK) && (await see('draw-fill', 300)) === null, (await color(0.1, 0.1)).join())
  await stroke([0.2, 0.85], [0.8, 0.85])
  await tap('draw-done')
  await gone('draw', 10000)
  await need('attach-draw-on', 20000)
  await h.sleep(500)
  await tap('send')
  const sent = await after(start)
  check('ушёл один рисунок, картинкой', sent.image !== null && sent.image.mime === 'image/png' && sent.image.width === 960 && sent.image.height === 1280, JSON.stringify(sent.image))
  const first = await look(sent)
  check('на компьютере он такой же', first.width === 960 && first.height === 1280 && first.corners.every((one) => near(one, YELLOW_INK)), JSON.stringify(first.corners))
  await h.sleep(800)
  shot('96-отправлен')

  // Дорисовать на картинке из переписки: сама она остаётся как была
  await pc('picture.send', { id: chat.id, data: plainPng(png, [400, 300], BLUE).toString('base64'), mime: 'image/png', width: 400, height: 300, text: 'Основа' })
  await need({ id: 'message-picture', text: '' }, 30000)
  await need({ text: 'Основа' }, 30000)
  await h.sleep(1500)
  const base = await last()
  await hold({ id: 'message-text', text: 'Основа' })
  await tap('menu-draw')
  await need('draw-sheet', 20000)
  await h.sleep(1200)
  ratio = 400 / 300
  check('под рисунком — картинка сообщения', near(await color(0.5, 0.5), BLUE), (await color(0.5, 0.5)).join())
  await stroke([0.2, 0.5], [0.8, 0.5])
  shot('96-на-картинке')
  await tap('draw-done')
  await need('attach-draw-on', 20000)
  await tap('send')
  const over = await after(base.pos)
  check('дорисованная ушла новым сообщением, того же размера', over.image !== null && over.image.width === 400 && over.image.height === 300, JSON.stringify(over.image))

  // Скопировать картинку и вставить её в поле
  await hold({ id: 'message-text', text: 'Основа' })
  await tap('menu-copy-picture')
  // Новые Android показывают скопированное карточкой внизу слева, поверх поля ввода, и нажатие досталось бы ей
  await h.sleep(kit.apiLevel() >= 33 ? 8000 : 1500)
  await tap('message-input')
  await keyboard()
  key('PASTE')
  check('скопированная картинка вставляется в поле — и встаёт к отправке', (await see('attach-draw-on', 15000)) !== null && (await need('message-input')).text.indexOf('content:') === -1, (await need('message-input')).text)
  await h.sleep(500)
  shot('96-вставлена')
  await tap('send')
  const pasted = await after(over.pos)
  check('и уходит', pasted.image !== null && pasted.image.width === 400 && near((await look(pasted)).corners[0], BLUE), JSON.stringify(pasted.image))

  // Передумали: лист с рисунком выбрасывают только по второму слову
  await lower()
  await tap('attach-button')
  await tap('attach-draw')
  await need('draw-sheet')
  await h.sleep(600)
  ratio = 960 / 1280
  await stroke([0.2, 0.5], [0.8, 0.5])
  await tap('draw-close')
  await need('draw-asking')
  await h.sleep(700)
  await tap('draw-discard')
  check('выбросили — к отправке ничего не встало', (await gone('draw', 10000)) && (await see('attach-draw-on', 1500)) === null)
  await toChats()
}

// ---------------------------------------------------------------- 37. Они же крупным шрифтом и на боку

async function tight(kit) {
  const { pc, feed, chat, address, shell, need, see, gone, tap, hold, pick, reveal, roll, scroll, type, turn, back, lower, buttons, open, shown, middle, whole, tidy, check, shot, toPeer, toChats } = kit
  await toPeer()
  await pc('msg.send', { id: chat.id, text: 'Find me here' })
  // Группа, в которой моё сообщение прочитали и поставили ему реакцию
  const group = await pc('groups.create', { title: 'Читатели', people: [address] })
  await toChats()
  await tap({ text: 'Читатели' }, 30000)
  await tap('group-invite-yes', 30000)
  await need('message-input', 60000)
  await type('message-input', 'Who reads')
  await tap('send')
  let mine
  await h.until(async () => (mine = (await feed(group.id)).find((one) => one.text === 'Who reads')) !== undefined, 40000)
  await pc('feed.seen', { id: group.id, pos: mine.pos })
  await pc('msg.react', { id: group.id, pos: mine.pos, cat: 'love', on: true })
  await need('reaction', 30000)
  await lower()
  await toChats()

  // Все экраны подряд. Начинает и кончает списком чатов
  const tour = async (mark, place) => {
    // feed — на экране лента: в ней время стоит поверх текста нарочно
    const look = async (name, ids, feed = false) => {
      await h.sleep(700)
      if (!feed) tidy(name + ' ' + place)
      whole(name + ' ' + place, ids)
      shot('97-' + name.replaceAll(' ', '-') + '-' + mark)
    }
    const into = async (title) => {
      const row = await roll({ id: 'chat-title', exact: title })
      check('до чата «' + title + '» можно долистать ' + place, row !== null)
      shell('input tap ' + middle(row).join(' '))
      await need('chat')
      await h.sleep(500)
    }
    const settings = async (row) => {
      await tap('settings-button')
      await pick(row)
    }

    await into('Барсик')
    await tap('chat-find-open')
    await type('chat-find-input', 'find')
    await need({ id: 'chat-find-count', exact: '1 из 1' }, 10000)
    await lower()
    await look('поиск в чате', ['chat-find-close', 'chat-find-input', 'chat-find-count', 'chat-find-older', 'chat-find-newer'], true)
    await back()
    await gone('chat-find', 5000)
    await tap('attach-button')
    await pick('attach-draw')
    await need('draw-sheet')
    await look('рисование', ['draw-close', 'draw-undo', 'draw-redo', 'draw-done', 'draw-sheet', 'draw-brush', 'draw-eraser', 'draw-fill', 'draw-size-s', 'draw-size-l', 'draw-color-e53935'])
    await tap('draw-close')
    await gone('draw', 5000)
    await tap('chat-header')
    await pick('chat-key-change')
    await need('chat-key-question')
    await look('смена ключа', ['chat-key-question'])
    await back()
    await gone('chat-key-sheet', 5000)
    await toChats()

    await into('Читатели')
    await hold({ id: 'message-text', text: 'Who reads' })
    await pick('menu-readers')
    await need('who')
    await look('прочитали', ['who'])
    await back()
    await gone('readers', 5000)
    await hold('reaction')
    await need('who')
    await look('реакции', ['who'])
    await back()
    await toChats()

    await settings('open-look')
    await reveal('wallpaper-theme')
    await look('фоны', ['wallpaper-theme'])
    await toChats()
    await settings('open-sounds')
    await need('sounds')
    await look('звуки', ['back', 'sound-message'])
    await tap('sound-message')
    await need('sound-sheet')
    await look('выбор звука', ['tune-usual'])
    await pick('sound-done')
    await toChats()
    await settings('open-devices')
    await need('device', 20000)
    await look('устройства', ['back', 'device-name'])
    await reveal('device-rename')
    await need('device-rename-input')
    await look('имя устройства', ['device-rename-input'])
    await toChats()
    await settings('open-update')
    // Заметки о выпуске крупным шрифтом длинные: до прежних версий листать далеко
    for (let i = 0; i < 12 && (await see('update-older', 500)) === null; i++) await scroll()
    await pick('update-older')
    await need('news')
    await look('прежние версии', ['back'])
    await back()
    await toChats()
  }

  try {
    shell('settings put system font_scale 2.0')
    await h.sleep(3500)
    await need('chats', 30000)
    await h.sleep(1500)
    await tour('шрифт', 'крупным шрифтом')
  } finally {
    shell('settings put system font_scale 1.0')
    await h.sleep(3500)
  }
  const three = buttons(true)
  try {
    await h.sleep(3000)
    open()
    await need('chats', 30000)
    await turn(1)
    await tour('бок', 'на боку')
  } finally {
    shell('settings put system user_rotation 0')
    buttons(three)
    await h.sleep(3000)
  }
  open()
  check('всё вернули — Kot на месте', (await see('chats', 30000)) !== null && shown()[0] < shown()[1])
}

module.exports = { emoji, finding, devices, looks, drawing, tight }
