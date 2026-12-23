// Перевод надписей. Надпись в коде написана по-русски, она же и ключ: t('Закрыть'). Перевод лежит в en.json.
// Нет его — надпись останется русской, а npm run lang скажет, чего не хватает.
//
//   t('Ответ: {name}', { name })                         подстановка
//   t('Ответить', { context: 'сообщение' })              одно русское слово, а английских два: Reply и Answer
//   plural(5, '{n} чат|{n} чата|{n} чатов')              число со словом: 1, 3 и 12; в английском форм две
//
// Пробелы по краям в словарь не входят: у куска фразы они остаются на своём месте.
// Такие же правила у ядра и главного процесса (core/lang.js).
import en from './en.json'
import { LANG } from './language'

type Values = Record<string, string | number | null>

const WORDS: Record<string, string> = LANG === 'en' ? en : {}

const fill = (text: string, values: Values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : all))

function translated(text: string, context?: string | number | null): string {
  if (LANG === 'ru') return text
  const word = text.trim()
  const key = context === undefined ? word : word + ' [' + context + ']'
  if (!Object.hasOwn(WORDS, key)) return text
  const at = text.indexOf(word)
  return text.slice(0, at) + WORDS[key] + text.slice(at + word.length)
}

export const t = (text: string, values?: Values) => (values === undefined ? translated(text) : fill(translated(text, values.context), values))

export function plural(n: number, forms: string, values: Values = {}): string {
  const words = translated(forms).split('|')
  const ones = n % 10
  const tens = n % 100
  const few = ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)
  const form = words.length === 2 ? Number(n !== 1) : ones === 1 && tens !== 11 ? 0 : few ? 1 : 2
  return fill(words[form], { n, ...values })
}
