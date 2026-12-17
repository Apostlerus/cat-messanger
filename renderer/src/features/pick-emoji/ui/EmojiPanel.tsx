import { useState, type MouseEvent } from 'react'
import { STICKER_SETS, STICKERS, StickerImage, type Sticker, type StickerSet } from '@/entities/message'
import { EmojiImage, ICQ_SMILEYS } from '@/shared/emoji'
import { Popover, Text, TileButton } from '@/shared/ui'
import { EMOJI } from '../config/emoji'
import s from './EmojiPanel.module.css'

// Нажатие мышью на кнопку панели не забирает фокус у поля ввода: курсор остаётся там, куда встанет смайлик
const keepFocus = (evt: MouseEvent) => evt.preventDefault()

// Вкладки стикеров, по одной на набор, стоят последними, в одном ряду с разделами смайликов
const tabOf = (set: StickerSet) => 'stickers-' + set
const setOf = (tab: string) => STICKER_SETS.find((item) => tabOf(item.id) === tab) ?? null

// Вкладка «аськиных» смайликов стоит после разделов Юникода, перед стикерами
const ICQ = 'icq'
const ICQ_TITLE = 'Как в аське: «:)» можно набрать и руками — в поле он сразу станет смайликом'

interface Props {
  // spaced — код «:)» отделяется пробелами, иначе он не узнается
  onPick: (emoji: string, spaced?: boolean) => void
  onSticker: (sticker: Sticker) => void
}

// Панель выбора смайликов и стикеров. Выбранный смайлик отдаётся наружу, панель остаётся открытой:
// подряд часто ставят несколько. Стикер уходит собеседнику сразу
export function EmojiPanel({ onPick, onSticker }: Props) {
  const [groupId, setGroupId] = useState(EMOJI[0].id)
  const group = EMOJI.find((item) => item.id === groupId) ?? EMOJI[0]
  const stickerSet = setOf(groupId)
  const stickers = stickerSet !== null
  const icq = groupId === ICQ
  return (
    <Popover className={s.root} data-testid="emoji-panel" data-group={stickers ? 'stickers' : groupId} data-set={stickerSet?.id}>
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
            <EmojiImage emoji={item.icon} />
          </TileButton>
        ))}
        <TileButton
          size="s"
          selected={icq}
          role="tab"
          aria-selected={icq}
          className={s.tab}
          data-testid="emoji-tab"
          data-group={ICQ}
          title="Как в аське"
          onMouseDown={keepFocus}
          onClick={() => setGroupId(ICQ)}
        >
          <img className={s.icqTab} src={ICQ_SMILEYS[0].url} alt="Как в аське" draggable={false} />
        </TileButton>
        {STICKER_SETS.map((set) => {
          const first = STICKERS.find((sticker) => sticker.set === set.id)
          const selected = stickerSet?.id === set.id
          return (
            <TileButton
              key={set.id}
              size="s"
              selected={selected}
              role="tab"
              aria-selected={selected}
              className={s.tab}
              data-testid="sticker-tab"
              data-set={set.id}
              title={'Стикеры: ' + set.title}
              onMouseDown={keepFocus}
              onClick={() => setGroupId(tabOf(set.id))}
            >
              {first !== undefined && <img className={s.tabImage} src={first.url} alt={'Стикеры: ' + set.title} draggable={false} />}
            </TileButton>
          )
        })}
      </div>
      <Text as="div" tone="muted" className={s.title}>
        {stickerSet !== null ? 'Стикеры, ' + stickerSet.title + ': нажатие сразу отправляет' : icq ? ICQ_TITLE : group.title}
      </Text>
      {icq ? (
        <div className={s.grid}>
          {ICQ_SMILEYS.map((smiley) => (
            <TileButton
              key={smiley.id}
              data-testid="emoji-item"
              data-emoji={smiley.code}
              title={smiley.title + '  ' + smiley.code}
              onMouseDown={keepFocus}
              onClick={() => onPick(smiley.code, true)}
            >
              <img className={s.icq} src={smiley.url} alt={smiley.code} width={smiley.width} height={smiley.height} draggable={false} />
            </TileButton>
          ))}
        </div>
      ) : stickers ? (
        <div className={s.stickers}>
          {STICKERS.filter((sticker) => sticker.set === stickerSet?.id).map((sticker) => (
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
              <EmojiImage emoji={emoji} />
            </TileButton>
          ))}
        </div>
      )}
    </Popover>
  )
}
