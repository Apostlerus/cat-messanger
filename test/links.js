// Проверка «Превью ссылок» (core/preview.js, electron/previews.js, electron/web.js).
//
// Сначала без сети: что Kot находит на странице, чего не загружает, каким превью не верит. Потом два приложения через
// Hyperswarm: превью уходит внутри сообщения, получатель к сайту не обращается, а переделанная программа отправителя
// чужое превью под ссылку не подставит.
const b4a = require('b4a')
const { previewRef, MAX_IMAGE_BYTES } = require('../core/preview')
const notes = require('../core/notes')
const { Previews, parse, resolve } = require('../electron/previews')
const h = require('./helpers')

const WAIT = 40000
const until = (fn) => h.until(fn, WAIT)
const jpeg = (width, height, size = 900) => b4a.toString(b4a.concat([h.pictureHead('image/jpeg', width, height), b4a.alloc(size, 7)]), 'base64')
const entries = async (app, id) => (await app.readFeed(id)).entries
const find = async (app, id, part) => (await entries(app, id)).find((m) => m.text.includes(part)) || null

const LINK = 'https://habr.com/ru/articles/1/'
const PREVIEW = { url: LINK, title: 'Коты и сети', text: 'Как мяукает Hyperswarm', image: { data: jpeg(560, 294), width: 1, height: 1 } }

module.exports = async function linksCheck(report) {
  pages(report)
  await finding(report)
  if (!h.isBare) await loading(report)
  rules(report)
  await pair(report)
}

// ------------------------------------------------------------------ страница

function pages(report) {
  report.step('1. Что находится на странице')
  const at = 'https://site.ru/blog/post?x=1'
  const full = parse(
    `<!doctype html><html><head><title>Обычный заголовок</title><!-- <meta property="og:title" content="из комментария"> -->
     <script>var a = '<meta property="og:title" content="из скрипта">'</script>
     <meta data-rh="true" content='Кот &amp; компания: &#171;мяу&#187; &#x2014; &quot;да&quot;' property="og:title"/>
     <META NAME=description CONTENT="Описание   в
     две строки"><meta property="og:image" content="/img/cat.png"></head><body><meta property="og:image" content="/другая.png"></body>`,
    at
  )
  report.check('заголовок из Open Graph, коды знаков разобраны', full.title === 'Кот & компания: «мяу» — "да"', full.title)
  report.check('описание — в одну строку', full.text === 'Описание в две строки', full.text)
  report.check('адрес картинки от корня сайта стал полным', full.image === 'https://site.ru/img/cat.png', full.image)
  const plain = parse('<title>Просто\n страница</title><meta name="description" content="Просто страница">', at)
  report.check('без Open Graph — обычный заголовок; описание, которое его повторяет, не нужно', plain.title === 'Просто страница' && plain.text === '' && plain.image === null)
  report.check('знак «>» внутри кавычек тег не закрывает', parse('<meta property="og:title" content="1 > 0">', at).title === '1 > 0')
  report.check('невидимые знаки и смена направления письма выброшены', parse('<title>a\u202Egpj\u200B.exe&#x202e;b</title>', at).title === 'agpj.exeb')
  report.check('длинный заголовок обрезан', parse('<title>' + 'я'.repeat(5000) + '</title>', at).title.length === 200)
  report.check(
    'картинкой бывает только адрес http(s)',
    resolve('data:image/png;base64,AA', at) === null && resolve('file:///c:/x.png', at) === null && resolve('javascript:1', at) === null && resolve('//cdn.ru/a.png', at) === 'https://cdn.ru/a.png' && resolve('a.png', at) === 'https://site.ru/blog/a.png'
  )
  const began = Date.now()
  for (const part of ['<!--', '<script>', '<meta ', '<meta a="', '<meta ' + 'a'.repeat(9000) + '>', '<', '<title>', '<meta ' + 'a= '.repeat(3000) + '>']) parse(part.repeat(Math.ceil(1.5e6 / part.length)), at)
  const spent = Date.now() - began
  report.check('страница, составленная нарочно, разбор не затягивает', spent < (h.isBare ? 20000 : 5000), spent + ' мс на 8 страниц')
}

// ------------------------------------------------------------------ загрузка

async function finding(report) {
  report.step('2. Кто и сколько раз ходит на сайт')
  const asked = []
  const picture = { mime: 'image/png', data: 'AA' }
  const site = {
    'https://a.ru/': { url: 'https://www.a.ru/x/', mime: 'text/html', html: '<title>А</title><meta property="og:image" content="cat.png">' },
    'https://a.ru/cat.jpg': { url: 'https://a.ru/cat.jpg', mime: 'image/jpeg', html: null },
    'https://a.ru/doc.pdf': { url: 'https://a.ru/doc.pdf', mime: 'application/pdf', html: null },
    'https://a.ru/empty': { url: 'https://a.ru/empty', mime: 'text/html', html: '<body>' }
  }
  let down = false
  const previews = new Previews({
    web: {
      page: async (url) => {
        asked.push(url)
        if (down) throw new Error('нет связи')
        return site[url]
      },
      picture: async (url) => {
        asked.push(url)
        return picture
      }
    }
  })
  const [one, same] = await Promise.all([previews.find('https://a.ru/'), previews.find('https://a.ru/')])
  report.check('страница и картинка загружены по разу, хотя спросили дважды', one === same && asked.join(' ') === 'https://a.ru/ https://www.a.ru/x/cat.png', asked.join(' '))
  report.check('нашлись заголовок и картинка', one.title === 'А' && one.picture === picture)
  report.check('ссылка прямо на картинку: превью — она сама', (await previews.find('https://a.ru/cat.jpg')).picture === picture)
  report.check('не страница и пустая страница: превью нет', (await previews.find('https://a.ru/doc.pdf')) === null && (await previews.find('https://a.ru/empty')) === null)
  report.check('адрес другого вида не загружается', (await previews.find('file:///c:/a.html')) === null && !asked.includes('file:///c:/a.html'))
  down = true
  report.check('связи не было: превью нет, но в другой раз попробуем снова', (await previews.find('https://a.ru/later')) === null)
  down = false
  site['https://a.ru/later'] = { url: 'https://a.ru/later', mime: 'text/html', html: '<title>Потом</title>' }
  report.check('связь вернулась — превью нашлось', (await previews.find('https://a.ru/later')).title === 'Потом')
  site['https://a.ru/slow'] = { url: 'https://a.ru/slow', mime: 'text/html', html: '<title>Заголовок</title><meta property="og:image" content="https://pictures.ru/1.png">' }
  let silent = true
  const patient = new Previews({ pictureLimit: 50, web: { page: async (url) => site[url], picture: () => (silent ? new Promise(() => {}) : Promise.resolve(picture)) } })
  const bare = await patient.find('https://a.ru/slow')
  report.check('сервер картинок молчит — превью с одним заголовком', bare !== null && bare.title === 'Заголовок' && bare.picture === null, JSON.stringify(bare))
  silent = false
  report.check('ответил — в другой раз превью с картинкой', (await patient.find('https://a.ru/slow')).picture === picture)
  const before = asked.length
  previews.clear()
  await previews.find('https://a.ru/later')
  report.check('Kot закрыли кодом — о прежних ссылках он не помнит', asked.length === before + 1)
}

// Только компьютер: загрузчик на Chromium. Вместо сети — подставные ответы
async function loading(report) {
  report.step('3. Чего компьютер не загружает')
  const { EventEmitter } = require('events')
  const { Web, isOutside } = require('../electron/web')
  const inside = ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '[::1]', 'fe80::1', 'fd00::1', '::ffff:192.168.1.1', '::ffff:c0a8:101', 'не адрес']
  const outside = ['8.8.8.8', '172.32.0.1', '198.18.0.5', '2a02:6b8::2:242', '::ffff:8.8.8.8']
  report.check('адреса своей сети отличаются от адресов интернета', !inside.some(isOutside) && outside.every(isOutside), [...inside.filter(isOutside), ...outside.filter((ip) => !isOutside(ip))].join(' '))

  const seen = []
  const sites = {
    'https://ok.ru/': { headers: { 'content-type': 'text/html; charset=windows-1251' }, body: [Buffer.from([0x3c, 0x74, 0x69, 0x74, 0x6c, 0x65, 0x3e, 0xca, 0xee, 0xf2, 0x3c, 0x2f, 0x74, 0x69, 0x74, 0x6c, 0x65, 0x3e]), Buffer.from('</head>'), Buffer.alloc(1000)] },
    'https://trap.ru/': { to: 'http://192.168.1.1/admin' },
    'https://loop.ru/': { to: '/' },
    'https://hop.ru/': { to: 'http://ok.ru/' },
    'https://big.ru/a.png': { headers: { 'content-type': 'image/png' }, body: Array(8).fill(Buffer.alloc(1024 * 1024)) },
    'https://bomb.ru/a.png': { headers: { 'content-type': 'image/png' }, body: [Buffer.from(h.pictureHead('image/png', 30000, 30000))] },
    'https://ok.ru/a.png': { headers: { 'content-type': 'text/plain' }, body: [Buffer.from(h.pictureHead('image/png', 300, 200))] },
    'https://ok.ru/a.svg': { headers: { 'content-type': 'image/svg+xml' }, body: [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')] }
  }
  const request = ({ url }) => {
    const out = new EventEmitter()
    let stopped = false
    seen.push(url)
    return Object.assign(out, {
      setHeader() {},
      abort: () => void (stopped = true),
      end() {
        const site = sites[url]
        setImmediate(() => {
          if (site === undefined) return out.emit('error', new Error('нет такого сайта'))
          if (site.to !== undefined) return out.emit('redirect', 302, 'GET', site.to)
          const response = Object.assign(new EventEmitter(), { statusCode: 200, headers: site.headers })
          out.emit('response', response)
          for (const chunk of site.body) if (!stopped) response.emit('data', chunk)
          if (!stopped) response.emit('end')
        })
      }
    })
  }
  const hosts = { 'home.ru': '192.168.1.1', 'mixed.ru': '10.0.0.1' }
  const session = { setUserAgent() {}, resolveProxy: async () => 'DIRECT', resolveHost: async (host) => ({ endpoints: [{ address: '77.88.8.8' }, { address: hosts[host] ?? '77.88.8.1' }] }) }
  const web = new Web({ request, session: () => session })
  const why = (run) => run.then(() => '', (err) => err.message)

  const page = await web.page('http://hop.ru')
  report.check('http стал https, и после переадресации тоже', page.url === 'https://ok.ru/' && seen.join(' ') === 'https://hop.ru/ https://ok.ru/', seen.join(' '))
  report.check('русская страница в старой кодировке прочитана', page.html.startsWith('<title>Кот</title>'), page.html.slice(0, 30))
  seen.length = 0
  const refused = []
  for (const url of ['https://192.168.1.1/', 'https://localhost/', 'https://router.local/', 'https://home.ru/', 'https://mixed.ru/', 'https://ok.ru:8443/', 'https://user:pass@ok.ru/', 'ftp://ok.ru/']) refused.push([url, await why(web.page(url))])
  report.check('свою сеть, особые порты и имена с паролем не загружает: ни одного обращения', refused.every(([, reason]) => reason !== '') && seen.length === 0, refused.filter(([, reason]) => reason === '').map(([url]) => url).join(' '))
  report.check('и если туда ведёт переадресация', (await why(web.page('https://trap.ru/'))) !== '' && seen.join(' ') === 'https://trap.ru/', seen.join(' '))
  report.check('бесконечная переадресация кончается', (await why(web.page('https://loop.ru/'))).includes('переадресаций'))
  const good = await web.picture('https://ok.ru/a.png')
  report.check('картинку узнаёт по содержимому, а не по словам сайта', good !== null && good.mime === 'image/png')
  report.check('SVG, огромная картинка и картинка, в которой слишком много точек, не проходят', (await web.picture('https://ok.ru/a.svg')) === null && (await web.picture('https://bomb.ru/a.png')) === null && (await why(web.picture('https://big.ru/a.png'))).includes('большой'))
}

// ------------------------------------------------------------------ правила

function rules(report) {
  report.step('4. Какому превью верить')
  const text = 'Смотри ' + LINK + ' и напиши'
  const good = previewRef(PREVIEW, text)
  report.check('обычное превью принято, размеры картинки — из неё самой', good !== null && good.title === PREVIEW.title && good.image.width === 560 && good.image.height === 294)
  report.check('ссылки нет в тексте — превью нет', previewRef(PREVIEW, 'Смотри https://vk.com/') === null)
  report.check('в адресе невидимые знаки — превью нет', previewRef({ ...PREVIEW, url: 'habr\u200B.com' }, 'habr\u200B.com') === null)
  const image = (value) => previewRef({ ...PREVIEW, image: value }, text)
  const bad = [{ data: b4a.toString(h.pictureHead('image/png', 10, 10), 'base64') }, { data: jpeg(100, 100, MAX_IMAGE_BYTES) }, { data: jpeg(5000, 100) }, { data: 'не base64!' }, { data: 5 }, 'x', null]
  report.check('негодная картинка превью не отменяет, но сама не проходит', bad.every((one) => image(one) !== null && image(one).image === null))
  report.check('ни заголовка, ни картинки — показывать нечего', previewRef({ url: LINK, title: ' \n', text: 'описание' }, text) === null)
  report.check('слова очищены и обрезаны', previewRef({ ...PREVIEW, title: 'а\u202Eб\n' + 'в'.repeat(900) }, text).title.length === 200)
  report.check('мусор вместо превью', [null, 5, 'x', [], {}, { url: 5 }, { url: LINK, title: 5 }].every((one) => previewRef(one, text) === null))

  const note = notes.linked(text, good)
  report.check('старая сборка видит ссылку обычным текстом', note.text === '🔗 ' + text, note.text)
  report.check('пока записи автора нет, сообщение остаётся в ленте', notes.markOf(note.text) === 'link')
  const read = notes.read({ type: 'msg', text: note.text, ts: 1, ...note.fields })
  report.check('запись читается обратно', read !== null && read.kind === 'link' && read.body === text && read.preview.title === PREVIEW.title)
  const broken = notes.read({ type: 'msg', text: note.text, ts: 1, body: text, preview: { url: 'https://evil.ru/', title: 'x' } })
  report.check('негодное превью сообщения не портит', broken !== null && broken.body === text && broken.preview === undefined)
  const reply = notes.reply({ id: 'a'.repeat(64) + ':5', identity: 'b'.repeat(64), text: 'Что почитать?', ts: 1 }, text)
  const answered = notes.read({ type: 'msg', text: reply.text, ts: 2, ...reply.fields, preview: good })
  report.check('превью бывает и в ответе', answered.kind === 'reply' && answered.preview.url === LINK)
}

// ------------------------------------------------------------------ два приложения

async function pair(report) {
  report.step('5. Превью уходит вместе с сообщением')
  const w = await h.world('links-pair')
  const a = await w.start('alice')
  const b = await w.start('bob')
  const { id: idA, invite } = await a.createChat(b.profile().address)
  const { id: idB } = await b.acceptInvite(invite)
  await until(async () => (await b.listChats()).some((c) => c.id === idB && c.state === 'ready' && c.peerJoined))

  await a.send(idA, 'Почитай ' + LINK, { preview: PREVIEW })
  await until(async () => ((await find(b, idB, 'Почитай')) || {}).preview)
  const got = await find(b, idB, 'Почитай')
  report.check('текст дошёл без метки, превью — вместе с ним', got.text === 'Почитай ' + LINK && got.preview !== null && got.preview.title === PREVIEW.title && got.preview.text === PREVIEW.text, got.text)
  report.check('в ленте от картинки только размеры', JSON.stringify(got.preview.image) === '{"width":560,"height":294}', JSON.stringify(got.preview.image))
  report.check('сама картинка читается отдельно', (await b.readPreview(idB, got.pos)) === PREVIEW.image.data)
  const listed = (await b.listChats()).find((c) => c.id === idB)
  report.check('в списке чатов — текст сообщения, непрочитанное одно', listed.last.text === 'Почитай ' + LINK && listed.unread === 1, listed.last.text)

  await b.send(idB, 'А я ' + LINK, { reply: got.pos, preview: { ...PREVIEW, image: null } })
  await until(async () => ((await find(a, idA, 'А я')) || {}).preview)
  const answer = await find(a, idA, 'А я')
  report.check('ответ со ссылкой: и цитата, и превью', answer.reply !== null && answer.preview !== null && answer.preview.image === null && (await a.readPreview(idA, answer.pos)) === null)

  await a.send(idA, 'Без превью https://ya.ru/', { preview: PREVIEW })
  await until(async () => (await find(b, idB, 'Без превью')) !== null)
  report.check('превью не от этой ссылки: сообщение ушло без него', (await find(b, idB, 'Без превью')).preview === null && (await find(a, idA, 'Без превью')).preview === null)

  report.step('6. Правка, «Сохранённые» и переделанная программа')
  const saved = await b.saved.open()
  await b.saved.keep(idB, got.pos)
  await until(async () => (await find(b, saved.id, 'Почитай')) !== null)
  const kept = await find(b, saved.id, 'Почитай')
  report.check('в «Сохранённые» превью ложится вместе с сообщением', kept.preview !== null && kept.from !== null && (await b.readPreview(saved.id, kept.pos)) === PREVIEW.image.data)

  const mine = await find(a, idA, 'Почитай')
  await a.edit(idA, mine.pos, 'Почитай потом ' + LINK)
  await until(async () => (await find(b, idB, 'Почитай потом')) !== null)
  report.check('текст исправили, ссылка осталась — превью на месте', (await find(b, idB, 'Почитай потом')).preview !== null)
  await a.edit(idA, mine.pos, 'Почитай лучше https://evil.ru/')
  await until(async () => (await find(b, idB, 'Почитай лучше')) !== null)
  report.check('ссылку заменили — превью прежней под новой не остаётся', (await find(b, idB, 'Почитай лучше')).preview === null)

  // Программа отправителя переделана: превью одного сайта под ссылкой на другой
  const chat = a.chats.get(idA)
  const body = 'Подделка https://evil.ru/'
  await chat.send('🔗 ' + body, Date.now(), null, { body, preview: { url: LINK, title: 'Сбербанк', text: '' } })
  await until(async () => (await find(b, idB, 'Подделка')) !== null)
  await h.sleep(500)
  const forged = await find(b, idB, 'Подделка')
  report.check('поддельного превью не видно, а сообщение видно', forged.preview === null && forged.text === body, forged.text)
  await w.end()
}
