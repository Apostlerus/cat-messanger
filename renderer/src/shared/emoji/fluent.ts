import { fluentPicture } from './pictures'

// Объёмные смайлики Fluent Emoji 3D от Microsoft (лицензия MIT, текст едет со сборкой: renderer/public/licenses/fluent-emoji.txt).
// В приложении только смайлики из панели: в окне уменьшенные до 72×72, на телефоне — 256×256, экран у него подробнее.
// Имя файла — коды знаков через дефис, без признака цветного вида (fe0f)
const nameOf = (emoji: string) =>
  [...emoji]
    .filter((char) => char !== '\uFE0F')
    .map((char) => (char.codePointAt(0) ?? 0).toString(16))
    .join('-')

// Картинка смайлика; null — такого в наборе нет, его рисует сама система
export const fluentUrl = (emoji: string): string | null => fluentPicture(nameOf(emoji)) ?? null
