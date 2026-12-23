import { useState } from 'react'
import { StyleSheet } from 'react-native'
import { chatTitle, eraseGroup, membersOf, type ChatInfo } from '@/entities/chat'
import { eraseQuestion } from '@/features/manage-group'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, MenuRow, Row, Sheet, Text } from '~/shared/ui'

interface QuestionProps {
  chat: ChatInfo
  // Удалили: чата больше нет, и экран, который его показывал, пора закрыть
  onErased: () => void
  onCancel: () => void
}

// Вопрос «Удалить группу?» с ответами — для группы, в которой нас больше нет. Стоит в панели: в сведениях о группе,
// в меню чата в списке и в самом чате
export function EraseQuestion({ chat, onErased, onCancel }: QuestionProps) {
  const { busy, error, run } = useAction()
  const others = membersOf(chat).some(({ me }) => !me)
  return (
    <>
      <Text style={s.words} testID="group-erase-question">
        {eraseQuestion(chatTitle(chat), others)}
      </Text>
      <Row>
        <Button variant="danger" testID="group-erase-confirm" disabled={busy} onPress={() => run(() => eraseGroup(chat.id), onErased)}>
          {t('Удалить')}
        </Button>
        <Button variant="soft" testID="group-erase-cancel" disabled={busy} onPress={onCancel}>
          {t('Отмена')}
        </Button>
      </Row>
      {error !== null && <ErrorText testID="group-erase-error">{error}</ErrorText>}
    </>
  )
}

// Панель с этим вопросом
export function EraseSheet({ chat, onErased, onClose }: { chat: ChatInfo; onErased: () => void; onClose: () => void }) {
  return (
    <Sheet title={t('Удалить группу')} onClose={onClose} testID="erase-sheet">
      <EraseQuestion chat={chat} onErased={onErased} onCancel={onClose} />
    </Sheet>
  )
}

// Удалить группу: строка и вопрос «точно?»
export function EraseGroup({ chat, onErased }: { chat: ChatInfo; onErased: () => void }) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <MenuRow icon="Trash" tone="danger" label={t('Удалить группу')} testID="group-erase" onPress={() => setAsking(true)} />
      {asking && <EraseSheet chat={chat} onErased={onErased} onClose={() => setAsking(false)} />}
    </>
  )
}

const s = StyleSheet.create({
  words: { marginVertical: 6 }
})
