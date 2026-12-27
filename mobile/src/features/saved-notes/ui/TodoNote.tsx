import { StyleSheet, View } from 'react-native'
import { describeTodo } from '@/features/saved-notes'
import { tickItem, type TodoCard } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { EmojiText } from '~/shared/emoji'
import { AttachmentAction, CheckLine, ErrorText, Text } from '~/shared/ui'

interface Props {
  chatId: string
  pos: number
  card: TodoCard
  onEdit?: () => void
  onLongPress: () => void
}

// Список дел: отметки ставятся прямо здесь и доходят до всех своих устройств
export function TodoNote({ chatId, pos, card, onEdit, onLongPress }: Props) {
  const { error, run } = useAction()
  return (
    <View testID="card-todo" style={s.root}>
      <Text weight="bold" testID="card-title">
        <EmojiText text={card.title === '' ? t('Список дел') : card.title} />
      </Text>
      {card.items.map((item) => (
        <CheckLine key={item.id} label={item.text} checked={item.done} disabled={onEdit === undefined} testID="todo-item" onChange={(on) => run(() => tickItem(chatId, pos, item.id, on))} onLongPress={onLongPress}>
          <EmojiText text={item.text} />
        </CheckLine>
      ))}
      <View style={s.foot}>
        <Text size="xs" tone="muted" testID="todo-count">
          {describeTodo(card).text}
        </Text>
        {onEdit !== undefined && (
          <AttachmentAction testID="card-edit" onPress={onEdit}>
            {t('Изменить')}
          </AttachmentAction>
        )}
      </View>
      {error !== null && <ErrorText testID="card-error">{error}</ErrorText>}
    </View>
  )
}

const s = StyleSheet.create({
  root: { width: 264, maxWidth: '100%' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }
})
