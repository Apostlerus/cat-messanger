import { useState } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { collections, editable, isOwnSticker, keepMessage, REACTIONS, type FeedEntry, type RemoveScope } from '@/entities/message'
import { copyToClipboard } from '@/shared/api'
import { t } from '@/shared/lang'
import { formatMoment } from '@/shared/lib'
import { canKeep, saveAttachment, shareAttachment } from '~/entities/message'
import { art } from '~/shared/art'
import { toast } from '~/shared/native'
import { Button, MenuRow, Sheet, Text, useColors } from '~/shared/ui'
import { RemoveChoice } from './RemoveChoice'

interface Props {
  chatId: string
  entry: FeedEntry
  canWrite: boolean
  // Сколько в группе остальных; null — это чат на двоих
  others: number | null
  saved: boolean
  onReact: (cat: string, mine: boolean) => void
  onReply: () => void
  onEdit: () => void
  onRemove: (scope: RemoveScope) => void
  onError: (text: string) => void
  onClose: () => void
}

// Меню сообщения по долгому нажатию, порядок тот же, что на компьютере: реакции, ответить, скопировать, исправить,
// отложить в «Сохранённые», что можно сделать с вложением, прочитано ли и последним удалить. «Удалить…» спрашивает на
// месте меню, у кого убрать
export function MessageMenu({ chatId, entry, canWrite, others, saved, onReact, onReply, onEdit, onRemove, onError, onClose }: Props) {
  const c = useColors()
  const [removing, setRemoving] = useState(false)
  const mine = entry.reactions.filter((one) => one.mine).map((one) => one.cat)
  const act = (fn: () => void) => () => {
    onClose()
    fn()
  }

  const told = (action: Promise<unknown>) => void action.catch((err: Error) => onError(err.message))
  const shown = entry.image !== null && entry.image.state === 'ready'
  const sticker = isOwnSticker(entry.text, entry.image !== null)

  if (removing) {
    return (
      <Sheet
        onClose={onClose}
        testID="remove-menu"
        // «Отмена» стоит там же, где в меню было «Удалить…»: на неё и придётся второе касание, если нажали дважды
        footer={
          <Button block variant="soft" testID="remove-cancel" onPress={onClose}>
            {t('Отмена')}
          </Button>
        }
      >
        <RemoveChoice entry={entry} canWrite={canWrite} others={others} saved={saved} onChoose={(scope) => act(() => onRemove(scope))()} />
      </Sheet>
    )
  }

  return (
    <Sheet onClose={onClose} testID="message-menu">
      {canWrite && (
        <View style={s.cats}>
          {REACTIONS.map((one) => (
            <Pressable
              key={one.cat}
              testID={'react-' + one.cat}
              accessibilityRole="button"
              accessibilityLabel={one.title}
              accessibilityState={{ selected: mine.includes(one.cat) }}
              onPress={act(() => onReact(one.cat, mine.includes(one.cat)))}
              style={[s.cat, mine.includes(one.cat) && { backgroundColor: c.accentSoft }]}
            >
              <Image source={art(one.url)} style={s.face} />
            </Pressable>
          ))}
        </View>
      )}
      {canWrite && <MenuRow icon="Reply" label={t('Ответить', { context: 'сообщение' })} testID="menu-reply" onPress={act(onReply)} />}
      {entry.text !== '' && (editable(entry) || (entry.card !== null && entry.card.kind !== 'secret')) && <MenuRow icon="Copy" label={t('Копировать текст')} testID="menu-copy" onPress={act(() => void copyToClipboard(entry.text))} />}
      {canWrite && entry.mine && (editable(entry) || entry.card !== null) && <MenuRow icon="Pencil" label={t('Изменить')} testID="menu-edit" onPress={act(onEdit)} />}
      {!saved && <MenuRow icon="Bookmark" label={t('В сохранённые')} testID="menu-keep" onPress={act(() => told(keepMessage(chatId, entry.pos).then(() => toast(t('Сохранено')))))} />}
      {shown && sticker && <MenuRow icon="Sticker" label={t('В мои стикеры')} testID="menu-keep-sticker" onPress={act(() => told(collections.stickers.keep(chatId, entry.pos).then(() => toast(t('Стикер добавлен в ваши')))))} />}
      {shown && !sticker && entry.image?.mime === 'image/gif' && (
        <MenuRow icon="Gif" label={t('В гифки')} testID="menu-keep-gif" onPress={act(() => told(collections.gifs.keep(chatId, entry.pos).then(() => toast(t('Гифка добавлена в ваши')))))} />
      )}
      {canKeep(entry) && <MenuRow icon="Download" label={entry.file !== null ? t('Сохранить файл') : t('Сохранить в галерею')} testID="menu-save" onPress={act(() => told(saveAttachment(chatId, entry)))} />}
      {canKeep(entry) && <MenuRow icon="Share" label={t('Поделиться')} testID="menu-share" onPress={act(() => told(shareAttachment(chatId, entry)))} />}
      {entry.read !== null && (
        <Text size="s" tone="muted" testID="menu-read" style={s.read}>
          {others !== null ? t('Прочитали: {count}', { count: entry.read.count }) : entry.read.at === null ? t('Прочитано') : t('Прочитано: {moment}', { moment: formatMoment(entry.read.at) })}
        </Text>
      )}
      <MenuRow icon="Trash" label={t('Удалить…')} testID="menu-remove" onPress={() => setRemoving(true)} />
    </Sheet>
  )
}

const s = StyleSheet.create({
  cats: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 8 },
  cat: { width: 52, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  face: { width: 42, height: 42 },
  // Вровень с названиями пунктов: значок и просвет за ним
  read: { paddingVertical: 10, paddingLeft: 44 }
})
