// Несколько фото и файлов сразу, «Поделиться» в Kot, картинка под пальцами и своя аватарка, вкладки чатов: части 26–30
// проверки на эмуляторе (scripts/androidtest.js). Чужие окна — галерея, обзор файлов, список программ — у каждой версии
// Android свои.
const fs = require('fs')
const path = require('path')
const h = require('../test/helpers')

// Картинка, по цвету точки которой видно, какое это её место: красный растёт слева направо, зелёный — сверху вниз
const MAP = [900, 1200]
function mapPng(png, [width, height] = MAP) {
  const rows = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3, 40)
    row[0] = 0
    for (let x = 0; x < width; x++) {
      row[1 + x * 3] = Math.round((x / (width - 1)) * 255)
      row[2 + x * 3] = Math.round((y / (height - 1)) * 255)
    }
    rows.push(row)
  }
  return png(width, height, 2, rows)
}
// Картинка одного цвета
function plainPng(png, [width, height], color) {
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) row.set(color, 1 + x * 3)
  row[0] = 0
  return png(width, height, 2, new Array(height).fill(row))
}
const PAINTS = {
  'kot-red': { size: [300, 200], color: [208, 32, 32] },
  'kot-green': { size: [320, 240], color: [32, 160, 64] },
  'kot-blue': { size: [400, 300], color: [32, 80, 208] }
}
const near = (color, wanted, by = 30) => color.every((value, i) => Math.abs(value - wanted[i]) < by)
// Имя файла у каждого запуска своё. Файлу под прежним именем Android 16 возвращает и прежний номер, а галерея по номеру
// показывает старую миниатюру
const paintFile = (name) => name + '-' + process.pid + '.png'
const paintOf = (color) => Object.keys(PAINTS).find((name) => near(color, PAINTS[name].color)) ?? String(color)

// Куски одной части. Друг от друга они не зависят, поэтому можно пройти только нужные: KOT_PIECES=many,lock
async function inPieces(pieces) {
  const wanted = process.env.KOT_PIECES ? process.env.KOT_PIECES.split(',') : null
  for (const [name, piece] of Object.entries(pieces)) if (wanted === null || wanted.includes(name)) await piece()
}

// Общее для частей: чужие окна и то, что пришло на компьютер
function outside(kit) {
  const { APP, shell, screen, see, need, either, tap, visible, middle, points, apiLevel, inGallery, pc, chat } = kit
  const press = (node) => shell('input tap ' + middle(node).join(' '))
  // Обзор файлов: первый держат, остальные нажимают
  const mark = async (names) => {
    for (const [i, name] of names.entries()) {
      const node = await inGallery([{ exact: name }])
      if (node === null) throw new Error('В «Файлах» не видно ' + name)
      const [x, y] = middle(node)
      shell(i === 0 ? `input swipe ${x} ${y} ${x} ${y} 800` : `input tap ${x} ${y}`)
      await h.sleep(700)
    }
  }
  return {
    press,
    // С телефона на компьютер: сообщения после before
    came: async (before, count, ms = 60000) => {
      let list = []
      await h.until(async () => {
        list = (await kit.feed(chat.id)).filter((one) => one.pos > before && !one.mine)
        return list.length >= count && list.every((one) => (one.image ?? one.file ?? { state: 'ready' }).state === 'ready')
      }, ms)
      return list
    },
    last: async () => (await kit.feed(chat.id)).at(-1).pos,
    bytes: async (pos) => Buffer.from((await pc('picture.read', { id: chat.id, pos })).data, 'base64'),
    // Временные копии выбранного в закрытой папке Kot
    copies: () => shell(`run-as ${APP} ls cache/picked 2>/dev/null`, { quiet: true }).split(/\s+/).filter((name) => name !== '').length,
    // Отметить в галерее несколько, в этом порядке. С Android 13 имён она не говорит: там узнаём по цвету
    photos: async (names) => {
      if (apiLevel() < 33) await mark(names.map(paintFile))
      else {
        // Плитки галерея показывает раньше самих снимков: пока те грузятся, цвета на них нет
        let found = []
        await h.until(async () => {
          await h.sleep(1500)
          const { width, data } = points()
          const tiles = screen().filter((one) => one.desc.includes(' taken on') && visible(one))
          found = names.map((name) =>
            tiles.find((one) => {
              const [x, y] = middle(one)
              const at = (y * width + x) * 4
              return paintOf([...data.subarray(at, at + 3)]) === name
            })
          )
          return !found.includes(undefined)
        }, 25000)
        if (found.includes(undefined)) throw new Error('В галерее нет ' + names[found.indexOf(undefined)])
        for (const tile of found) {
          press(tile)
          await h.sleep(600)
        }
      }
      press(screen().find((one) => /^(done|add.*|select|open)$/i.test(one.text) && visible(one)))
    },
    files: async (names) => {
      const place = await either([{ exact: names[0] }, { text: 'Show roots' }], 20000)
      if (place !== null && place.text !== names[0]) {
        press(place)
        await tap({ text: 'Downloads' })
      }
      await mark(names)
      press(await either([{ exact: 'SELECT' }, { exact: 'Select' }, { exact: 'OPEN' }, { exact: 'Open' }], 5000))
    },
    // Программа «Файлы», папка «Загрузки»: отметить и отдать Kot. names null — всё, что в папке folder; beside — что лежит
    // рядом с ней
    share: async (names, folder, beside) => {
      // Она помнит, что отметили и что было открыто в прошлый раз, поэтому каждый раз запускаем её заново
      shell('am force-stop com.google.android.documentsui; am force-stop com.android.documentsui')
      shell('am start -W -a android.intent.action.VIEW -t vnd.android.document/root -d content://com.android.providers.downloads.documents/root/downloads')
      await need({ text: 'More options' }, 20000)
      await h.sleep(1500)
      // Имя открытой папки стоит в заголовке, поэтому смотрим не на него, а ушло ли то, что лежало рядом с ней
      for (let i = 0; folder !== undefined && i < 3 && (await see({ exact: beside }, 3000)) !== null; i++) {
        await tap({ exact: folder }, 20000)
        await h.sleep(2000)
      }
      if (names === null) {
        await tap({ text: 'More options' }, 20000)
        await tap({ text: 'Select all' })
      } else await mark(names)
      await tap({ text: 'Share' })
    },
    // Отдать выбранное Kot: он в списке программ, который показала система. Пока список выезжает и догружается, нажатие
    // изредка теряется: не открылось — нажимаем ещё раз, как сделал бы человек. name — под каким именем снять список
    toKot: async (name) => {
      for (let i = 0; i < 3; i++) {
        const node = i === 0 ? await need({ exact: 'Kot' }, 20000) : await see({ exact: 'Kot' }, 3000)
        if (node === null) return false
        await h.sleep(800)
        if (i === 0 && name !== undefined) kit.shot(name)
        press(node)
        if ((await see('give', 10000)) !== null) return true
      }
      return false
    }
  }
}

// ---------------------------------------------------------------- 26. Несколько фото и файлов сразу

async function several(kit) {
  const { APP, shell, screen, see, need, gone, tap, hold, type, key, back, check, shot, notices, visible, middle, points, put, png, apiLevel, pc, chat, toPeer, toChats, covered } = kit
  const { came, last, copies, photos, files } = outside(kit)
  const { STORE } = kit
  const tiles = (id) => screen().filter((one) => one.id === id && visible(one)).sort((a, b) => a.box[0] - b.box[0])
  const paints = () => {
    const { width, data } = points()
    return tiles('attach-thumb').map((one) => {
      const [x, y] = middle(one)
      const at = (y * width + x) * 4
      return paintOf([...data.subarray(at, at + 3)])
    })
  }
  const attach = async (kind) => {
    await tap('attach-button')
    await tap('attach-' + kind)
  }
  // Сколько вложений стоит над полем ввода и готовы ли все
  const ready = (count) => h.until(() => tiles('attach-remove').length === count && screen().some((one) => one.id === 'attach-words' && !one.text.startsWith('Готовим')), 30000)

  shell(`rm -rf ${STORE}DCIM/Camera ${STORE}Download/*`)
  for (const [name, { size, color }] of Object.entries(PAINTS)) put(plainPng(png, size, color), 'DCIM/Camera/' + paintFile(name))
  const pdf = Buffer.alloc(70000, 'кот на даче ')
  const note = Buffer.from('Рыба в холодильнике\n')
  put(pdf, 'Download/2024.pdf')
  put(note, 'Download/Notes.txt')
  await toPeer()

  // Ответ и текст уходят с первым вложением. Отвечают на свежее сообщение: старые прежние части увели за край экрана
  await pc('msg.send', { id: chat.id, text: 'Пришли фото с дачи' })
  await need({ id: 'message-text', text: 'Пришли фото с дачи' }, 40000)
  await h.sleep(800)
  await hold({ id: 'message-text', text: 'Пришли фото с дачи' })
  await tap('menu-reply')
  await attach('gallery')
  await photos(['kot-blue', 'kot-red', 'kot-green'])
  check('выбрали три фото — все три стоят над полем ввода', await ready(3), JSON.stringify(screen().find((one) => one.id === 'attach-words')))
  const order = paints()
  if (apiLevel() >= 33) check('в том порядке, в каком их отмечали', order.join() === 'kot-blue,kot-red,kot-green', order.join())
  else check('это они и есть', [...order].sort().join() === 'kot-blue,kot-green,kot-red', order.join())
  shot('90-три-фото')
  shell('input tap ' + middle(tiles('attach-remove')[1]).join(' '))
  check('крестик убирает одно', (await ready(2)) && paints().join() === [order[0], order[2]].join(), paints().join())
  await attach('file')
  await files(['2024.pdf', 'Notes.txt'])
  check('к ним добавились два файла, под своими именами', (await ready(4)) && (await see({ exact: '2024.pdf' }, 1000)) !== null && (await see({ exact: 'Notes.txt' }, 1000)) !== null)
  check('подпись говорит, как всё это уйдёт', (await see({ id: 'attach-words', text: '4 вложения: каждое уйдёт своим сообщением' }, 1000)) !== null)
  await type('message-input', 'Weekend')
  shot('91-фото-и-файлы')
  check('с клавиатурой всё на экране', covered(['attach-words', 'attach-clear', 'send', 'message-input']).length === 0, covered(['attach-words', 'attach-clear', 'send', 'message-input']).join())
  let before = await last()
  await tap('send')
  let list = await came(before, 4)
  const about = list.map((one) => (one.image !== null ? one.image.width + '×' + one.image.height : one.file.name) + (one.text === '' ? '' : ' «' + one.text + '»') + (one.reply === null ? '' : ' ответ'))
  const [first, , third] = order.map((name) => PAINTS[name].size.join('×'))
  check('дошли четыре сообщения по порядку, текст и ответ — у первого', about.join() === [first + ' «Weekend» ответ', third, '2024.pdf', 'Notes.txt'].join(), about.join())
  const to = path.join(kit.root, '2024.pdf')
  await kit.computer.host.call('file.export', { id: chat.id, pos: list[2].pos, to })
  check('файл тот же, байт в байт', fs.readFileSync(to).equals(pdf))
  check('полоска ушла, поле пустое, временных копий не осталось', (await gone('attach-drafts', 5000)) && !(await need('message-input')).text.includes('Weekend') && (await h.until(() => copies() === 0, 5000)), copies())
  await h.sleep(1500)
  shot('92-ушли')

  // Передумали: крестик справа убирает всё, а уйти из чата — то же самое
  await attach('gallery')
  await photos(['kot-red', 'kot-green'])
  await ready(2)
  await tap('attach-clear')
  check('крестик справа убирает все', (await gone('attach-drafts', 5000)) && (await h.until(() => copies() === 0, 5000)), copies())
  await attach('gallery')
  await photos(['kot-red', 'kot-green'])
  await ready(2)
  const held = copies()
  await toChats()
  check('ушли из чата — выбранное забыто, копии стёрты', held === 2 && (await h.until(() => copies() === 0, 5000)), held + ', ' + copies())
  check('и никуда не ушло', (await came(list.at(-1).pos, 1, 3000)).length === 0)

  // Пачку прислали телефону, а он лежит: звонок один, и в уведомлении последнее
  key('HOME')
  await h.sleep(1500)
  shell('logcat -b events -c')
  const picture = plainPng(png, ...Object.values(PAINTS['kot-red'])).toString('base64')
  for (let i = 1; i <= 6; i++) await pc('picture.send', { id: chat.id, data: picture, mime: 'image/png', width: 300, height: 200, text: i === 6 ? 'Последнее' : '' })
  check('прислали шесть фото — уведомление одно, и говорит оно о последнем', await h.until(() => notices().some((one) => one.text === 'Последнее' && one.title.includes('Барсик')), 30000), JSON.stringify(notices()))
  await h.sleep(3000)
  // notification_alert: [ключ, вибрация, звук, лампочка, …]
  const alerts = shell('logcat -b events -d -s notification_alert', { quiet: true }).split('\n').filter((line) => line.includes(APP) && /,(1,\d|\d,1),/.test(line.split('|').pop()))
  check('а звонило оно один раз', alerts.length === 1, alerts.length + ': ' + alerts.join(' / '))
  kit.open()
  await need('chats', 30000)
}

// ---------------------------------------------------------------- 27. «Поделиться» в Kot

async function given(kit) {
  const { APP, STORE, shell, screen, see, need, gone, tap, type, key, back, check, shot, visible, put, scan, png, apiLevel, pc, chat, feed, toPeer, toChats, open, pick, lower, keyboard, configure, bootstrap } = kit
  const { came, last, copies, mark, share, toKot } = outside(kit)
  const LINK = 'https://kot.example/manul?a=1&b=2'
  // Так текстом делятся браузер и другие программы: заголовок страницы идёт темой
  const send = (text) => shell(`am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '${text}' --es android.intent.extra.SUBJECT 'Манул' -n ${APP}/.MainActivity`)
  const field = async () => (await need('message-input')).text
  const toBarsik = () => tap({ id: 'chat-title', exact: 'Барсик' })
  const clean = async () => {
    await tap('send')
    await h.until(async () => (await field()) === '' || (await field()) === 'Сообщение', 10000)
  }

  await inPieces({
    text: async () => {
      await toChats()
      const before = await last()
      send(LINK)
      check('поделились ссылкой — Kot спрашивает, кому', (await see('give', 20000)) !== null && (await see({ exact: LINK }, 2000)) !== null)
      check('и первыми предлагает «Сохранённые»', (await see('give-saved', 2000)) !== null)
      await h.sleep(800)
      shot('93-кому')
      await toBarsik()
      check('в чате она стоит в поле ввода', (await see('chat', 10000)) !== null && (await h.until(async () => (await field()) === LINK, 5000)), await field())
      check('а сама не ушла', (await came(before, 1, 2500)).length === 0)
      await clean()
      const [sent] = await came(before, 1)
      check('ушла, когда нажали «Отправить»', sent !== undefined && sent.text === LINK, JSON.stringify(sent && sent.text))

      // Чат открыт, и в нём уже что-то набрано
      await type('message-input', 'Look')
      send('Второй текст')
      await need('give', 20000)
      await toBarsik()
      check('набранное в открытом чате на месте, а текст встал после него', await h.until(async () => (await field()) === 'Look\nВторой текст', 8000), JSON.stringify(await field()))
      await clean()

      // Передумали: «Назад» возвращает туда, где были
      send('Третий текст')
      await need('give', 20000)
      await back()
      check('«Назад» — ничего не выбрано, чат прежний', (await see('message-input', 5000)) !== null && !(await field()).includes('Третий'), await field())
      await toChats()

      // Телефон медленный: чат открывается, текст ему уже дали, а поле ввода Android ещё строит
      configure({ bootstrap, tone: 440, deafField: 1500 })
      send('Четвёртый текст')
      await need('give', 20000)
      await toBarsik()
      check('поле ввода ещё строилось — текст встал в него следом', await h.until(async () => (await field()) === 'Четвёртый текст', 15000), await field())
      configure({ bootstrap, tone: 440 })
      await clean()
      await toChats()
    },
    files: async () => {
      // Файлы, несколько сразу: их отдаёт программа «Файлы»
      shell(`rm -rf ${STORE}Download/* ${STORE}DCIM/Camera`)
      const pdf = Buffer.alloc(70000, 'кот на даче ')
      put(pdf, 'Download/2024.pdf')
      put(plainPng(png, PAINTS['kot-red'].size, PAINTS['kot-red'].color), 'Download/kot-red.png')
      await share(['2024.pdf', 'kot-red.png'])
      check('Kot есть в списке программ, и говорит, сколько ему отдали', (await toKot('94-список-программ')) && (await see({ exact: '2 файла' }, 2000)) !== null)
      await toBarsik()
      check('оба стоят над полем ввода, картинка — картинкой', (await see({ id: 'attach-words', text: '2 вложения' }, 20000)) !== null && (await see({ exact: '2024.pdf' }, 1000)) !== null && screen().filter((one) => one.id === 'attach-thumb').length === 1)
      shot('95-отдали-два')
      const before = await last()
      await tap('send')
      const list = await came(before, 2)
      const names = list.map((one) => (one.image !== null ? one.image.width + '×' + one.image.height : one.file.name + ' ' + one.file.size))
      check('дошли оба, имя у файла своё', [...names].sort().join() === ['2024.pdf ' + pdf.length, '300×200'].join(), names.join())
      check('временных копий не осталось', await h.until(() => copies() === 0, 5000), copies())

      // Один файл отдают иначе, чем несколько. Кладём его себе
      await share(['2024.pdf'])
      await toKot()
      await tap('give-saved')
      check('«Сохранённые» открылись, файл ждёт отправки', (await see({ exact: '2024.pdf' }, 20000)) !== null && (await see('attach-draft', 2000)) !== null)
      await tap('send')
      check('файл лёг в «Сохранённые»', (await gone('attach-draft', 20000)) && (await see({ text: '2024.pdf' }, 10000)) !== null)
      await toChats()
    },
    many: async () => {
      // Больше, чем уходит за раз
      shell(`rm -rf ${STORE}Download/*; mkdir -p ${STORE}Download/Many; i=1; while [ $i -le 32 ]; do echo $i > ${STORE}Download/Many/$i.txt; i=$((i+1)); done`)
      put(Buffer.from('рядом с папкой'), 'Download/Beside.txt')
      scan('Download/Many')
      await h.sleep(3000)
      await share(null, 'Many', 'Beside.txt')
      check('отдали 32 файла: Kot берёт первые 30', (await toKot()) && (await see({ exact: '30 файлов' }, 2000)) !== null)
      await toBarsik()
      check('и говорит об этом', (await see({ id: 'attach-words', text: '30 вложений' }, 30000)) !== null && (await see({ text: 'За раз уходит не больше 30 вложений' }, 2000)) !== null)
      await h.sleep(500)
      shot('96-тридцать')
      await tap('attach-clear')
      await gone('attach-drafts', 5000)
      await toChats()
    },
    own: async () => {
      await toPeer()
      // Чужая программа могла бы подсунуть адрес собственного файла Kot: такие он не берёт
      shell(`am start -W -a android.intent.action.SEND -t image/png --eu android.intent.extra.STREAM file:///data/data/${APP}/files/test.json -n ${APP}/.MainActivity`)
      await h.sleep(2500)
      check('файл самого Kot по прямому адресу он не берёт', !screen().some((one) => one.id === 'give') && (await see('message-input', 3000)) !== null)
      await toChats()
    },
    again: async () => {
      // Kot не запущен. Android помнит, с чем его открыли, и повторяет это, создавая окно заново
      shell('am force-stop ' + APP)
      await h.sleep(1500)
      send('Kot спал')
      check('Kot был закрыт — открылся сразу с вопросом, кому', (await see('give', 60000)) !== null && (await see({ exact: 'Kot спал' }, 2000)) !== null)
      shot('97-спал')
      await back()
      await need('chats', 10000)
      shell('settings put system font_scale 1.3')
      await h.sleep(3500)
      check('окно создано заново — второй раз Kot не спрашивает', (await see('chats', 30000)) !== null && (await see('give', 3000)) === null)
      shell('settings put system font_scale 1.0')
      await h.sleep(3500)
      key('HOME')
      await h.sleep(1000)
      kit.kill(kit.pid())
      await h.sleep(1500)
      open()
      check('Android закрыл Kot, его открыли снова — тоже не спрашивает', (await see('chats', 60000)) !== null && (await see('give', 4000)) === null)
    },
    lock: async () => {
      // Под замком: сначала код
      await tap('settings-button')
      await pick('open-passcode')
      await type('passcode-new', '2580')
      await type('passcode-repeat', '2580')
      key('BACK')
      await tap('passcode-submit')
      await need('passcode-on', 30000)
      await toChats()
      await tap('lock-button')
      await need('unlock-input')
      send('Под замком')
      await h.sleep(1500)
      check('под замком сначала спрашивают код', (await see('unlock-input', 5000)) !== null && !screen().some((one) => one.text.includes('Под замком') || one.id === 'give'))
      await type('unlock-input', '2580')
      check('набрали — и вопрос, кому, на экране', (await see('give', 60000)) !== null && (await see({ exact: 'Под замком' }, 2000)) !== null)
      await back()
      await tap('settings-button')
      await pick('open-passcode')
      await tap('passcode-remove')
      await type('passcode-current', '2580')
      await lower()
      await tap('passcode-submit')
      await gone('passcode-current')
      await toChats()
    }
  })
}

// ---------------------------------------------------------------- 28. Картинка под пальцами и своя аватарка

async function zooming(kit) {
  const { STORE, root, shell, see, need, gone, tap, back, turn, check, shot, shown, covered, visible, screen, middle, points, density, media, put, png, pc, chat, fingers, choosePhoto, takePhoto, cameraFalls, fromCamera, allow, apiLevel, toPeer, toChats } = kit
  const [W, H] = MAP
  const rgb = (image, [x, y]) => {
    const at = (Math.round(y) * image.width + Math.round(x)) * 4
    return [...image.data.subarray(at, at + 3)]
  }
  // Какое место картинки под этой точкой экрана; null — там не картинка
  const under = (image, point) => {
    const [red, green, blue] = rgb(image, point)
    return Math.abs(blue - 40) > 9 ? null : [(red / 255) * (W - 1), (green / 255) * (H - 1)]
  }
  const far = (a, b) => (a === null || b === null ? Infinity : Math.hypot(a[0] - b[0], a[1] - b[1]))
  const short = (point) => (point === null ? 'не картинка' : point.map(Math.round).join('×'))
  const map = mapPng(png)

  // Какая аватарка у телефона по мнению собеседника; null — никакой
  const own = async () => (await pc('chats.list')).find((one) => one.id === chat.id).peerProfile?.avatar ?? null
  let avatar = null
  // Она же с байтами
  const got = async (name) => {
    const { data, mime } = await pc('avatar.read', { hash: avatar.hash })
    const file = path.join(root, name)
    fs.writeFileSync(file, Buffer.from(data, 'base64'))
    return { mime, file, bytes: Buffer.from(data, 'base64') }
  }
  const [wide, tall] = shown()
  const d = wide * 0.15

  await inPieces({
    view: async () => {
      await toPeer()
      await pc('picture.send', { id: chat.id, data: map.toString('base64'), mime: 'image/png', width: W, height: H, text: '' })
      await need('message-picture', 30000)
      await h.sleep(1500)
      await tap('message-picture')
      await need('picture-view')
      await h.sleep(1000)
      const [cx, cy] = [wide / 2, tall / 2]
      const base = Math.min(wide / W, tall / H)
      // Во сколько раз увеличена: по двум точкам, что картинке принадлежат при любом увеличении
      const zoomOf = (image) => {
        const [a, b] = [under(image, [cx - wide * 0.2, cy]), under(image, [cx + wide * 0.2, cy])]
        return a === null || b === null ? 0 : (wide * 0.4) / (b[0] - a[0]) / base
      }
      let now = points()
      check('картинка открылась целиком, посередине', Math.abs(zoomOf(now) - 1) < 0.05 && far(under(now, [cx, cy]), [W / 2, H / 2]) < 12 && far(under(now, [cx, cy - (H * base) / 2 - 12]), [W / 2, 0]) > 60, zoomOf(now).toFixed(2) + ', середина ' + short(under(now, [cx, cy])) + ', над ней ' + short(under(now, [cx, cy - (H * base) / 2 - 12])))

      // Щипок вокруг точки не посередине: что было между пальцами, там и осталось
      const at = [cx + wide * 0.1, cy + tall * 0.08]
      let was = under(now, at)
      fingers('drag', 400, at[0] - d, at[1], at[0] - 2 * d, at[1], at[0] + d, at[1], at[0] + 2 * d, at[1])
      await h.sleep(600)
      now = points()
      check('два пальца разошлись вдвое — картинка вдвое больше', Math.abs(zoomOf(now) - 2) < 0.12, zoomOf(now).toFixed(2))
      check('и место между пальцами осталось под ними', far(was, under(now, at)) < 12, short(was) + ' → ' + short(under(now, at)))
      shot('98-щипок')

      // Один палец ведёт её за собой. Первые точки уходят на то, чтобы понять, что палец не просто дрогнул
      const slop = 8 * density()
      // Второе касание должно успеть за треть секунды, иначе для Android это два нажатия порознь
      const twice = async (point) => {
        const ms = Number(fingers('twice', ...point))
        if (ms > 250) console.log('  —    эмулятор медлит: между двумя касаниями ' + ms + ' мс')
        await h.sleep(700)
      }
      was = under(now, at)
      const to = [at[0] - wide * 0.2, at[1] + tall * 0.1]
      fingers('drag', 400, ...at, ...to)
      await h.sleep(600)
      now = points()
      check('палец ведёт её за собой', far(was, under(now, to)) < (slop * 1.6) / base / 2 + 12, short(was) + ' → ' + short(under(now, to)))
      for (let i = 0; i < 3; i++) fingers('drag', 200, wide * 0.15, cy, wide * 0.9, cy)
      await h.sleep(600)
      now = points()
      const edge = under(now, [2, cy])
      check('за край не уходит: у левого края экрана — её левый край', edge !== null && edge[0] < 8, short(edge))
      shell(`input tap ${Math.round(cx)} ${Math.round(cy)}`)
      check('увеличенную нажатием не закрыть', !(await gone('picture-view', 1500)))

      await twice([cx, cy])
      now = points()
      check('двойное нажатие вернуло её целиком', Math.abs(zoomOf(now) - 1) < 0.05 && far(under(now, [cx, cy]), [W / 2, H / 2]) < 12, zoomOf(now).toFixed(2))
      const spot = [cx - wide * 0.2, cy - tall * 0.1]
      was = under(now, spot)
      await twice(spot)
      now = points()
      check('ещё одно — приблизило то место, куда нажали', zoomOf(now) > 1.9 && far(was, under(now, spot)) < 12, zoomOf(now).toFixed(2) + ', ' + short(was) + ' → ' + short(under(now, spot)))
      await twice(spot)
      fingers('drag', 400, cx - 2 * d, cy, cx - d, cy, cx + 2 * d, cy, cx + d, cy)
      await h.sleep(700)
      now = points()
      check('сжали — вернулась на место', Math.abs(zoomOf(now) - 1) < 0.05 && far(under(now, [cx, cy]), [W / 2, H / 2]) < 12, zoomOf(now).toFixed(2))
      shell(`input tap ${Math.round(cx)} ${Math.round(cy)}`)
      check('целую нажатие закрывает', await gone('picture-view', 5000))
      await toChats()
    },
    circle: async () => {
      // Аватарка: круг стоит, а картинку под ним двигают
      shell(`rm -rf ${STORE}DCIM/Camera`)
      put(map, 'DCIM/Camera/kot-map.png')
      await toChats()
      await tap('me-button')
      await tap('avatar-change')
      await tap('avatar-gallery')
      await choosePhoto('kot-map')
      await need('avatar-zoom', 20000)
      await h.sleep(1000)
      const { box } = await need('avatar-zoom')
      const [mx, my] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]
      const side = Math.min(box[2] - box[0], box[3] - box[1]) - 40 * density()
      // Какой квадрат картинки описан вокруг круга: по четырём точкам внутри него
      const inCircle = (image) => {
        const r = side * 0.45
        const [left, right, top, bottom] = [[mx - r, my], [mx + r, my], [mx, my - r], [mx, my + r]].map((point) => under(image, point))
        if ([left, right, top, bottom].includes(null)) return null
        const [x, y] = [(left[0] + right[0]) / 2, (top[1] + bottom[1]) / 2]
        const length = (right[0] - left[0] + bottom[1] - top[1]) / 2 / 0.9
        return { x: x - length / 2, y: y - length / 2, side: length }
      }
      const told = (square) => (square === null ? 'не картинка' : `${Math.round(square.x)}×${Math.round(square.y)}, сторона ${Math.round(square.side)}`)
      const same = (a, b, by) => a !== null && Math.abs(a.x - b.x) < by && Math.abs(a.y - b.y) < by && Math.abs(a.side - b.side) < by
      let now = points()
      check('сначала в круге середина картинки', same(inCircle(now), { x: 0, y: (H - W) / 2, side: W }, 16), told(inCircle(now)))
      shot('99-круг')
      check('кнопки видны', covered(['avatar-save', 'avatar-cancel']).length === 0, covered(['avatar-save', 'avatar-cancel']).join())
      fingers('drag', 400, mx - d, my, mx - 1.8 * d, my, mx + d, my, mx + 1.8 * d, my)
      await h.sleep(500)
      fingers('drag', 400, mx, my, mx + wide * 0.15, my - side * 0.15)
      await h.sleep(700)
      now = points()
      const wanted = inCircle(now)
      check('картинку увеличили и подвинули', wanted !== null && Math.abs(wanted.side - W / 1.8) < 30, told(wanted))
      shot('99-круг-подвинули')
      await tap('avatar-save')
      check('аватарка поставлена', await gone('avatar-crop', 30000))
      await h.until(async () => (avatar = await own()) !== null, 30000)
      const sent = await got('avatar.webp')
      const seen = media('picture', sent.file)
      // Углы androidmedia берёт в пяти сотых от края
      const [a, , , b] = seen.corners.map(([red, green]) => [(red / 255) * (W - 1), (green / 255) * (H - 1)])
      const length = (b[0] - a[0] + b[1] - a[1]) / 2 / 0.9
      const cut = { x: a[0] - length * 0.05, y: a[1] - length * 0.05, side: length }
      check('у собеседника — ровно то, что было в круге', same(cut, wanted, 16) && seen.width === seen.height && Math.abs(seen.width - Math.min(512, cut.side)) < 8, told(cut) + ' вместо ' + told(wanted) + ', ' + seen.width + '×' + seen.height)
      await h.sleep(800)
      const face = middle(await need('avatar'))
      const mine = under(points(), face)
      check('и у себя в профиле', far(mine, [wanted.x + wanted.side / 2, wanted.y + wanted.side / 2]) < 30, short(mine))
      shot('99-аватарка')

      // Телефон положили на бок посреди выбора
      await tap('avatar')
      await tap('avatar-gallery')
      await choosePhoto('kot-map')
      await need('avatar-zoom', 20000)
      await turn(1)
      const lost = covered(['avatar-save', 'avatar-cancel', 'avatar-zoom'])
      check('на боку круг и кнопки на месте', lost.length === 0, lost.join())
      shot('99-круг-на-боку')
      await turn(0)
      await tap('avatar-cancel')
      check('«Отмена» — аватарка прежняя', (await gone('avatar-crop', 5000)) && (await own()).hash === avatar.hash)
      await toChats()
    },
    // Снимок, который делали стоя: камера пишет его лёжа и помечает, как повернуть
    turned: async () => {
      const samples = path.join(root, 'media')
      if (!fs.existsSync(path.join(samples, 'photo.jpg'))) media('make', samples)
      shell(`rm -rf ${STORE}DCIM/Camera`)
      put(fromCamera(fs.readFileSync(path.join(samples, 'photo.jpg'))), 'DCIM/Camera/kot-turned.jpg')
      await toChats()
      await tap('me-button')
      await need('avatar-change')
      const before = (await own())?.hash
      await tap('avatar-change')
      await tap('avatar-gallery')
      await choosePhoto('kot-turned')
      const { box } = await need('avatar-zoom', 20000)
      await h.sleep(1000)
      // До самого низа: круг стоит на нижних трёх четвертях
      const [mx, my] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]
      for (let i = 0; i < 3; i++) fingers('drag', 200, mx, my, mx, my - wide * 0.4)
      await h.sleep(700)
      shot('99-снимок-стоя')
      await tap('avatar-save')
      await gone('avatar-crop', 30000)
      await h.until(async () => (avatar = await own()) !== null && avatar.hash !== before, 30000)
      const seen = media('picture', (await got('turned.webp')).file)
      const near = (color, wanted) => color.every((value, i) => Math.abs(value - wanted[i]) < 24)
      const [blue, red, yellow, green] = [[32, 64, 208], [208, 32, 32], [224, 192, 32], [32, 160, 32]]
      check('снимок стоя — аватарка не лежит на боку', seen.width === 512 && seen.height === 512 && [blue, red, yellow, green].every((color, i) => near(seen.corners[i], color)), JSON.stringify(seen.corners))
      // Цвета сходятся посередине снимка: в нижнем квадрате это треть сверху
      const meet = seen.left.findIndex((color) => near(color, yellow)) / seen.left.length
      check('и вырезана из того места, которое было в круге', Math.abs(meet - 1 / 3) < 0.03, meet.toFixed(2))
      await toChats()
    },
    moves: async () => {
      // Анимация остаётся анимацией
      const gif = moving()
      shell(`rm -rf ${STORE}DCIM/Camera`)
      put(gif, 'DCIM/Camera/kot-moves.gif')
      await toChats()
      await tap('me-button')
      await need('avatar-change')
      const before = (await own())?.hash
      await tap('avatar-change')
      await tap('avatar-gallery')
      await choosePhoto('kot-moves')
      check('про анимацию сказано', (await see({ text: 'Анимация останется анимацией' }, 20000)) !== null)
      await tap('avatar-save')
      await gone('avatar-crop', 30000)
      await h.until(async () => (avatar = await own()) !== null && avatar.hash !== before, 30000)
      const sent = await got('avatar.gif')
      check('анимированная ушла как есть', sent.mime === 'image/gif' && sent.bytes.equals(gif), sent.mime + ' ' + sent.bytes.length + ' из ' + gif.length)

      // Снять себя. Камера эмулятора Android 10 бывает падает сама: тогда здесь проверять нечего
      const falls = cameraFalls()
      await tap('avatar-change')
      await tap('avatar-camera')
      await allow(3000)
      const taken = await takePhoto(falls)
      if (taken) {
        check('снимок встал под круг', (await see('avatar-zoom', 30000)) !== null)
        await tap('avatar-save')
        await gone('avatar-crop', 30000)
        const last = avatar.hash
        await h.until(async () => (avatar = await own()) !== null && avatar.hash !== last, 30000)
        check('и стал аватаркой', (await got('avatar.webp')).mime === 'image/webp' && avatar.hash !== last)
      } else {
        console.log('  —    камера эмулятора упала сама: снимок для аватарки не проверен')
        kit.open()
        await toChats()
        await tap('me-button')
      }

      await tap('avatar-change')
      await tap('avatar-clear')
      check('убрали — у собеседника снова буквы имени', await h.until(async () => (await own()) === null, 30000))
      await toChats()
    }
  })
}

// Гифка: квадрат 40×40, два кадра
function moving() {
  const width = 40
  const frame = (color) => {
    // Без сжатия: каждые 60 точек словарь сбрасывают, и коды остаются семибитными
    const bits = []
    const code = (value) => {
      for (let i = 0; i < 7; i++) bits.push((value >> i) & 1)
    }
    for (let i = 0; i < width * width; i++) {
      if (i % 60 === 0) code(64)
      code(color)
    }
    code(65)
    const bytes = []
    for (let i = 0; i < bits.length; i += 8) bytes.push(bits.slice(i, i + 8).reduce((sum, bit, at) => sum | (bit << at), 0))
    const blocks = []
    for (let i = 0; i < bytes.length; i += 255) blocks.push(Buffer.from([Math.min(255, bytes.length - i), ...bytes.slice(i, i + 255)]))
    return Buffer.concat([Buffer.from([0x21, 0xf9, 4, 4, 30, 0, 0, 0, 0x2c, 0, 0, 0, 0, width, 0, width, 0, 0, 6]), ...blocks, Buffer.from([0])])
  }
  const palette = Buffer.alloc(64 * 3)
  palette.set([208, 32, 32, 32, 80, 208])
  return Buffer.concat([Buffer.from('GIF89a'), Buffer.from([width, 0, width, 0, 0xf5, 0, 0]), palette, Buffer.from([0x21, 0xff, 11]), Buffer.from('NETSCAPE2.0'), Buffer.from([3, 1, 0, 0, 0]), frame(0), frame(1), Buffer.from([0x3b])])
}

// ---------------------------------------------------------------- 29. Вкладки чатов

async function tabs(kit) {
  const { shell, screen, see, need, gone, tap, hold, pick, reveal, back, type, lower, check, shot, visible, middle, pc, bootstrap, address, toChats } = kit
  const { press } = outside(kit)
  const nodes = (id) => screen().filter((one) => one.id === id && visible(one))
  // Надпись лежит внутри нажимаемого, а не на нём
  const inside = (id) => {
    const all = screen().filter(visible)
    return all
      .filter((one) => one.id === id)
      .map((outer) => all.find((one) => one.text !== '' && one.box[0] >= outer.box[0] && one.box[1] >= outer.box[1] && one.box[2] <= outer.box[2] && one.box[3] <= outer.box[3])?.text ?? outer.desc)
  }
  // Что в строке вкладок, слева направо, и какие чаты под ней
  const row = () => inside('tab')
  const list = () => nodes('chat-title').map((one) => one.text)
  const has = (names) => h.until(() => list().sort().join() === [...names].sort().join(), 10000)
  const tidy = () => shell('input keyevent KEYCODE_MOVE_END')

  const { id: group } = await pc('groups.create', { title: 'Рыбалка', people: [address] })
  await toChats()
  await tap({ text: 'Рыбалка' }, 30000)
  await tap('group-invite-yes')
  await need('message-input', 60000)
  await toChats()

  check('сначала вкладки только готовые', row().join() === 'Все,Личные,Группы', row().join())
  await tap('tabs-button')
  check('кнопка в конце строки открывает список вкладок', (await see('tabs-page')) !== null && inside('tabs-item').join() === 'Все,Личные,Группы', inside('tabs-item').join())
  await tap('tabs-new')
  await need('tab-page')
  check('у новой вкладки сказано, что она будет пустой', (await see('tab-nothing', 3000)) !== null)
  await type('tab-name', 'Work')
  await lower()
  await reveal({ id: 'tab-chat', text: 'Барсик' })
  await h.sleep(500)
  shot('100-новая-вкладка')
  await tap('tab-save')
  check('вкладка создана и сразу открыта', (await see('chats', 10000)) !== null && (await has(['Барсик'])) && row().join() === 'Все,Личные,Группы,Work', row().join() + ' / ' + list().join())
  shot('101-вкладка')

  // Порядок и готовые
  await tap('tabs-button')
  await need('tabs-page')
  const mine = async () => {
    const item = nodes('tabs-item').find((one, i) => inside('tabs-item')[i] === 'Work')
    return (id) => nodes(id).find((one) => one.box[1] >= item.box[1] && one.box[3] <= item.box[3])
  }
  press((await mine())('tabs-up'))
  await h.until(() => inside('tabs-item').join() === 'Все,Личные,Work,Группы', 5000)
  press((await mine())('tabs-up'))
  check('стрелка подняла её на первое место после «Все»', await h.until(() => inside('tabs-item').join() === 'Все,Work,Личные,Группы', 5000), inside('tabs-item').join())
  await tap('tabs-show-personal')
  check('готовую спрятали', (await see({ text: 'спрятана' }, 5000)) !== null)
  await h.sleep(400)
  shot('102-список-вкладок')
  await back()
  check('в строке — то же', await h.until(() => row().join() === 'Все,Work,Группы', 5000), row().join())
  await hold({ id: 'tab', text: 'Группы' })
  await need('tab-menu')
  await tap('tab-menu-hide')
  check('долгое нажатие: «Группы» спрятали прямо из строки', await h.until(() => row().join() === 'Все,Work', 5000), row().join())
  await tap('tabs-button')
  await tap('tabs-show-personal')
  await tap('tabs-show-groups')
  await h.sleep(500)
  await back()
  check('вернули обе', await h.until(() => row().join() === 'Все,Work,Личные,Группы', 5000), row().join())

  // Имя
  await hold({ id: 'tab', text: 'Work' })
  await need('tab-menu')
  await h.sleep(300)
  shot('103-меню-вкладки')
  await tap('tab-menu-edit')
  await need('tab-page')
  await tap('tab-name')
  tidy()
  await type('tab-name', '2')
  await lower()
  await tap('tab-save')
  check('вкладку переименовали', await h.until(() => row().includes('Work2') && !row().includes('Work'), 10000), row().join())

  // Чат во вкладку и обратно — из меню чата
  await tap({ id: 'tab', text: 'Все' })
  await hold({ id: 'chat-item', text: 'Рыбалка' })
  await tap('chat-menu-tabs')
  await need('chat-tabs')
  await tap('chat-tab-pick')
  check('чат отметили во вкладке', await h.until(() => screen().some((one) => one.id === 'chat-tab-pick' && one.checked), 5000), JSON.stringify(nodes('chat-tab-pick')))
  shot('104-вкладки-чата')
  await tap('chat-tabs-done')
  await tap({ id: 'tab', text: 'Work2' })
  check('во вкладке теперь оба', await has(['Рыбалка', 'Барсик']), list().join())
  await hold({ id: 'chat-item', text: 'Рыбалка' })
  await tap('chat-menu-untab')
  check('это последняя его вкладка — сначала спрашивают', (await see('tab-part-last', 5000)) !== null)
  shot('105-последняя')
  await tap('tab-part-confirm')
  check('убрали: во вкладке остался один', await has(['Барсик']), list().join())

  // Новая вкладка сразу из меню чата
  await tap({ id: 'tab', text: 'Все' })
  await hold({ id: 'chat-item', text: 'Рыбалка' })
  await tap('chat-menu-tabs')
  await tap('chat-tabs-new')
  await need('tab-page')
  check('новая вкладка из меню чата — этот чат в ней уже отмечен', await h.until(() => screen().some((one) => one.id === 'tab-chat' && one.checked), 5000))
  await type('tab-name', 'Fish')
  await lower()
  await tap('tab-save')
  check('и она открылась с ним', (await has(['Рыбалка'])) && row().includes('Fish'), row().join() + ' / ' + list().join())

  // Удалить
  await hold({ id: 'tab', text: 'Fish' })
  await tap('tab-menu-remove')
  check('перед удалением спрашивают', (await see('tab-remove-sheet', 5000)) !== null)
  await h.sleep(300)
  shot('106-удалить-вкладку')
  await back()
  check('передумали — вкладка на месте', await h.until(() => row().includes('Fish'), 5000), row().join())
  await hold({ id: 'tab', text: 'Fish' })
  await tap('tab-menu-remove')
  await tap('tab-remove-confirm')
  check('удалили — открыта «Все», чаты на месте', (await h.until(() => !row().includes('Fish') && ['Рыбалка', 'Барсик'].every((name) => list().includes(name)), 10000)), row().join() + ' / ' + list().join())
  await tap('settings-button')
  await pick('open-tabs')
  check('список вкладок есть и в настройках', (await see('tabs-page', 5000)) !== null)
  press((await mineNamed('Work2'))('tabs-edit'))
  await need('tab-page')
  await reveal('tab-remove')
  await tap('tab-remove-confirm')
  check('удалили и из правки', (await see('tabs-page', 10000)) !== null && (await h.until(() => inside('tabs-item').join() === 'Все,Личные,Группы', 5000)), inside('tabs-item').join())
  await toChats()
  await pc('groups.leave', { id: group }).catch(() => {})

  async function mineNamed(name) {
    const at = inside('tabs-item').indexOf(name)
    const item = nodes('tabs-item')[at]
    return (id) => nodes(id).find((one) => one.box[1] >= item.box[1] && one.box[3] <= item.box[3])
  }
}

// ---------------------------------------------------------------- 30. Новые экраны: крупный шрифт и телефон на боку

async function cramped(kit) {
  const { APP, STORE, shell, screen, see, need, gone, tap, hold, back, turn, type, lower, check, shot, shown, whole, tidy, buttons, density, choosePhoto, roll, put, png, open, toPeer, toChats } = kit
  const { photos, press } = outside(kit)
  const send = () => shell(`am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://kot.example/manul-and-his-friends' -n ${APP}/.MainActivity`)
  // Все новые экраны подряд. Начинает и кончает списком чатов
  const tour = async (mark, place) => {
    await tap('tabs-button')
    await need('tabs-page')
    await h.sleep(500)
    tidy('вкладки ' + place)
    whole('вкладки ' + place, ['back', 'tabs-item'])
    shot('110-вкладки-' + mark)
    await tap('tabs-new')
    await need('tab-page')
    await h.sleep(500)
    tidy('новая вкладка ' + place)
    whole('новая вкладка ' + place, ['back', 'tab-name', 'tab-save'])
    shot('111-новая-вкладка-' + mark)
    await tap('tab-name')
    await kit.keyboard()
    await h.sleep(800)
    whole('новая вкладка с клавиатурой ' + place, ['tab-name', 'tab-save'])
    shot('111-с-клавиатурой-' + mark)
    await lower()
    await back()
    await back()
    await need('chats')
    await tap('me-button')
    await need('avatar-change')
    await h.sleep(500)
    tidy('профиль ' + place)
    whole('профиль ' + place, ['back', 'avatar-change'])
    shot('112-профиль-' + mark)
    await tap('avatar-change')
    await need('avatar-sheet')
    await h.sleep(500)
    tidy('аватарка ' + place)
    whole('аватарка ' + place, ['avatar-gallery', 'avatar-camera'])
    await tap('avatar-gallery')
    await choosePhoto('kot-red')
    await need('avatar-zoom', 20000)
    await h.sleep(800)
    tidy('круг для аватарки ' + place)
    whole('круг для аватарки ' + place, ['avatar-zoom', 'avatar-save', 'avatar-cancel'])
    shot('112-круг-' + mark)
    await tap('avatar-cancel')
    await gone('avatar-crop')
    await toChats()
    send()
    await need('give', 20000)
    await h.sleep(800)
    tidy('кому отправить ' + place)
    whole('кому отправить ' + place, ['back', 'give-what', 'give-search'])
    shot('113-кому-' + mark)
    await back()
    await need('chats')
    await hold({ id: 'tab', text: 'Личные' })
    await need('tab-menu')
    await h.sleep(500)
    tidy('меню вкладки ' + place)
    whole('меню вкладки ' + place, ['tab-menu-hide', 'tab-menu-new', 'tab-menu-list'])
    shot('114-меню-вкладки-' + mark)
    await back()
  }
  // Полоска с вложениями над полем ввода. Кончает открытым чатом
  const strip = async (mark, place) => {
    // Крупным шрифтом и на боку список короткий, и чат за его краем
    const row = await roll({ id: 'chat-title', exact: 'Барсик' })
    check('до чата можно долистать ' + place, row !== null)
    press(row)
    await need('chat')
    await tap('attach-button')
    await need('attach-sheet')
    await h.sleep(500)
    tidy('что прикрепить ' + place)
    whole('что прикрепить ' + place, ['attach-gallery', 'attach-camera', 'attach-file'])
    shot('115-что-прикрепить-' + mark)
    await tap('attach-gallery')
    await photos(['kot-red', 'kot-green', 'kot-blue'])
    await see({ id: 'attach-words', text: '3 вложения' }, 30000)
    await h.sleep(800)
    whole('вложения ' + place, ['attach-words', 'attach-clear', 'message-input', 'send'])
    shot('115-вложения-' + mark)
    await tap('attach-clear')
    await gone('attach-drafts', 5000)
  }

  shell(`rm -rf ${STORE}DCIM/Camera`)
  for (const [name, { size, color }] of Object.entries(PAINTS)) put(plainPng(png, size, color), 'DCIM/Camera/' + paintFile(name))
  await inPieces({
    keyboard: async () => {
      // Между полем ввода и клавиатурой пустого места нет
      await toPeer()
      await type('message-input', 'Hi')
      await h.sleep(800)
      const field = (await need('message-input')).box
      const top = keyboardTop(kit)
      check('поле ввода стоит прямо над клавиатурой', top - field[3] < 14 * density() && top - field[3] >= 0, 'между ними ' + (top - field[3]))
      shot('109-клавиатура')
      shell('input keyevent KEYCODE_DEL KEYCODE_DEL')
      await lower()
      await h.sleep(500)
      whole('поле ввода без клавиатуры', ['message-input', 'attach-button'])
      await toChats()
    },
    font: async () => {
      await toChats()
      try {
        shell('settings put system font_scale 2.0')
        await h.sleep(3500)
        await need('chats', 30000)
        await h.sleep(1500)
        await tour('шрифт', 'крупным шрифтом')
        await strip('шрифт', 'крупным шрифтом')
        await toChats()
      } finally {
        shell('settings put system font_scale 1.0')
        await h.sleep(3500)
      }
    },
    side: async () => {
      await toChats()
      const three = buttons(true)
      try {
        await h.sleep(3000)
        open()
        await need('chats', 30000)
        await turn(1)
        await tour('бок', 'на боку')
        await strip('бок', 'на боку')
        await toChats()
      } finally {
        shell('settings put system user_rotation 0')
        buttons(three)
        await h.sleep(3000)
      }
    }
  })
  open()
  check('всё вернули — Kot на месте', (await see('chats', 30000)) !== null && shown()[0] < shown()[1])
}

// Верх клавиатуры, в точках экрана
function keyboardTop({ apiLevel, shell, shown }) {
  if (apiLevel() >= 30) {
    const frame = /InsetsSource id=\S+ type=ime frame=\[(-?\d+),(-?\d+)\]/.exec(shell('dumpsys window'))
    return frame === null ? shown()[1] : Number(frame[2])
  }
  // Android 10: у окна клавиатуры сказано, сколько сверху она оставляет другим
  const text = shell('dumpsys window InputMethod')
  const given = /mGivenContentInsets=\[(-?\d+),(-?\d+)\]/.exec(text)
  const frame = /(?:mFrame|frame)=\[(-?\d+),(-?\d+)\]/.exec(text)
  return Number(frame[2]) + (given === null ? 0 : Number(given[2]))
}

module.exports = { several, given, zooming, tabs, cramped, mapPng, plainPng, moving, PAINTS }
