import { useState } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { showOwn } from '@/features/pick-emoji'
import { type GroupPerson } from '@/entities/chat'
import { collections, copyPicture, deliveryText, editable, isOwnSticker, keepMessage, REACTIONS, type CollectionKind, type FeedEntry, type RemoveScope } from '@/entities/message'
import { copyToClipboard } from '@/shared/api'
import { t } from '@/shared/lang'
import { formatTime } from '@/shared/lib'
import { canKeep, saveAttachment, shareAttachment } from '~/entities/message'
import { art } from '~/shared/art'
import { toast } from '~/shared/native'
import { Button, MenuRow, Sheet, Text, useColors } from '~/shared/ui'
import { RemoveChoice } from './RemoveChoice'
import { ReactorsSheet, ReadersSheet } from './WhoSheet'

interface Props {
  chatId: string
  entry: FeedEntry
  canWrite: boolean
  // Люди группы; null — это чат на двоих
  people: GroupPerson[] | null
  saved: boolean
  nameOf: (address: string) => string
  onReact: (cat: string, mine: boolean) => void
  onReply: () => void
  onEdit: () => void
  onRemove: (scope: RemoveScope) => void
  // Дорисовать на картинке. Нет — сейчас нельзя: исправляют другое сообщение
  onDraw?: () => void
  // Сообщение положено в «Сохранённые»
  onKept: () => void
  onError: (text: string) => void
  onClose: () => void
}

// Меню сообщения по долгому нажатию, порядок тот же, что на компьютере: реакции, ответить, скопировать, исправить,
// отложить в «Сохранённые», что можно сделать с вложением, дошло ли и последним удалить. «Удалить…» спрашивает на месте
// меню, у кого убрать, «Прочитали» и «Реакции» там же показывают, кто
export function MessageMenu({ chatId, entry, canWrite, people, saved, nameOf, onReact, onReply, onEdit, onRemove, onDraw, onKept, onError, onClose }: Props) {
  const c = useColors()
  const [page, setPage] = useState<'menu' | 'remove' | 'readers' | 'reactors'>('menu')
  const mine = entry.reactions.filter((one) => one.mine).map((one) => one.cat)
  const act = (fn: () => void) => () => {
    onClose()
    fn()
  }

  const told = (action: Promise<unknown>) => void action.catch((err: Error) => onError(err.message))
  // Картинку взяли в свои: панель в следующий раз откроется на них
  const taken = (kind: CollectionKind, text: string) => () => {
    showOwn(kind)
    toast(text)
  }
  // О самом сообщении: исправляли ли его, дошло ли. На компьютере это подсказки у времени и галочек
  const about: string[] = []
  if (entry.edited !== null) about.push(t('Исправлено в {time}', { time: formatTime(entry.edited) }))
  if (entry.mine && !saved && (people === null || entry.read === null)) about.push(deliveryText(entry, people !== null))
  const shown = entry.image !== null && entry.image.state === 'ready'
  const sticker = isOwnSticker(entry.text, entry.image !== null)

  if (page === 'readers' && people !== null) return <ReadersSheet chatId={chatId} entry={entry} people={people} onClose={onClose} />
  if (page === 'reactors' && people !== null) return <ReactorsSheet entry={entry} people={people} nameOf={nameOf} onClose={onClose} />
  if (page === 'remove') {
    const others = people === null ? null : people.filter((person) => person.member && !person.me).length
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
      {shown && <MenuRow icon="Copy" label={t('Копировать картинку')} testID="menu-copy-picture" onPress={act(() => told(copyPicture(chatId, entry).then(() => toast(t('Скопировано')))))} />}
      {canWrite && entry.mine && (editable(entry) || entry.card !== null) && <MenuRow icon="Pencil" label={t('Изменить')} testID="menu-edit" onPress={act(onEdit)} />}
      {!saved && <MenuRow icon="Bookmark" label={t('В сохранённые')} testID="menu-keep" onPress={act(() => told(keepMessage(chatId, entry.pos).then(onKept)))} />}
      {canWrite && onDraw !== undefined && shown && !sticker && entry.image?.mime !== 'image/gif' && <MenuRow icon="Brush" label={t('Дорисовать')} testID="menu-draw" onPress={act(onDraw)} />}
      {shown && sticker && <MenuRow icon="Sticker" label={t('В мои стикеры')} testID="menu-keep-sticker" onPress={act(() => told(collections.stickers.keep(chatId, entry.pos).then(taken('stickers', t('Стикер добавлен в ваши')))))} />}
      {shown && !sticker && entry.image?.mime === 'image/gif' && (
        <MenuRow icon="Gif" label={t('В гифки')} testID="menu-keep-gif" onPress={act(() => told(collections.gifs.keep(chatId, entry.pos).then(taken('gifs', t('Гифка добавлена в ваши')))))} />
      )}
      {canKeep(entry) && <MenuRow icon="Download" label={entry.file !== null ? t('Сохранить файл') : t('Сохранить в галерею')} testID="menu-save" onPress={act(() => told(saveAttachment(chatId, entry)))} />}
      {canKeep(entry) && <MenuRow icon="Share" label={t('Поделиться')} testID="menu-share" onPress={act(() => told(shareAttachment(chatId, entry)))} />}
      {people !== null && entry.reactions.length > 0 && <MenuRow icon="Smile" label={t('Реакции: {count}', { count: entry.reactions.reduce((all, one) => all + one.count, 0) })} testID="menu-reactors" onPress={() => setPage('reactors')} />}
      {people !== null && entry.read !== null && <MenuRow icon="DoubleCheck" label={t('Прочитали: {count}', { count: entry.read.count })} testID="menu-readers" onPress={() => setPage('readers')} />}
      {about.length > 0 && (
        <Text size="s" tone="muted" testID="menu-read" style={s.read}>
          {about.join('\n')}
        </Text>
      )}
      <MenuRow icon="Trash" label={t('Удалить…')} testID="menu-remove" onPress={() => setPage('remove')} />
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
