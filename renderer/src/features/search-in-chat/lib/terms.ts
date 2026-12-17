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

// Самый короткий запрос, по которому ядро ищет
const SHORTEST = 2

// Слова запроса в виде для сравнения. Пустой список — искать нечего
export function termsOf(query: string): string[] {
  const terms = fold(query).split(/\s+/).filter(Boolean)
  return terms.join('').length < SHORTEST ? [] : terms
}
