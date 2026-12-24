import { type CSSProperties, type ReactNode } from 'react'
import { t } from '@/shared/lang'
import { MailIcon } from '../icons'
import { cx } from '../lib/cx'
import { hue } from '../lib/hue'
import s from './Avatar.module.css'

// Состояние человека: точка у кружка. null — точки нет (человек не на связи)
type State = 'online' | 'away' | 'busy' | 'dnd'

// Фотография в кружке. crop — квадрат картинки в её точках, который показывать; null — показать всю, по центру
interface Photo {
  url: string
  width: number
  height: number
  crop: { x: number; y: number; side: number } | null
}

interface Props {
  // От чего зависит цвет: у одного и того же зерна цвет всегда один. null — цвет по умолчанию
  seed: string | null
  // Имя, из которого берутся буквы. Пустое — буквами станут два первых знака зерна
  name: string
  size?: number
  // Обвести цветом: человек сейчас говорит
  active?: boolean
  // Фотография вместо букв; null — букв достаточно
  photo?: Photo | null
  state?: State | null
  // Конверт вверху справа: пришло новое. Точка состояния стоит внизу, они не мешают друг другу
  mail?: boolean
  // Значок вместо букв, на главном цвете темы: кружок не человека, а места («Сохранённые»)
  icon?: ReactNode
}

const STATE_TITLES: Record<State, string> = { online: t('в сети'), away: t('нет на месте'), busy: t('много дел'), dnd: t('не беспокоить') }

// Буквы в кружке: первые буквы первых двух слов имени; скобки, кавычки и прочие знаки не в счёт: «Боря (работа)» — «БР».
// Букв в имени нет — его первый знак (например, смайлик), имени нет — два первых знака зерна
function letters(name: string, seed: string | null): string {
  const firsts = name.split(' ').flatMap((word) => word.match(/[\p{L}\p{N}]/u) ?? [])
  if (firsts.length > 0) return firsts.slice(0, 2).join('').toUpperCase()
  const [sign] = Array.from(name.trim())
  if (sign !== undefined) return sign
  return seed === null ? '?' : seed.slice(0, 2).toUpperCase()
}

// Где стоит картинка, чтобы в кружок попал квадрат crop. Проценты считаются от стороны кружка.
// Анимацию так и показывают: её не пережимали, а режут здесь
function placed({ width, height, crop }: Photo): CSSProperties {
  if (crop === null) return { inset: 0, width: '100%', height: '100%', objectFit: 'cover' }
  const k = 100 / crop.side
  return { left: -crop.x * k + '%', top: -crop.y * k + '%', width: width * k + '%', height: height * k + '%' }
}

// Точка состояния сама по себе: в списке состояний, где выбирают своё
export function PresenceDot({ state, size = 12 }: { state: State; size?: number }) {
  return <span className={cx(s.dot, s.alone, s[state])} style={{ width: size, height: size }} />
}

// Кружок человека: фотография, а без неё — цвет от зерна и буквы от имени. Точка внизу справа — его состояние,
// конверт вверху справа — пришло новое
export function Avatar({ seed, name, size = 48, active = false, photo = null, state = null, mail = false, icon }: Props) {
  const color = hue(seed)
  const dot = Math.max(8, Math.round(size * 0.26))
  const badge = Math.max(14, Math.round(size * 0.44))
  return (
    <span
      className={cx(s.root, active && s.active, icon !== undefined && s.special)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        ...(icon === undefined ? { background: `linear-gradient(180deg, hsl(${color} 62% 62%), hsl(${color} 58% 46%))` } : {})
      }}
      aria-hidden="true"
      data-testid="avatar"
      data-photo={photo === null ? undefined : 'yes'}
      data-state={state ?? undefined}
    >
      {icon !== undefined ? (
        icon
      ) : photo === null ? (
        letters(name, seed)
      ) : (
        <span className={s.photo}>
          <img src={photo.url} alt="" draggable={false} className={s.image} style={placed(photo)} data-testid="avatar-image" />
        </span>
      )}
      {state !== null && <span className={cx(s.dot, s[state])} style={{ width: dot, height: dot }} title={STATE_TITLES[state]} data-testid="avatar-state" />}
      {mail && (
        <span className={s.mail} style={{ width: badge, height: badge }} title={t('Новые сообщения')} data-testid="avatar-mail">
          <MailIcon size={Math.round(badge * 0.68)} />
        </span>
      )}
    </span>
  )
}
