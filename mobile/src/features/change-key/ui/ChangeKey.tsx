import { useState } from 'react'
import { changeKeyQuestion } from '@/features/change-key'
import { changeChatKey, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Sheet, Text } from '~/shared/ui'

// Кнопка «Сменить ключ» и панель с вопросом «точно?». При отзыве устройства ключ меняется сам, а кнопка нужна, когда
// приглашение увидел посторонний
export function ChangeKey({ chat, canChange }: { chat: ChatInfo; canChange: boolean }) {
  const [asking, setAsking] = useState(false)
  const { busy, error, run } = useAction()
  return (
    <>
      <Row>
        <Button variant="soft" testID="chat-key-change" disabled={!canChange} onPress={() => setAsking(true)}>
          {t('Сменить ключ')}
        </Button>
      </Row>
      {asking && (
        <Sheet
          title={t('Ключ чата')}
          testID="chat-key-sheet"
          onClose={() => setAsking(false)}
          footer={
            <>
              {error !== null && <ErrorText testID="chat-key-error">{error}</ErrorText>}
              <Row>
                <Button testID="chat-key-confirm" disabled={busy} onPress={() => run(() => changeChatKey(chat.id), () => setAsking(false))}>
                  {t('Сменить')}
                </Button>
                <Button variant="soft" disabled={busy} onPress={() => setAsking(false)}>
                  {t('Отмена')}
                </Button>
              </Row>
            </>
          }
        >
          <Text testID="chat-key-question">{changeKeyQuestion(chat)}</Text>
        </Sheet>
      )}
    </>
  )
}
