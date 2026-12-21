// Ссылки в тексте сообщения: где они стоят и какой адрес открывают.
//
// Текст чужой, поэтому ссылкой становится не всё, что на неё похоже:
//   - адрес с именем перед ним (https://google.com@сайт) — так один сайт выдают за другой;
//   - имя сайта, где латинские и русские буквы вперемешку, или русское имя в латинской зоне: «аpple.com» с русской «а»;
//   - знаки, которых не видно или которые меняют направление письма, в адрес не входят.
// Без https:// и www. ссылкой считается только адрес в известной зоне: «readme.md» и «т.е» — это текст.

export interface LinkSpan {
  // Место в тексте: [start, end) в единицах строки JavaScript
  start: number
  end: number
  // Как написано в сообщении и какой адрес открыть
  text: string
  url: string
}

const ZONES = new Set(
  (
    'com ru org net рф рус бел укр москва дети su io me be gg tv dev app ai co cc im to ly info biz pro xyz club site online store shop blog news live team tech media ' +
    'by kz ua uz am ge az kg md lv lt ee pl de fr es uk eu cz fi se nl ch tr il cn jp us gov edu'
  ).split(' ')
)
// md — ещё и окончание файлов: «readme.md» ссылкой не считается
ZONES.delete('md')

const MAX = 2048
const CYRILLIC = /^[\u0400-\u04ff0-9-]+$/
const LATIN = /^[a-z0-9_-]+$/i
const HAS_CYRILLIC = /[\u0400-\u04ff]/
const IP = /^\d{1,3}(?:\.\d{1,3}){3}$/
// Слово, которое может оказаться адресом. Каждое слово просматривается один раз, как бы ни был составлен текст
const WORD =
  /(https?:\/\/)?([a-z0-9_\u0400-\u04ff][a-z0-9_.\-\u0400-\u04ff]*)(?::\d{2,5})?(?:[/?#][^\s<>"«»\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]*)?/gi

// Знаки препинания в конце — уже не адрес: «Смотри habr.com.» и «(habr.com)»; скобка остаётся, если открылась внутри него
function trimmed(text: string): string {
  let end = text.length
  const count = (mark: string) => text.slice(0, end).split(mark).length - 1
  while (end > 0) {
    const last = text[end - 1]
    const open = last === ')' ? '(' : last === ']' ? '[' : last === '}' ? '{' : ''
    if (open === '' ? !'.,:;!?…\'”’*'.includes(last) : count(open) >= count(last)) break
    end--
  }
  return text.slice(0, end)
}

// Можно ли считать это именем сайта. free — перед ним нет ни https://, ни www.: зона должна быть известной
function isHost(host: string, free: boolean): boolean {
  if (!free && (host === 'localhost' || IP.test(host))) return true
  const labels = host.split('.')
  const zone = labels[labels.length - 1]
  if (labels.length < 2 || labels.length > 10) return false
  if (labels.some((one) => one === '' || one.length > 63 || one.startsWith('-') || one.endsWith('-') || !(LATIN.test(one) || CYRILLIC.test(one)))) return false
  if (HAS_CYRILLIC.test(host) && !HAS_CYRILLIC.test(zone)) return false
  if (free) return ZONES.has(zone.toLowerCase()) && !host.includes('_')
  return /^(?:[a-z]{2,}|[\u0400-\u04ff]{2,}|xn--[a-z0-9-]+)$/i.test(zone)
}

export function linkSpans(text: string): LinkSpan[] {
  const out: LinkSpan[] = []
  if (!text.includes('.') && !text.includes('://')) return out
  for (const found of text.matchAll(WORD)) {
    const start = found.index ?? 0
    // Почта, путь к файлу, кусок слова или слово, в середине которого стоит невидимый знак
    if (/[@/\\.\-\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/.test(text[start - 1] ?? ' ') || text[start + found[0].length] === '@') continue
    if (found[0].length > MAX) continue
    const link = trimmed(found[0])
    const scheme = found[1] ?? ''
    if (link.length <= scheme.length) continue
    const host = link.slice(scheme.length).replace(/[:/?#].*$/s, '')
    if (!isHost(host, scheme === '' && !/^www\./i.test(host))) continue
    out.push({ start, end: start + link.length, text: link, url: scheme === '' ? 'https://' + link : link })
  }
  return out
}

// Имя сайта для человека: без https:// и www.
export function hostOf(url: string): string {
  const found = /^https?:\/\/([^/?#:]+)/i.exec(url)
  return found === null ? '' : found[1].toLowerCase().replace(/^www\./, '')
}
