import { useState } from 'react'
import { changeChatKey, chatKeyState, type ChatInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Label, Row } from '@/shared/ui'
import s from './ChangeKey.module.css'

interface Props {
  chat: ChatInfo
  // Можно ли менять ключ с этого устройства: с отозванного нельзя
  canChange: boolean
}

// Ключ чата: когда менялся, получил ли новый собеседник, и кнопка «Сменить ключ» с вопросом «точно?».
// При отзыве устройства ключ меняется сам, а кнопка нужна, когда приглашение увидел посторонний
export function ChangeKey({ chat, canChange }: Props) {
  const [confirm, setConfirm] = useState(false)
  const { busy, error, run } = useAction()

  return (
    <section className={s.root}>
      <Label>Ключ чата</Label>
      <p data-testid="chat-key-state">{chatKeyState(chat)}</p>
      {!confirm ? (
        <Button variant="soft" size="s" data-testid="chat-key-change" disabled={!canChange} onClick={() => setConfirm(true)}>
          Сменить ключ
        </Button>
      ) : (
        <>
          <p>
            Сменить ключ чата? Новые сообщения прочтёте только вы и собеседник. Тот, кто знает прежний ключ, например увидел
            ваше приглашение, прочтёт лишь написанное раньше.{' '}
            {chat.peerJoined
              ? 'Собеседник получит новый ключ сам, ему понадобится Kot 0.5.0 или новее.'
              : 'Приглашение тоже сменится: передайте собеседнику новое.'}
          </p>
          <Row>
            <Button size="s" data-testid="chat-key-confirm" disabled={busy} onClick={() => run(() => changeChatKey(chat.id), () => setConfirm(false))}>
              Сменить
            </Button>
            <Button variant="soft" size="s" disabled={busy} onClick={() => setConfirm(false)}>
              Отмена
            </Button>
          </Row>
        </>
      )}
      {error !== null && <ErrorText data-testid="chat-key-error">{error}</ErrorText>}
    </section>
  )
}
