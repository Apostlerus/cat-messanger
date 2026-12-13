import { useState, type MouseEvent } from 'react'
import { STICKERS, StickerImage, type Sticker } from '@/entities/message'
import { Popover, Text, TileButton } from '@/shared/ui'
import { EMOJI } from '../config/emoji'
import s from './EmojiPanel.module.css'

// Нажатие мышью на кнопку панели не забирает фокус у поля ввода: курсор остаётся там, куда встанет смайлик
const keepFocus = (evt: MouseEvent) => evt.preventDefault()

// Вкладка стикеров стоит последней, в одном ряду с разделами смайликов
const STICKER_TAB = 'stickers'

interface Props {
  onPick: (emoji: string) => void
  onSticker: (sticker: Sticker) => void
}

// Панель выбора смайликов и стикеров. Выбранный смайлик отдаётся наружу, панель остаётся открытой:
// подряд часто ставят несколько. Стикер уходит собеседнику сразу
export function EmojiPanel({ onPick, onSticker }: Props) {
  const [groupId, setGroupId] = useState(EMOJI[0].id)
  const group = EMOJI.find((item) => item.id === groupId) ?? EMOJI[0]
  const stickers = groupId === STICKER_TAB
  return (
    <Popover className={s.root} data-testid="emoji-panel" data-group={groupId}>
      <div className={s.tabs} role="tablist">
        {EMOJI.map((item) => (
          <TileButton
            key={item.id}
            size="s"
            selected={item.id === groupId}
            role="tab"
            aria-selected={item.id === groupId}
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
        <TileButton
          size="s"
          selected={stickers}
          role="tab"
          aria-selected={stickers}
          className={s.tab}
          data-testid="sticker-tab"
          title="Стикеры"
          onMouseDown={keepFocus}
          onClick={() => setGroupId(STICKER_TAB)}
        >
          <img className={s.tabImage} src={STICKERS[0].url} alt="Стикеры" draggable={false} />
        </TileButton>
      </div>
      <Text as="div" tone="muted" className={s.title}>
        {stickers ? 'Стикеры: нажатие сразу отправляет' : group.title}
      </Text>
      {stickers ? (
        <div className={s.stickers}>
          {STICKERS.map((sticker) => (
            <TileButton
              key={sticker.id}
              size="l"
              data-testid="sticker-item"
              data-sticker={sticker.id}
              title={sticker.title}
              onMouseDown={keepFocus}
              onClick={() => onSticker(sticker)}
            >
              <StickerImage sticker={sticker} size="tile" />
            </TileButton>
          ))}
        </div>
      ) : (
        <div className={s.grid}>
          {group.items.map((emoji) => (
            <TileButton key={emoji} data-testid="emoji-item" data-emoji={emoji} onMouseDown={keepFocus} onClick={() => onPick(emoji)}>
              {emoji}
            </TileButton>
          ))}
        </div>
      )}
    </Popover>
  )
}
