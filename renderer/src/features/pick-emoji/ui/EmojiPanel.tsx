import { useState, type MouseEvent } from 'react'
import { STICKER_SETS, STICKERS, StickerImage, type GifInfo, type Sticker, type StickerSet } from '@/entities/message'
import { EmojiImage, ICQ_SMILEYS } from '@/shared/emoji'
import { t } from '@/shared/lang'
import { Popover, Tab, Tabs, Text, TileButton } from '@/shared/ui'
import { EMOJI } from '../config/emoji'
import { place, type PanelSection } from '../model/place'
import { GifGrid } from './GifGrid'
import s from './EmojiPanel.module.css'

// Нажатие мышью на кнопку панели не забирает фокус у поля ввода: курсор остаётся там, куда встанет смайлик
const keepFocus = (evt: MouseEvent) => evt.preventDefault()

const SECTIONS: { id: PanelSection; title: string }[] = [
  { id: 'emoji', title: t('Эмодзи') },
  { id: 'stickers', title: t('Стикеры') },
  { id: 'gifs', title: t('Гифки') }
]

// Вкладка «аськиных» смайликов стоит после разделов Юникода
const ICQ = 'icq'
const ICQ_TITLE = t('Как в аське: «:)» можно набрать и руками — в поле он сразу станет смайликом')

interface Props {
  // spaced — код «:)» отделяется пробелами, иначе он не узнается
  onPick: (emoji: string, spaced?: boolean) => void
  onSticker: (sticker: Sticker) => void
  onGif: (gif: GifInfo) => void
  onRemoveGif: (gif: GifInfo) => void
}

// Панель из трёх разделов: смайлики, стикеры и свои гифки. Выбранный смайлик отдаётся наружу, панель остаётся
// открытой: подряд часто ставят несколько. Стикер и гифка уходят собеседнику сразу.
// Открывается панель там, где её оставили (model/place.ts)
export function EmojiPanel({ onPick, onSticker, onGif, onRemoveGif }: Props) {
  const [section, setSection] = useState(place.section)
  const [groupId, setGroupId] = useState(place.group)
  const [setId, setSetId] = useState<StickerSet>(place.set)
  const group = EMOJI.find((item) => item.id === groupId) ?? EMOJI[0]
  const stickerSet = STICKER_SETS.find((item) => item.id === setId) ?? STICKER_SETS[0]
  const icq = groupId === ICQ
  const show = (next: PanelSection) => {
    place.section = next
    setSection(next)
  }
  const showGroup = (next: string) => {
    place.group = next
    setGroupId(next)
  }
  const showSet = (next: StickerSet) => {
    place.set = next
    setSetId(next)
  }
  return (
    <Popover
      className={s.root}
      data-testid="emoji-panel"
      data-section={section}
      data-group={section === 'emoji' ? groupId : section}
      data-set={section === 'stickers' ? stickerSet.id : undefined}
    >
      <Tabs label={t('Разделы панели')} className={s.sections}>
        {SECTIONS.map((item) => (
          <Tab
            key={item.id}
            label={item.title}
            selected={item.id === section}
            className={s.section}
            data-testid="panel-section"
            data-section={item.id}
            onMouseDown={keepFocus}
            onClick={() => show(item.id)}
          />
        ))}
      </Tabs>
      {section === 'emoji' && (
        <>
          <div className={s.tabs} role="tablist" aria-label={t('Смайлики')}>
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
                onClick={() => showGroup(item.id)}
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
              title={t('Как в аське')}
              onMouseDown={keepFocus}
              onClick={() => showGroup(ICQ)}
            >
              <img className={s.icqTab} src={ICQ_SMILEYS[0].url} alt={t('Как в аське')} draggable={false} />
            </TileButton>
          </div>
          <Text as="div" tone="muted" className={s.title}>
            {icq ? ICQ_TITLE : group.title}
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
          ) : (
            <div className={s.grid}>
              {group.items.map((emoji) => (
                <TileButton key={emoji} data-testid="emoji-item" data-emoji={emoji} onMouseDown={keepFocus} onClick={() => onPick(emoji)}>
                  <EmojiImage emoji={emoji} />
                </TileButton>
              ))}
            </div>
          )}
        </>
      )}
      {section === 'stickers' && (
        <>
          <div className={s.tabs} role="tablist" aria-label={t('Наборы стикеров')}>
            {STICKER_SETS.map((set) => {
              const first = STICKERS.find((sticker) => sticker.set === set.id)
              const selected = stickerSet.id === set.id
              return (
                <TileButton
                  key={set.id}
                  size="s"
                  selected={selected}
                  role="tab"
                  aria-selected={selected}
                  className={s.setTab}
                  data-testid="sticker-tab"
                  data-set={set.id}
                  title={t('Стикеры: {title}', { title: set.title })}
                  onMouseDown={keepFocus}
                  onClick={() => showSet(set.id)}
                >
                  {first !== undefined && <img className={s.tabImage} src={first.url} alt={t('Стикеры: {title}', { title: set.title })} draggable={false} />}
                </TileButton>
              )
            })}
          </div>
          <Text as="div" tone="muted" className={s.title}>
            {t('Стикеры, {title}: нажатие сразу отправляет', { title: stickerSet.title })}
          </Text>
          <div className={s.stickers}>
            {STICKERS.filter((sticker) => sticker.set === stickerSet.id).map((sticker) => (
              <TileButton
                key={sticker.id}
                size="l"
                data-testid="sticker-item"
                data-sticker={sticker.id}
                title={sticker.label}
                onMouseDown={keepFocus}
                onClick={() => onSticker(sticker)}
              >
                <StickerImage sticker={sticker} size="tile" />
              </TileButton>
            ))}
          </div>
        </>
      )}
      {section === 'gifs' && <GifGrid onGif={onGif} onRemove={onRemoveGif} />}
    </Popover>
  )
}
