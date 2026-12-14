// Цвет человека: зависит от зерна (в приложении это адрес), поэтому у одного и того же всегда один,
// как бы он ни назвался. Ответ — угол на цветовом круге. null — цвет по умолчанию
export function hue(seed: string | null): number {
  if (seed === null) return 210
  let sum = 0
  for (let i = 0; i < seed.length; i++) sum = (sum * 31 + seed.charCodeAt(i)) % 360
  return sum
}
