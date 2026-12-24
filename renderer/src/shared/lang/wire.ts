import { LANG } from './language'
import { t } from './t'

// Слова, которые Kot сам вписывает в сообщение: название стикера, «Голосовое сообщение» в цитате, «Список дел».
// По ним записи узнают другие сборки и поиск, поэтому внутри сообщения они всегда русские (core/notes.js,
// core/cards.js), а на экран выходят на языке окна. Слова человека не трогаем: метка должна совпасть целиком
const FIXED: [RegExp, () => string][] = [
  [/^\u{1F3A4} Голосовое сообщение(?=$|\n)/u, () => '\u{1F3A4} ' + t('Голосовое сообщение')],
  [/^☑\uFE0F Список дел(?=$|\n| [☐☑])/u, () => '☑\uFE0F ' + t('Список дел')],
  [/^\u{1F3AC} Гифка(?=$|\n)/u, () => '\u{1F3AC} ' + t('Гифка')]
]
const STICKER = /^\u{1F431} Стикер: (.+)$/u

// Подпись, с которой уходит свой стикер (core/stickertext.js). По ней он и узнаётся: рисунок — картинка того же
// сообщения, а сама подпись не показывается
const OWN_STICKER = '\u{1F431} Свой стикер'
export const isOwnSticker = (text: string, image: boolean) => image && text === OWN_STICKER

export function spoken(text: string): string {
  if (LANG === 'ru') return text
  const sticker = STICKER.exec(text)
  if (sticker !== null) return '\u{1F431} ' + t('Стикер: {label}', { label: t(sticker[1]) })
  const fixed = FIXED.find(([words]) => words.test(text))
  return fixed === undefined ? text : text.replace(fixed[0], fixed[1])
}

// То же для найденного, где отмечены места: начало стало другой длины, и отметки за ним сдвигаются
export function spokenFound<T extends { text: string; marks: [number, number][] }>(found: T): T {
  const text = spoken(found.text)
  if (text === found.text) return found
  const shift = text.length - found.text.length
  let same = 0
  while (same < found.text.length && found.text.at(-1 - same) === text.at(-1 - same)) same++
  const from = found.text.length - same
  return { ...found, text, marks: found.marks.filter(([start]) => start >= from).map(([start, end]): [number, number] => [start + shift, end + shift]) }
}
