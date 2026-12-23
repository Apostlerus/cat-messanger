import { useEffect, useState } from 'react'
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet } from 'react-native'
import { addGif, loadGif, removeGif, useGifs, type GifInfo } from '@/entities/message'
import { t } from '@/shared/lang'
import { pickAttachment } from '~/shared/native'
import { Icon, MenuRow, Sheet, Text, useColors } from '~/shared/ui'

interface Props {
  // Сколько места по ширине: от него зависит размер плиток
  width: number
  onPick: (gif: GifInfo) => void
  onError: (text: string | null) => void
}

type Tile = GifInfo | 'add'

// Свои гифки в панели под полем ввода: первой — плитка «Из галереи», дальше гифки, новые первыми. Нажатие сразу
// отправляет, долгое нажатие — убрать. Плитки рисуются по мере прокрутки: гифок бывает до двухсот
export function GifGrid({ width, onPick, onError }: Props) {
  const c = useColors()
  const { gifs, error, reload } = useGifs()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<GifInfo | null>(null)
  const side = Math.floor(width / 3)
  // Список не прочитался — сказать там же, где и об остальном
  useEffect(() => {
    if (error !== null) onError(error)
  }, [error, onError])

  // Гифку из галереи телефон отдаёт как есть, а другую картинку перерисовал бы в JPEG: такая не гифка
  const add = async () => {
    onError(null)
    setAdding(true)
    try {
      const picked = await pickAttachment('picture')
      if (picked === null) return
      if (picked.kind === 'file' && picked.file.mime === 'image/gif') throw new Error(t('Гифка больше 8 МБ: такие не добавляются'))
      if (picked.kind !== 'picture' || picked.picture.mime !== 'image/gif') throw new Error(t('Это не гифка: подходят только файлы GIF'))
      await addGif(picked.picture.data, picked.picture.width, picked.picture.height)
      reload()
    } catch (err) {
      onError((err as Error).message)
    } finally {
      setAdding(false)
    }
  }

  const tiles: Tile[] = ['add', ...(gifs ?? [])]
  return (
    <>
      {gifs !== null && gifs.length === 0 && (
        <Text size="s" tone="muted" style={s.empty} testID="gif-empty">
          {t('Гифок пока нет. Добавьте из галереи или долгим нажатием на гифку в переписке: «В гифки»')}
        </Text>
      )}
      <FlatList
        testID="gif-grid"
        data={tiles}
        numColumns={3}
        keyExtractor={(tile) => (tile === 'add' ? 'add' : tile.chat + ':' + tile.id)}
        initialNumToRender={12}
        windowSize={3}
        renderItem={({ item }) =>
          item === 'add' ? (
            <Pressable
              testID="gif-add"
              accessibilityRole="button"
              accessibilityLabel={t('Добавить гифку из галереи')}
              disabled={adding}
              android_ripple={{ color: c.shadow }}
              onPress={() => void add()}
              style={[s.add, { width: side - 6, height: side - 6, borderColor: c.border }]}
            >
              {adding ? <ActivityIndicator color={c.accent} /> : <Icon name="Plus" color={c.textMuted} />}
              <Text size="s" tone="muted">
                {t('Из галереи')}
              </Text>
            </Pressable>
          ) : (
            <GifTile gif={item} side={side} onPress={() => onPick(item)} onLongPress={() => setRemoving(item)} />
          )
        }
      />
      {removing !== null && (
        <Sheet title={t('Убрать гифку из ваших гифок?')} onClose={() => setRemoving(null)} testID="gif-remove-menu">
          <MenuRow
            icon="Trash"
            tone="danger"
            label={t('Убрать на всех моих устройствах')}
            note={t('Там, куда вы её отправляли, она останется')}
            testID="gif-remove-confirm"
            onPress={() => {
              const gif = removing
              setRemoving(null)
              removeGif(gif).then(reload, (err: Error) => onError(err.message))
            }}
          />
        </Sheet>
      )}
    </>
  )
}

function GifTile({ gif, side, onPress, onLongPress }: { gif: GifInfo; side: number; onPress: () => void; onLongPress: () => void }) {
  const c = useColors()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    loadGif(gif).then(
      (next) => alive && setUrl(next),
      () => {}
    )
    return () => {
      alive = false
    }
  }, [gif])
  return (
    <Pressable
      testID={'gif-' + gif.id}
      accessibilityRole="button"
      accessibilityLabel={t('Отправить гифку')}
      accessibilityHint={t('Долгое нажатие — убрать из гифок')}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[s.tile, { width: side - 6, height: side - 6, backgroundColor: c.accentSoft }]}
    >
      {url !== null && <Image source={{ uri: url }} style={s.picture} resizeMode="cover" />}
    </Pressable>
  )
}

const s = StyleSheet.create({
  empty: { paddingHorizontal: 8, paddingVertical: 6 },
  add: { margin: 3, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 4 },
  tile: { margin: 3, borderRadius: 10, overflow: 'hidden' },
  picture: { width: '100%', height: '100%' }
})
