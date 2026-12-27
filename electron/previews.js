// Превью ссылки: что на странице (core/preview.js — как оно лежит в сообщении). Одно и то же на компьютере и на телефоне:
// страницу и картинку загружает web, у каждого свой (electron/web.js, Web.kt).
//
// Страница — чужой текст: здесь из неё достают только заголовок, описание и адрес картинки, ничего не выполняя.
// Берётся разметка Open Graph, которую сайты и пишут ради таких карточек, а если её нет — обычные title и description.
const { line, MAX_TITLE, MAX_TEXT } = require('../core/preview')
const { t } = require('../core/lang')

// Столько страниц помнится: пока человек пишет сообщение, об одной ссылке спрашивают не раз
const KEEP = 20
// Дольше человек ждать превью не станет
const LIMIT = 12 * 1000
// А картинку ждём меньше: заголовок уже есть. Её сервер часто другой и бывает недоступен, когда сама страница открылась
const PICTURE_LIMIT = 5 * 1000

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' }

// Знаки, записанные кодами: &amp; &#39; &#x43f;
function decode(text) {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#([0-9]{1,7})|([a-z]{2,8}));/gi, (all, hex, dec, name) => {
    if (name !== undefined) return NAMED[name.toLowerCase()] ?? all
    const code = hex !== undefined ? parseInt(hex, 16) : Number(dec)
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ''
  })
}

// Больше этого в теге с нужными словами не бывает. Дальше предела не читаем: страницу могли составить нарочно так,
// чтобы на её разбор ушли минуты
const MAX_TAG = 16 * 1024

// Свойства тега: имя -> значение
function attributes(tag) {
  const out = new Map()
  for (const [, name, double, single, bare] of tag.matchAll(/[\s"'/]([a-z][a-z0-9:_-]{0,40})\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
    const key = name.toLowerCase()
    if (!out.has(key)) out.set(key, decode(double ?? single ?? bare))
  }
  return out
}

// Где кончается тег, начатый на месте at: сразу за его «>». Знак внутри кавычек не в счёт. -1 — не кончается
function tagEnd(html, at) {
  let quote = ''
  for (let i = at; i < html.length; i++) {
    const mark = html[i]
    if (quote !== '') {
      if (mark === quote) quote = ''
    } else if (mark === '>') return i + 1
    else if ((mark === '"' || mark === "'") && /[=\s]/.test(html[i - 1])) quote = mark
  }
  return -1
}

// Заголовок и пометки <meta> из начала страницы. Каждый знак просматривается один раз, как бы страница ни была составлена
function headOf(html) {
  const meta = new Map()
  let title = ''
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at)) {
    if (html.startsWith('<!--', at)) {
      const end = html.indexOf('-->', at + 4)
      if (end === -1) break
      at = end + 3
      continue
    }
    const found = /^<(\/?)([a-z][a-z0-9]{0,20})(?=[\s/>])/i.exec(html.slice(at, at + 24))
    if (found === null) {
      at++
      continue
    }
    const name = found[2].toLowerCase()
    // Дальше разметки для карточек нет
    if (name === 'body' || (found[1] !== '' && name === 'head')) break
    const end = tagEnd(html, at + found[0].length)
    if (end === -1) break
    const tag = html.slice(at, Math.min(end, at + MAX_TAG))
    at = end
    if (found[1] !== '') continue
    if (name === 'meta') {
      const all = attributes(tag)
      const key = (all.get('property') ?? all.get('name') ?? '').toLowerCase()
      const content = (all.get('content') ?? '').trim()
      if (key !== '' && content !== '' && !meta.has(key)) meta.set(key, content)
    } else if (['title', 'script', 'style', 'noscript', 'template'].includes(name)) {
      // Внутри них не разметка, а в скриптах встречаются и строки, похожие на неё
      const close = new RegExp('</' + name, 'gi')
      close.lastIndex = end
      const last = close.exec(html)
      if (last === null) break
      if (name === 'title' && title === '') title = decode(html.slice(end, Math.min(last.index, end + MAX_TAG)))
      at = last.index
    }
  }
  return { meta, title }
}

// Полный адрес картинки: на странице он бывает и от корня сайта, и от самой страницы. null — не адрес.
function resolve(link, page) {
  const origin = /^(https?:)\/\/[^/?#]+/i.exec(page)
  if (origin === null || link === '' || /[\s\\]/.test(link)) return null
  if (/^https?:\/\//i.test(link)) return link
  if (link.startsWith('//')) return origin[1] + link
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return null
  if (link.startsWith('/')) return origin[0] + link
  const path = page.slice(origin[0].length).replace(/[?#].*$/, '')
  return origin[0] + (path.slice(0, path.lastIndexOf('/') + 1) || '/') + link
}

// Что сказано на странице: { title, text, image }; image — адрес картинки или null
function parse(html, page) {
  const { meta, title: plain } = headOf(html)
  const first = (...names) => names.map((name) => meta.get(name)).find((value) => value !== undefined) ?? ''
  const title = line(first('og:title', 'twitter:title') || plain, MAX_TITLE)
  const text = line(first('og:description', 'twitter:description', 'description'), MAX_TEXT)
  return { title, text: text === title ? '' : text, image: resolve(first('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'), page) }
}

// Ждёт не дольше ms
async function within(ms, work) {
  let timer = null
  const late = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(t('страница не открылась вовремя'))), ms)
  })
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}

class Previews {
  // web, кто загружает (только по https, даже если в адресе http):
  //   page(url)      страница { url, mime, html }: url — куда привели переадресации; html — null, если это не страница
  //   picture(url)   картинка в том виде, в каком её ждёт окно; null — не вышло
  constructor({ web, log = () => {}, pictureLimit = PICTURE_LIMIT }) {
    this.web = web
    this.log = log
    this.pictureLimit = pictureLimit
    this.known = new Map() // адрес -> обещание
  }

  // Превью страницы по адресу url: { title, text, picture } или null — показать нечего
  find(url) {
    const hit = this.known.get(url)
    if (hit !== undefined) return hit
    const found = this._find(url).catch((err) => {
      this.log('превью не вышло: ' + err.message)
      this.known.delete(url) // связи могло не быть: в другой раз попробуем снова
      return null
    })
    this.known.set(url, found)
    for (const old of this.known.keys()) {
      if (this.known.size <= KEEP) break
      this.known.delete(old)
    }
    return found
  }

  async _find(url) {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new Error(t('это не адрес страницы'))
    return within(LIMIT, this._load(url, Date.now() + LIMIT))
  }

  // end — когда человек перестанет ждать
  async _load(url, end) {
    const page = await this.web.page(url)
    // Ссылка прямо на картинку
    if (/^image\//i.test(page.mime)) {
      const picture = await this.web.picture(page.url)
      return picture === null ? null : { title: '', text: '', picture }
    }
    if (page.html === null) return null
    const { title, text, image } = parse(page.html, page.url)
    let picture = null
    if (image !== null) {
      try {
        picture = await within(Math.min(this.pictureLimit, end - Date.now() - 100), this.web.picture(image))
      } catch {
        // Останется заголовок. Помнить такое превью незачем: в другой раз картинка может и прийти
        this.known.delete(url)
      }
    }
    return title === '' && picture === null ? null : { title, text, picture }
  }

  // Человек закрыл Kot кодом: о чём он писал, помнить незачем
  clear() {
    this.known.clear()
  }
}

module.exports = { Previews, parse, resolve, decode }
