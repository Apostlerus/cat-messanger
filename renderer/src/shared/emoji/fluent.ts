// Объёмные смайлики Fluent Emoji 3D от Microsoft (лицензия MIT, текст едет со сборкой: renderer/public/licenses/fluent-emoji.txt).
// В приложении только смайлики из панели, уменьшенные до 72×72 и сжатые в WebP.
// Имя файла — коды знаков через дефис, без признака цветного вида (fe0f)
const FILES = import.meta.glob<string>('./fluent/*.webp', { eager: true, query: '?no-inline', import: 'default' })

const BY_KEY = new Map(Object.entries(FILES).map(([file, url]) => [file.slice('./fluent/'.length, -'.webp'.length), url]))

const keyOf = (emoji: string) =>
  [...emoji]
    .filter((char) => char !== '️')
    .map((char) => (char.codePointAt(0) ?? 0).toString(16))
    .join('-')

// Картинка смайлика; null — такого в наборе нет, его рисует Windows
export const fluentUrl = (emoji: string): string | null => BY_KEY.get(keyOf(emoji)) ?? null
