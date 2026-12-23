import { useEffect, useRef } from 'react'
import { StyleSheet, View, type TextInputInstance } from 'react-native'
import { MAX_ITEM, MAX_TITLE, useTodoLines } from '@/features/saved-notes'
import { type CardDraft, type TodoCard } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Field, IconButton, Input } from '~/shared/ui'
import { FormActions } from './FormActions'

interface Props {
  card: TodoCard | null
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

// Список дел строками. Ввод переходит к следующей, вставленный текст из нескольких строк раскладывается по делам
export function TodoForm({ card, onSave, onClose }: Props) {
  const { title, setTitle, lines, focusAt, empty, change, remove, erase, split, draft } = useTodoLines(card)
  const fields = useRef(new Map<number, TextInputInstance>())
  const { busy, error, run } = useAction()

  useEffect(() => {
    if (focusAt.current === null) return
    const field = fields.current.get(focusAt.current)
    focusAt.current = null
    field?.focus()
  }, [lines, focusAt])

  return (
    <>
      <Field label={t('Название')}>
        <Input testID="todo-title" accessibilityLabel={t('Название')} placeholder={t('Например, Купить')} value={title} maxLength={MAX_TITLE} onChangeText={setTitle} />
      </Field>
      <Field label={t('Дела')} hint={t('Можно вставить готовый список: каждая строка станет отдельным делом.')}>
        {lines.map(({ n, text }, index) => (
          <View key={n} style={s.line}>
            <Input
              ref={(field) => {
                if (field === null) return undefined
                fields.current.set(n, field)
                return () => void fields.current.delete(n)
              }}
              // Длинное дело видно целиком. Ввод и вставка приходят сюда переводом строки
              multiline
              style={s.input}
              testID="todo-line"
              accessibilityLabel={t('Дело {index}', { index: index + 1 })}
              placeholder={index === 0 ? t('Первое дело') : t('Ещё дело')}
              value={text}
              // Вставленный список длиннее одного дела: обрезают его уже по строкам
              onChangeText={(next) => (next.includes('\n') ? split(index, next) : change(n, next.slice(0, MAX_ITEM)))}
              onKeyPress={({ nativeEvent }) => void (nativeEvent.key === 'Backspace' && erase(index))}
            />
            {index + 1 < lines.length || text !== '' ? <IconButton name="Close" label={t('Убрать дело')} testID="todo-remove" onPress={() => remove(n)} /> : <View style={s.gap} />}
          </View>
        ))}
      </Field>
      <FormActions busy={busy} error={error} empty={empty} onSave={() => run(() => onSave(draft()), onClose)} onClose={onClose} />
    </>
  )
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minHeight: 46, textAlignVertical: 'center' },
  gap: { width: 48 }
})
