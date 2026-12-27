// Цвета сверх основных: на компьютере свой цвет выбирают в окошке самой страницы, а у телефона такого нет. Столбец —
// цвет, строка — светлее или темнее; последний столбец серый
const HUES = [0, 25, 45, 90, 150, 185, 215, 260, 320]
const LIGHTS = [82, 66, 50, 36, 22]

const hex = (value: number) => Math.round(255 * value).toString(16).padStart(2, '0')

function toHex(hue: number, saturation: number, light: number): string {
  const spread = saturation * Math.min(light, 1 - light)
  const channel = (shift: number) => {
    const at = (shift + hue / 30) % 12
    return hex(light - spread * Math.max(-1, Math.min(at - 3, 9 - at, 1)))
  }
  return '#' + channel(0) + channel(8) + channel(4)
}

export const SHADES: string[][] = LIGHTS.map((light) => [...HUES.map((hue) => toHex(hue, 0.78, light / 100)), toHex(0, 0, light / 100)])
