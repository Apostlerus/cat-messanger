import { useEffect, useState } from 'react'
import { FlatList, Image, StyleSheet } from 'react-native'
import { showOwn } from '@/features/pick-emoji'
import { collections, findSticker, useCollection, usePicture, type FeedEntry, type OwnPicture } from '@/entities/message'
import { t } from '@/shared/lang'
import { toast } from '~/shared/native'
import { MenuRow, Sheet, useFreeWidth } from '~/shared/ui'
import { columnsOf } from './CollectionGrid'
import { CollectionTile } from './CollectionTile'

interface Props {
  chatId: string
  // Сообщение со стикером, по которому нажали
  entry: FeedEntry
  // Можно ли брать к себе: с отозванного устройства нельзя
  canAdd: boolean
  // Отправить выбранный из своих; null — писать в этот чат сейчас нельзя, свои можно только посмотреть
  onPick: ((one: OwnPicture) => void) | null
  onError: (text: string) => void
  onClose: () => void
}

// Нажали на стикер, которого нет среди встроенных. Он уже есть у себя — показываются все свои, а он отмечен.
// Нет — его можно добавить
export function OwnStickerSheet({ chatId, entry, canAdd, onPick, onError, onClose }: Props) {
  // undefined — ещё не известно: панель появится сразу такой, какой останется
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
  if (own !== null) return <OwnStickers current={own} onPick={onPick} onClose={onClose} />
  return <TakeSticker chatId={chatId} entry={entry} canAdd={canAdd} onError={onError} onClose={onClose} />
}

function TakeSticker({ chatId, entry, canAdd, onError, onClose }: Pick<Props, 'chatId' | 'entry' | 'canAdd' | 'onError' | 'onClose'>) {
  const { url } = usePicture(chatId, entry)
  return (
    <Sheet title={t('Стикер')} testID="take-sticker" onClose={onClose}>
      <Image source={url === null ? undefined : { uri: url }} style={s.picture} resizeMode="contain" accessibilityLabel={t('Стикер')} />
      {canAdd && (
        <MenuRow
          icon="Sticker"
          label={t('Добавить к себе')}
          note={t('Появится в ваших стикерах на всех ваших устройствах')}
          testID="take-sticker-add"
          onPress={() => {
            onClose()
            collections.stickers.keep(chatId, entry.pos).then(
              () => {
                // Панель в следующий раз откроется на своих стикерах
                showOwn('stickers')
                toast(t('Стикер добавлен в ваши'))
              },
              (err: Error) => onError(err.message)
            )
          }}
        />
      )}
    </Sheet>
  )
}

function OwnStickers({ current, onPick, onClose }: { current: OwnPicture } & Pick<Props, 'onPick' | 'onClose'>) {
  const { items } = useCollection('stickers')
  // Ширина панели снизу без её полей (Sheet)
  const width = Math.min(useFreeWidth(), 560) - 32
  const columns = columnsOf('stickers', width)
  return (
    <Sheet title={onPick === null ? t('Ваши стикеры') : t('Ваши стикеры: нажатие сразу отправляет')} testID="own-stickers" scrolls onClose={onClose}>
      <FlatList
        key={columns}
        data={items ?? [current]}
        numColumns={columns}
        keyExtractor={(one) => one.chat + ':' + one.id}
        initialNumToRender={24}
        windowSize={3}
        renderItem={({ item }) => <CollectionTile kind="stickers" one={item} side={Math.floor(width / columns)} selected={item.id === current.id} onPress={onPick === null ? undefined : () => onPick(item)} />}
      />
    </Sheet>
  )
}

const s = StyleSheet.create({
  picture: { width: '100%', height: 240, marginVertical: 8 }
})
