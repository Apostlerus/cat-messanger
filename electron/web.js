// Загружает страницу и картинку для превью ссылки (electron/previews.js) на компьютере.
//
// Загружает Chromium, поэтому прокси системы учитывается, как в браузере. Но это не браузер человека: своя сессия без
// кукисов и без следа на диске, на странице ничего не выполняется, и о том, что это Kot, сайт не узнаёт.
//
// Ссылку человек мог получить от кого угодно, а загружает её его компьютер. Поэтому адреса своей сети (роутер, принтер,
// этот же компьютер) не загружаются, и после переадресации тоже: иначе чужая страница заставила бы Kot к ним обратиться.
const net = require('net')
const { bearable } = require('../core/imagesize')
const { t } = require('../core/lang')

const MAX_PAGE = 2 * 1024 * 1024
const MAX_PICTURE = 6 * 1024 * 1024
const MAX_HOPS = 6
const AGENT = 'Mozilla/5.0'

const SIGNS = [
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/gif', [0x47, 0x49, 0x46, 0x38]],
  ['image/webp', [0x52, 0x49, 0x46, 0x46]]
]
const pictureMime = (bytes) => SIGNS.find(([, sign]) => sign.every((byte, i) => bytes[i] === byte))?.[0] ?? null

// Адрес чужого компьютера в интернете, а не этого и не своей сети. 198.18/15 сюда не входит: такие адреса выдаёт вместо
// настоящих программа VPN, и через неё страница открывается
function isOutside(ip) {
  const plain = ip.replace(/^\[|\]$/g, '').replace(/%.*$/, '').toLowerCase()
  if (net.isIPv4(plain)) {
    const [a, b, c] = plain.split('.').map(Number)
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false
    if ((a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168)) return false
    return !(a === 192 && b === 0 && c === 0)
  }
  if (!net.isIPv6(plain)) return false
  // Адрес IPv4 внутри IPv6 разворачивается в обычный
  const inner = /^(?:0*:)*(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(plain)
  if (inner !== null) return isOutside(inner[1])
  const words = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(plain)
  if (words !== null) {
    const [high, low] = [parseInt(words[1], 16), parseInt(words[2], 16)]
    return isOutside([high >> 8, high & 255, low >> 8, low & 255].join('.'))
  }
  // Обычные адреса интернета начинаются с 2 или 3
  return /^[23][0-9a-f]{3}:/.test(plain)
}

class Web {
  // request   net.request Electron
  // session   () => сессия для загрузок
  // local     разрешить адреса этого компьютера: только для проверок
  constructor({ request, session, local = false }) {
    this.request = request
    this.session = session
    this.local = local
    this.ready = null
  }

  _session() {
    if (this.ready === null) {
      this.ready = this.session()
      this.ready.setUserAgent(AGENT, 'ru,en')
    }
    return this.ready
  }

  // Открытым текстом ничего не загружается: http становится https
  _safe(url) {
    const at = new URL(url)
    if (at.protocol === 'http:' && !(this.local && at.hostname === '127.0.0.1')) at.protocol = 'https:'
    return at.href
  }

  // Можно ли обратиться по этому адресу
  async _check(url) {
    const { protocol, hostname, port, username, password } = new URL(url)
    if (this.local && hostname === '127.0.0.1') return
    if (protocol !== 'https:' || (port !== '' && port !== '443')) throw new Error(t('загружаются только обычные страницы https'))
    if (username !== '' || password !== '') throw new Error(t('в адресе имя и пароль'))
    if (net.isIP(hostname.replace(/^\[|\]$/g, '')) !== 0) {
      if (!isOutside(hostname)) throw new Error(t('это адрес своей сети'))
      return
    }
    if (!hostname.includes('.') || /\.(local|localhost|internal|lan|home|arpa)\.?$/i.test(hostname)) throw new Error(t('это адрес своей сети'))
    // Через прокси имя превращает в адрес он, а не этот компьютер
    if ((await this._session().resolveProxy(url)) !== 'DIRECT') return
    const { endpoints } = await this._session().resolveHost(hostname)
    if (endpoints.length === 0 || !endpoints.every(({ address }) => isOutside(address))) throw new Error(t('это адрес своей сети'))
  }

  // Одно обращение: { to } — переадресация, { mime, bytes } — содержимое. enough(кусок) — дальше можно не читать
  _once(url, accept, limit, enough) {
    return new Promise((resolve, reject) => {
      const request = this.request({ url, session: this._session(), redirect: 'manual', credentials: 'omit', cache: 'no-store' })
      const stop = (settle, value) => {
        settle(value)
        request.abort()
      }
      request.setHeader('Accept', accept)
      request.on('error', reject)
      request.on('abort', () => reject(new Error(t('загрузка прервана'))))
      request.on('redirect', (status, method, to) => stop(resolve, { to }))
      request.on('response', (response) => {
        const header = response.headers['content-type']
        const mime = String(Array.isArray(header) ? header[0] : (header ?? '')).toLowerCase()
        if (response.statusCode !== 200) return stop(reject, new Error(t('сайт ответил {statusCode}', { statusCode: response.statusCode })))
        const parts = []
        let size = 0
        const done = () => resolve({ mime, bytes: Buffer.concat(parts) })
        response.on('data', (chunk) => {
          parts.push(chunk)
          size += chunk.byteLength
          if (size > limit) return stop(reject, new Error(t('слишком большой ответ')))
          if (enough(mime, chunk)) stop(resolve, { mime, bytes: Buffer.concat(parts) })
        })
        response.on('end', done)
        response.on('error', reject)
      })
      request.end()
    })
  }

  async _get(url, accept, limit, enough = () => false) {
    for (let hop = 0, at = this._safe(url); hop < MAX_HOPS; hop++) {
      await this._check(at)
      const answer = await this._once(at, accept, limit, enough)
      if (answer.to === undefined) return { url: at, ...answer }
      at = this._safe(new URL(answer.to, at).href)
    }
    throw new Error(t('слишком много переадресаций'))
  }

  async page(url) {
    // У страницы нужен только верх, до </head>: дальше разметки для карточек нет. А если это не страница, само
    // содержимое не нужно вовсе, довольно узнать вид
    let size = 0
    const enough = (mime, chunk) => !/^(text\/html|application\/xhtml)/.test(mime) || (size += chunk.byteLength) >= MAX_PAGE || chunk.includes('</head')
    const { url: at, mime, bytes } = await this._get(url, 'text/html,application/xhtml+xml', Infinity, enough)
    if (!/^(text\/html|application\/xhtml)/.test(mime)) return { url: at, mime, html: null }
    const said = /charset\s*=\s*["']?([\w-]+)/i.exec(mime) ?? /charset\s*=\s*["']?([\w-]+)/i.exec(bytes.subarray(0, 4096).toString('latin1'))
    let decoder
    try {
      decoder = new TextDecoder(said === null ? 'utf-8' : said[1])
    } catch {
      decoder = new TextDecoder('utf-8')
    }
    return { url: at, mime, html: decoder.decode(bytes) }
  }

  // Картинка как есть: { mime, data }. Уменьшает её окно. Та, в которой слишком много точек, до него не доходит
  async picture(url) {
    const { bytes } = await this._get(url, 'image/jpeg,image/png,image/webp,image/gif', MAX_PICTURE)
    const mime = pictureMime(bytes)
    return mime === null || !bearable(bytes, mime) ? null : { mime, data: bytes.toString('base64') }
  }
}

module.exports = { Web, isOutside }
