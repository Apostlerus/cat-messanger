import { useContext, type ComponentProps } from 'react'
import { cx } from '../lib/cx'
import { InMenu } from '../Menu/inMenu'
import s from './Clickable.module.css'

// Кнопка без своего вида: нажимаемая область, которую оформляет тот, кто её ставит
export function Clickable({ type = 'button', className, ...rest }: ComponentProps<'button'>) {
  return <button type={type} className={cx(s.root, className)} {...rest} />
}

interface TileButtonProps extends ComponentProps<'button'> {
  selected?: boolean
  // m — знак в сетке, s — вкладка над сеткой, l — рисунок в сетке
  size?: 's' | 'm' | 'l'
}

// Квадратная кнопка с одним знаком или рисунком: смайлик в сетке, вкладка набора, стикер. В меню — пункт с отметкой
export function TileButton({ selected = false, size = 'm', type = 'button', className, ...rest }: TileButtonProps) {
  const menu = useContext(InMenu)
  return (
    <button
      type={type}
      role={menu ? 'menuitemcheckbox' : undefined}
      aria-checked={menu ? selected : undefined}
      tabIndex={menu ? -1 : undefined}
      className={cx(s.tile, s['tile-' + size], selected && s.tileSelected, className)}
      {...rest}
    />
  )
}
