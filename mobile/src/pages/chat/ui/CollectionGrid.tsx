import { useEffect, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet } from 'react-native'
import { collections, useCollection, type CollectionKind, type OwnPicture } from '@/entities/message'
import { t } from '@/shared/lang'
import { pickOwnPicture } from '~/shared/native'
import { Icon, MenuRow, Sheet, Text, useColors } from '~/shared/ui'
import { CollectionTile } from './CollectionTile'

interface Props {
  kind: CollectionKind
  // Сколько места по ширине: от него зависит размер плиток
  width: number
  onPick: (one: OwnPicture) => void
  onError: (text: string | null) => void
}

type Tile = OwnPicture | 'add'

// Чем отличаются две коллекции. mark — метка testID
const LOOKS: Record<CollectionKind, { mark: string; empty: string; add: string; question: string; note: string }> = {
  gifs: {
    mark: 'gif',
    empty: t('Гифок пока нет. Добавьте из галереи или долгим нажатием на гифку в переписке: «В гифки»'),
    add: t('Добавить гифку из галереи'),
    question: t('Убрать гифку из ваших гифок?'),
    note: t('Там, куда вы её отправляли, она останется')
  },
  stickers: {
    mark: 'own-sticker',
    empty: t('Своих стикеров пока нет. Добавьте картинку из галереи или нажмите в переписке на стикер, который вам прислали'),
    add: t('Добавить стикер из галереи'),
    question: t('Убрать стикер из ваших стикеров?'),
    note: t('Там, куда вы его отправляли, он останется')
  }
}

// Картинка из галереи. Гифку телефон отдаёт как есть, а другую картинку перерисовал бы в JPEG: такая не гифка.
// Стикер уменьшен, прозрачный фон у него цел (Pictures.kt). null — человек передумал
async function fromGallery(kind: CollectionKind) {
  const picked = await pickOwnPicture(kind === 'gifs' ? 'picture' : 'sticker')
  if (picked === null) return null
  if (kind === 'gifs' && picked.kind === 'file' && picked.mime === 'image/gif') throw new Error(t('Гифка больше 8 МБ: такие не добавляются'))
  if (picked.kind !== 'picture' || (kind === 'gifs' && picked.picture.mime !== 'image/gif')) throw new Error(t('Это не гифка: подходят только файлы GIF'))
  return picked.picture
}

// Сколько плиток в ряду: гифок три, стикеров — четыре, а на широком экране больше
export const columnsOf = (kind: CollectionKind, width: number) => (kind === 'gifs' ? 3 : Math.max(4, Math.floor(width / 96)))

// Свои гифки или стикеры в панели под полем ввода: первой — плитка «Из галереи», дальше картинки, новые первыми.
// Нажатие сразу отправляет, долгое нажатие — убрать. Плитки рисуются по мере прокрутки: их бывает до двухсот
export function CollectionGrid({ kind, width, onPick, onError }: Props) {
  const c = useColors()
  const look = LOOKS[kind]
  const { items, error, reload } = useCollection(kind)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<OwnPicture | null>(null)
  const columns = columnsOf(kind, width)
  const side = Math.floor(width / columns)
  // Список не прочитался — сказать там же, где и об остальном
  useEffect(() => {
    if (error !== null) onError(error)
  }, [error, onError])

  const add = async () => {
    onError(null)
    setAdding(true)
    try {
      const picked = await fromGallery(kind)
      if (picked === null) return
      await collections[kind].add(picked.data, picked.width, picked.height)
      reload()
    } catch (err) {
      onError((err as Error).message)
    } finally {
      setAdding(false)
    }
  }

  const tiles: Tile[] = ['add', ...(items ?? [])]
  return (
    <>
      {items !== null && items.length === 0 && (
        <Text size="s" tone="muted" style={s.empty} testID={look.mark + '-empty'}>
          {look.empty}
        </Text>
      )}
      <FlatList
        key={columns}
        testID={look.mark + '-grid'}
        data={tiles}
        numColumns={columns}
        keyExtractor={(tile) => (tile === 'add' ? 'add' : tile.chat + ':' + tile.id)}
        keyboardShouldPersistTaps="always"
        initialNumToRender={12}
        windowSize={3}
        renderItem={({ item }) =>
          item === 'add' ? (
            <Pressable
              testID={look.mark + '-add'}
              accessibilityRole="button"
              accessibilityLabel={look.add}
              disabled={adding}
              android_ripple={{ color: c.shadow }}
              onPress={() => void add()}
              style={[s.add, { width: side - 6, height: side - 6, borderColor: c.border }]}
            >
              {adding ? <ActivityIndicator color={c.accent} /> : <Icon name="Plus" color={c.textMuted} />}
              <Text size="s" tone="muted" numberOfLines={2} style={s.addText}>
                {t('Из галереи')}
              </Text>
            </Pressable>
          ) : (
            <CollectionTile kind={kind} one={item} side={side} onPress={() => onPick(item)} onLongPress={() => setRemoving(item)} />
          )
        }
      />
      {removing !== null && (
        <Sheet title={look.question} onClose={() => setRemoving(null)} testID={look.mark + '-remove-menu'}>
          <MenuRow
            icon="Trash"
            tone="danger"
            label={t('Убрать на всех моих устройствах')}
            note={look.note}
            testID={look.mark + '-remove-confirm'}
            onPress={() => {
              const one = removing
              setRemoving(null)
              collections[kind].remove(one).then(reload, (err: Error) => onError(err.message))
            }}
          />
        </Sheet>
      )}
    </>
  )
}

const s = StyleSheet.create({
  empty: { paddingHorizontal: 8, paddingVertical: 6 },
  add: { margin: 3, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 2 },
  // Плитка стикера узкая: в одну строку надпись не помещается
  addText: { textAlign: 'center' }
})
