import { type ComponentProps, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './Surface.module.css'

// Длинная строка, которую копируют целиком: адрес, приглашение, запрос. Нажатие выделяет её всю
export function Code({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <code className={cx(s.code, className)} {...rest} />
}

interface NoticeProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section'
  // Цвет полосы слева: warning — напоминание, accent — пояснение, danger — запрет; plain — без полосы
  tone?: 'plain' | 'accent' | 'warning' | 'danger'
}

// Полоса с сообщением во всю ширину колонки: под ней тонкая линия, слева цветная полоса по смыслу
export function Notice({ as: Tag = 'div', tone = 'plain', className, ...rest }: NoticeProps) {
  return <Tag className={cx(s.notice, s['notice-' + tone], className)} {...rest} />
}

// Сплошная цветная полоса: приложение не может работать дальше
export function Banner({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.banner, className)} {...rest} />
}

interface PillProps extends HTMLAttributes<HTMLElement> {
  as?: 'p' | 'span' | 'div'
  weight?: 'normal' | 'medium'
  // s — служебная надпись; m — размером с обычный текст
  size?: 's' | 'm'
}

// Надпись на тёмной подложке: её читают поверх обоев (день в ленте, подсказка в пустом окне)
export function Pill({ as: Tag = 'span', weight = 'medium', size = 's', className, ...rest }: PillProps) {
  return <Tag className={cx(s.pill, weight === 'normal' && s.pillNormal, size === 'm' && s.pillM, className)} {...rest} />
}

interface WallpaperProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'main'
  // Во всё окно; содержимое стоит столбцом
  page?: boolean
}

// Область с обоями: фон под лентой и под первым запуском
export function Wallpaper({ as: Tag = 'div', page = false, className, ...rest }: WallpaperProps) {
  return <Tag className={cx(s.wallpaper, page && s.wallpaperPage, className)} {...rest} />
}

interface MiddleProps extends HTMLAttributes<HTMLDivElement> {
  // Что стоит прямо над содержимым. Пока места хватает, посередине само содержимое, а не оба вместе
  above?: ReactNode
}

// Содержимое посередине всего свободного места в столбце. Не помещается — прокручивается
export function Middle({ above, className, children, ...rest }: MiddleProps) {
  return (
    <div className={cx(s.middle, className)} {...rest}>
      {above !== undefined && <div className={s.middleAbove}>{above}</div>}
      {children}
    </div>
  )
}

// Тёмное место под видео. Картинку, подписи и кнопки поверх неё расставляет тот, кто его показывает
export function Stage({ className, ...rest }: ComponentProps<'div'>) {
  return <div className={cx(s.stage, className)} {...rest} />
}

interface BarProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'header' | 'footer'
  // С какой стороны линия, отделяющая полосу от соседей
  edge?: 'none' | 'top' | 'bottom'
  // bar — высота верхних полос окна; auto — по содержимому
  height?: 'auto' | 'bar'
  // Как элементы стоят по вертикали: посередине или по нижнему краю (поле ввода растёт вверх)
  align?: 'center' | 'end'
}

// Полоса во всю ширину колонки, элементы в ней стоят в ряд: шапка, строка ввода, полоска над ней
export function Bar({ as: Tag = 'div', edge = 'none', height = 'auto', align = 'center', className, ...rest }: BarProps) {
  return <Tag className={cx(s.bar, s['bar-' + edge], height === 'bar' && s.barTall, align === 'end' && s.barEnd, className)} {...rest} />
}

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  // outlined — рамка, для строк списка; elevated — тень, для отдельной карточки посреди экрана
  variant?: 'outlined' | 'elevated'
  // warning — рамка цветом предупреждения
  tone?: 'default' | 'warning'
}

export function Card({ variant = 'outlined', tone = 'default', className, ...rest }: CardProps) {
  return <div className={cx(s.card, s['card-' + variant], tone === 'warning' && s.cardWarning, className)} {...rest} />
}

// Всплывающая панель: фон, тень и скругление. Где она стоит, решает тот, кто её показывает
export function Popover({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.popover, className)} {...rest} />
}

type RowProps = ({ as?: 'div' } & ComponentProps<'div'>) | ({ as: 'form' } & ComponentProps<'form'>)

// Несколько элементов в строку с переносом: кнопка и пояснение, поле и кнопка
export function Row(props: RowProps) {
  if (props.as === 'form') {
    const { as: _as, className, ...rest } = props
    return <form className={cx(s.row, className)} {...rest} />
  }
  const { as: _as, className, ...rest } = props
  return <div className={cx(s.row, className)} {...rest} />
}
