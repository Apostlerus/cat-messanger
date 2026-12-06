import { useState, type MouseEvent } from 'react'
import { Popover, Text, TileButton } from '@/shared/ui'
import { EMOJI } from '../config/emoji'
import s from './EmojiPanel.module.css'

// Нажатие мышью на кнопку панели не забирает фокус у поля ввода: курсор остаётся там, куда встанет смайлик
const keepFocus = (evt: MouseEvent) => evt.preventDefault()

// Панель выбора смайликов. Выбранный смайлик отдаётся наружу, панель остаётся открытой:
// подряд часто ставят несколько
export function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  const [groupId, setGroupId] = useState(EMOJI[0].id)
  const group = EMOJI.find((item) => item.id === groupId) ?? EMOJI[0]
  return (
    <Popover className={s.root} data-testid="emoji-panel" data-group={group.id}>
      <div className={s.tabs} role="tablist">
        {EMOJI.map((item) => (
          <TileButton
            key={item.id}
            size="s"
            selected={item.id === group.id}
            role="tab"
            aria-selected={item.id === group.id}
            className={s.tab}
            data-testid="emoji-tab"
            data-group={item.id}
            title={item.title}
            onMouseDown={keepFocus}
            onClick={() => setGroupId(item.id)}
          >
            {item.icon}
          </TileButton>
        ))}
      </div>
      <Text as="div" tone="muted" className={s.title}>
        {group.title}
      </Text>
      <div className={s.grid}>
        {group.items.map((emoji) => (
          <TileButton key={emoji} data-testid="emoji-item" data-emoji={emoji} onMouseDown={keepFocus} onClick={() => onPick(emoji)}>
            {emoji}
          </TileButton>
        ))}
      </div>
    </Popover>
  )
}
