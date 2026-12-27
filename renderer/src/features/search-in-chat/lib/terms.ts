// Слова запроса и текст для сравнения — по тем же правилам, что у ядра (core/search.js): строчные буквы,
// «ё» как «е», длина и места знаков те же, что у исходного текста. Тогда место слова в сравниваемом тексте —
// то же место в тексте на экране
export function fold(text: string): string {
  let out = ''
  for (const ch of text) {
    let low = ch.toLowerCase()
    if (low === 'ё') low = 'е'
    out += low.length === ch.length ? low : ch
  }
  return out
}

// Где в тексте стоят слова запроса: [начало, конец) по порядку. Задевшие друг друга места слиты
export function placesOf(text: string, terms: string[]): [from: number, to: number][] {
  const folded = fold(text)
  const found: [number, number][] = []
  for (const term of terms) {
    for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + term.length)) found.push([at, at + term.length])
  }
  found.sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  for (const [from, to] of found) {
    const last = out[out.length - 1]
    if (last !== undefined && from <= last[1]) last[1] = Math.max(last[1], to)
    else out.push([from, to])
  }
  return out
}

// Самый короткий запрос, по которому ядро ищет
const SHORTEST = 2

// Слова запроса в виде для сравнения. Пустой список — искать нечего
export function termsOf(query: string): string[] {
  const terms = fold(query).split(/\s+/).filter(Boolean)
  return terms.join('').length < SHORTEST ? [] : terms
}
