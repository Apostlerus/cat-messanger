import { useEffect, useRef } from 'react'
import { IconButton, SmileIcon } from '@/shared/ui'
import { EmojiPanel } from './EmojiPanel'
import s from './EmojiButton.module.css'

interface Props {
  // Открыта ли панель. Этим владеет тот, кто ставит кнопку: панель закрывают и отправка, и Esc в поле ввода
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (emoji: string) => void
  disabled?: boolean
}

// Кнопка смайликов и панель над ней
export function EmojiButton({ open, onOpenChange, onPick, disabled = false }: Props) {
  const box = useRef<HTMLDivElement>(null)

  // Панель закрывается нажатием мимо неё
  useEffect(() => {
    if (!open) return
    const onDown = (evt: MouseEvent) => {
      const el = box.current
      if (el !== null && evt.target instanceof Node && !el.contains(evt.target)) onOpenChange(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, onOpenChange])

  return (
    <div className={s.root} ref={box}>
      {open && !disabled && <EmojiPanel onPick={onPick} />}
      <IconButton
        label="Смайлики"
        tone={open ? 'accent' : 'neutral'}
        data-testid="emoji-button"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => onOpenChange(!open)}
      >
        <SmileIcon />
      </IconButton>
    </div>
  )
}
