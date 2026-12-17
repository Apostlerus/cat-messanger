import { type ComponentProps, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './Attachment.module.css'

interface AttachmentProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  // Круглая кнопка слева: что в ней нарисовано и что она делает. Без onAct это просто значок
  icon: ReactNode
  iconLabel: string
  onAct?: () => void
  // Сколько уже сделано, от 0 до 1: вокруг кнопки идёт кольцо. null — кольца нет
  progress?: number | null
  // Верхняя строка (имя файла) и нижняя (размер, состояние)
  title: ReactNode
  meta: ReactNode
  // Действия под строками: ссылки-кнопки AttachmentAction
  actions?: ReactNode
}

// Вложение в пузыре или над полем ввода: круглая кнопка, имя, подпись и действия.
// Из чего оно — файл, голосовое — решает тот, кто его собирает
export function Attachment({ icon, iconLabel, onAct, progress = null, title, meta, actions, className, ...rest }: AttachmentProps) {
  const ring = progress === null ? null : Math.max(0, Math.min(1, progress))
  return (
    <div className={cx(s.root, className)} {...rest}>
      <button type="button" className={cx(s.icon, onAct === undefined && s.still)} title={iconLabel} aria-label={iconLabel} disabled={onAct === undefined} onClick={onAct}>
        {icon}
        {ring !== null && (
          <svg className={s.ring} viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r="22" pathLength={100} strokeDasharray={ring * 100 + ' 100'} />
          </svg>
        )}
      </button>
      <div className={s.body}>
        <div className={s.title}>{title}</div>
        <div className={s.meta}>{meta}</div>
        {actions !== undefined && <div className={s.actions}>{actions}</div>}
      </div>
    </div>
  )
}

// Действие под вложением: короткое слово цветом ссылки
export function AttachmentAction({ className, type = 'button', ...rest }: ComponentProps<'button'>) {
  return <button type={type} className={cx(s.action, className)} {...rest} />
}

interface WaveformProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> {
  // Громкость по долям записи, каждая от 0 до 31
  bars: number[]
  // Сколько уже прослушано, от 0 до 1
  value: number
  // Нажали на полоску: перейти к этой доле записи (от 0 до 1)
  onSeek?: (fraction: number) => void
  label: string
}

// Полоска громкости голосового сообщения: прослушанное цветом ссылки, остальное бледнее
export function Waveform({ bars, value, onSeek, label, className, ...rest }: WaveformProps) {
  const shown = bars.length > 0 ? bars : new Array(40).fill(4)
  const played = Math.round(Math.max(0, Math.min(1, value)) * shown.length)
  return (
    <div
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      tabIndex={onSeek === undefined ? -1 : 0}
      className={cx(s.wave, onSeek !== undefined && s.seekable, className)}
      onClick={(evt) => {
        if (onSeek === undefined) return
        const box = evt.currentTarget.getBoundingClientRect()
        onSeek(Math.max(0, Math.min(1, (evt.clientX - box.left) / box.width)))
      }}
      onKeyDown={(evt) => {
        if (onSeek === undefined) return
        if (evt.key === 'ArrowRight') onSeek(Math.min(1, value + 0.05))
        if (evt.key === 'ArrowLeft') onSeek(Math.max(0, value - 0.05))
      }}
      {...rest}
    >
      {shown.map((bar, i) => (
        <span key={i} className={cx(s.bar, i < played && s.played)} style={{ height: 3 + Math.round((Math.max(0, Math.min(31, bar)) / 31) * 21) + 'px' }} />
      ))}
    </div>
  )
}
