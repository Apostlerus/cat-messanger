import { useEffect, useState } from 'react'
import { collections, findSticker, useCollection, usePicture, type FeedEntry, type OwnPicture } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'
import { CollectionTile } from './CollectionTile'
import s from './OwnStickerDialog.module.css'

interface Props {
  chatId: string
  // Сообщение со стикером, по которому нажали
  entry: FeedEntry
  // Можно ли брать к себе: с отозванного устройства нельзя
  canAdd: boolean
  // Отправить выбранный из своих; null — писать в этот чат сейчас нельзя, свои можно только посмотреть
  onSticker: ((one: OwnPicture) => void) | null
  // Стикер добавлен в свои
  onAdded: () => void
  onClose: () => void
}

// Нажали на стикер, которого нет среди встроенных. Он уже есть у себя — показываются все свои, а он отмечен.
// Нет — его можно добавить
export function OwnStickerDialog({ chatId, entry, canAdd, onSticker, onAdded, onClose }: Props) {
  // undefined — ещё не известно: окно появится сразу таким, каким останется
  const [own, setOwn] = useState<OwnPicture | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    findSticker(chatId, entry.pos).then(
      (found) => alive && setOwn(found),
      () => alive && setOwn(null)
    )
    return () => {
      alive = false
    }
  }, [chatId, entry.pos])
  if (own === undefined) return null
  if (own !== null) return <OwnStickers current={own} onSticker={onSticker} onClose={onClose} />
  return <TakeSticker chatId={chatId} entry={entry} canAdd={canAdd} onAdded={onAdded} onClose={onClose} />
}

function TakeSticker({ chatId, entry, canAdd, onAdded, onClose }: Pick<Props, 'chatId' | 'entry' | 'canAdd' | 'onAdded' | 'onClose'>) {
  const { url } = usePicture(chatId, entry)
  const { busy, error, run } = useAction()
  const add = () =>
    run(
      () => collections.stickers.keep(chatId, entry.pos),
      () => {
        onClose()
        onAdded()
      }
    )
  return (
    <Dialog title={t('Стикер')} size="s" onClose={onClose}>
      <div className={s.picture} data-testid="take-sticker">
        {url !== null && <img src={url} alt={t('Стикер')} draggable={false} />}
      </div>
      {canAdd && (
        <Text as="div" tone="muted" className={s.note}>
          {t('Появится в ваших стикерах на всех ваших устройствах')}
        </Text>
      )}
      {error !== null && <ErrorText data-testid="take-sticker-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" data-testid="take-sticker-cancel" onClick={onClose}>
          {t('Закрыть')}
        </Button>
        {canAdd && (
          <Button autoFocus disabled={busy} data-testid="take-sticker-add" onClick={add}>
            {t('Добавить к себе')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}

function OwnStickers({ current, onSticker, onClose }: { current: OwnPicture } & Pick<Props, 'onSticker' | 'onClose'>) {
  const { items, error } = useCollection('stickers')
  return (
    <Dialog title={t('Ваши стикеры')} size="l" onClose={onClose}>
      {onSticker !== null && (
        <Text as="div" tone="muted">
          {t('Нажатие сразу отправляет')}
        </Text>
      )}
      {error !== null && <ErrorText>{error}</ErrorText>}
      <div className={s.grid} data-testid="own-stickers">
        {(items ?? [current]).map((one) => (
          <CollectionTile key={one.chat + ':' + one.id} kind="stickers" one={one} selected={one.id === current.id} onPick={onSticker === null ? undefined : () => onSticker(one)} />
        ))}
      </div>
    </Dialog>
  )
}
