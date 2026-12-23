import { useEffect, useRef, useState } from 'react'
import { type GifInfo, type Sticker } from '@/entities/message'
import { t } from '@/shared/lang'
import { IconButton, SmileIcon } from '@/shared/ui'
import { EmojiPanel } from './EmojiPanel'
import { RemoveGifDialog } from './RemoveGifDialog'
import s from './EmojiButton.module.css'

interface Props {
  // Открыта ли панель. Этим владеет тот, кто ставит кнопку: панель закрывают и отправка, и Esc в поле ввода
  open: boolean
  onOpenChange: (open: boolean) => void
  // spaced — код «:)» отделяется пробелами, иначе он не узнается
  onPick: (emoji: string, spaced?: boolean) => void
  onSticker: (sticker: Sticker) => void
  onGif: (gif: GifInfo) => void
  disabled?: boolean
}

// Кнопка смайликов, стикеров и гифок и панель над ней
export function EmojiButton({ open, onOpenChange, onPick, onSticker, onGif, disabled = false }: Props) {
  const box = useRef<HTMLDivElement>(null)
  // Гифка, которую собираются убрать из своих: над панелью вопрос «точно?»
  const [removing, setRemoving] = useState<GifInfo | null>(null)

  // Панель закрывается нажатием мимо неё. Нажатие в окне поверх неё (вопрос «точно?») — не мимо
  useEffect(() => {
    if (!open) return
    const onDown = (evt: MouseEvent) => {
      const el = box.current
      if (el === null || !(evt.target instanceof Element) || el.contains(evt.target)) return
      if (evt.target.closest('[data-layer="dialog"]') !== null) return
      onOpenChange(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, onOpenChange])

  return (
    <div className={s.root} ref={box}>
      {open && !disabled && <EmojiPanel onPick={onPick} onSticker={onSticker} onGif={onGif} onRemoveGif={setRemoving} />}
      <IconButton
        label={t('Смайлики, стикеры и гифки')}
        tone={open ? 'accent' : 'neutral'}
        data-testid="emoji-button"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => onOpenChange(!open)}
      >
        <SmileIcon />
      </IconButton>
      {removing !== null && <RemoveGifDialog gif={removing} onClose={() => setRemoving(null)} />}
    </div>
  )
}
