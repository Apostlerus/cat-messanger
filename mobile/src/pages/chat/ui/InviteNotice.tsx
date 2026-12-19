import { useEffect, useState } from 'react'
import { fetchInvite, type ChatInfo } from '@/entities/chat'
import { CopyButton } from '~/shared/clipboard'
import { Code, Notice, Row, Text } from '~/shared/ui'

// Пока собеседник не вошёл, создателю показываем приглашение
export function InviteNotice({ chat }: { chat: ChatInfo }) {
  const [invite, setInvite] = useState<string | null>(null)
  useEffect(() => {
    fetchInvite(chat.id).then(setInvite, () => {})
    // Со сменой ключа меняется и приглашение
  }, [chat.id, chat.changedAt])
  if (invite === null) return null
  return (
    <Notice testID="invite-notice">
      <Text size="s">Передайте собеседнику это приглашение: он вставит его у себя в «Войти по приглашению». Сообщения, написанные до его входа, дойдут, когда вы оба окажетесь в сети.</Text>
      <Code testID="chat-invite">{invite}</Code>
      <Row>
        <CopyButton text={invite} label="Скопировать приглашение" />
      </Row>
    </Notice>
  )
}
