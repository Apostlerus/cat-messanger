import { cx } from '../lib/cx'
import s from './Avatar.module.css'

interface Props {
  // От чего зависит цвет: у одного и того же зерна цвет всегда один. null — цвет по умолчанию
  seed: string | null
  // Имя, из которого берутся буквы. Пустое — буквами станут два первых знака зерна
  name: string
  size?: number
  // Обвести цветом: человек сейчас говорит
  active?: boolean
}

// Цвет кружка зависит от зерна (в приложении это адрес): человек всегда одного цвета, как бы он ни назвался
function hue(text: string | null): number {
  if (text === null) return 210
  let sum = 0
  for (let i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) % 360
  return sum
}

// Буквы в кружке: первые буквы первых двух слов имени, а без имени — два первых знака зерна
function letters(name: string, seed: string | null): string {
  const words = name.split(' ').filter((word) => word !== '')
  if (words.length > 0) {
    return words
      .slice(0, 2)
      .map((word) => Array.from(word)[0])
      .join('')
      .toUpperCase()
  }
  return seed === null ? '?' : seed.slice(0, 2).toUpperCase()
}

// Кружок вместо фотографии: цвет от зерна, буквы от имени
export function Avatar({ seed, name, size = 48, active = false }: Props) {
  const color = hue(seed)
  return (
    <span
      className={cx(s.root, active && s.active)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        background: `linear-gradient(180deg, hsl(${color} 62% 62%), hsl(${color} 58% 46%))`
      }}
      aria-hidden="true"
      data-testid="avatar"
    >
      {letters(name, seed)}
    </span>
  )
}
