import { useState } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { collections, editable, isOwnSticker, keepMessage, REACTIONS, type FeedEntry, type RemoveScope } from '@/entities/message'
import { copyToClipboard } from '@/shared/api'
import { t } from '@/shared/lang'
import { formatMoment } from '@/shared/lib'
import { canKeep, saveAttachment, shareAttachment } from '~/entities/message'
import { art } from '~/shared/art'
import { toast } from '~/shared/native'
import { MenuRow, Sheet, Text, useColors } from '~/shared/ui'

interface Props {
  chatId: string
  entry: FeedEntry
  canWrite: boolean
  group: boolean
  saved: boolean
  onReact: (cat: string, mine: boolean) => void
  onReply: () => void
  onEdit: () => void
  onRemove: (scope: RemoveScope) => void
  onError: (text: string) => void
  onClose: () => void
}

// Меню сообщения по долгому нажатию: реакции, ответить, исправить, скопировать, сохранить вложение, удалить.
// «Удалить» показывает на месте меню, у кого убрать
export function MessageMenu({ chatId, entry, canWrite, group, saved, onReact, onReply, onEdit, onRemove, onError, onClose }: Props) {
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
    const own = entry.mine && canWrite
    return (
      <Sheet title={saved ? t('Удалить безвозвратно?') : t('Удалить сообщение')} onClose={onClose} testID="remove-menu">
        {own && <MenuRow icon="Trash" tone="danger" label={saved ? t('Удалить на всех моих устройствах') : t('Удалить у всех')} testID="remove-all" onPress={act(() => onRemove('all'))} />}
        {own && !saved && entry.removed === null && (
          <MenuRow icon="Trash" label={group ? t('Удалить у участников') : t('Удалить у собеседника')} note={t('У вас останется с пометкой')} testID="remove-others" onPress={act(() => onRemove('others'))} />
        )}
        <MenuRow icon="Trash" label={t('Удалить у себя')} note={t('Только на этом устройстве')} testID="remove-me" onPress={act(() => onRemove('me'))} />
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
      {canWrite && entry.mine && (editable(entry) || entry.card !== null) && <MenuRow icon="Pencil" label={t('Изменить')} testID="menu-edit" onPress={act(onEdit)} />}
      {!saved && <MenuRow icon="Bookmark" label={t('В сохранённые')} testID="menu-keep" onPress={act(() => told(keepMessage(chatId, entry.pos).then(() => toast(t('Сохранено')))))} />}
      {shown && sticker && <MenuRow icon="Sticker" label={t('В мои стикеры')} testID="menu-keep-sticker" onPress={act(() => told(collections.stickers.keep(chatId, entry.pos).then(() => toast(t('Стикер добавлен в ваши')))))} />}
      {shown && !sticker && entry.image?.mime === 'image/gif' && (
        <MenuRow icon="Gif" label={t('В гифки')} testID="menu-keep-gif" onPress={act(() => told(collections.gifs.keep(chatId, entry.pos).then(() => toast(t('Гифка добавлена в ваши')))))} />
      )}
      {canKeep(entry) && <MenuRow icon="Download" label={entry.file !== null ? t('Сохранить файл') : t('Сохранить в галерею')} testID="menu-save" onPress={act(() => told(saveAttachment(chatId, entry)))} />}
      {canKeep(entry) && <MenuRow icon="Share" label={t('Поделиться')} testID="menu-share" onPress={act(() => told(shareAttachment(chatId, entry)))} />}
      {entry.text !== '' && (editable(entry) || (entry.card !== null && entry.card.kind !== 'secret')) && <MenuRow icon="Copy" label={t('Копировать текст')} testID="menu-copy" onPress={act(() => void copyToClipboard(entry.text))} />}
      <MenuRow icon="Trash" label={t('Удалить')} testID="menu-remove" onPress={() => setRemoving(true)} />
      {entry.read !== null && (
        <Text size="s" tone="muted" style={s.read}>
          {group ? t('Прочитали: {count}', { count: entry.read.count }) : entry.read.at === null ? t('Прочитано') : t('Прочитано: {moment}', { moment: formatMoment(entry.read.at) })}
        </Text>
      )}
    </Sheet>
  )
}

const s = StyleSheet.create({
  cats: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 8 },
  cat: { width: 52, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  face: { width: 42, height: 42 },
  read: { paddingVertical: 10 }
})
