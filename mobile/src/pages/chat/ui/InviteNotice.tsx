import { useEffect, useState } from 'react'
import { fetchInvite, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { CopyButton, ShareButton } from '~/shared/clipboard'
import { ShowQrButton } from '~/shared/qr'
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
      <Text size="s">{t('Передайте собеседнику это приглашение: он вставит его у себя в «Войти по приглашению». Сообщения, написанные до его входа, дойдут, когда вы оба окажетесь в сети.')}</Text>
      <Code testID="chat-invite">{invite}</Code>
      <Row>
        <ShareButton text={invite} variant="soft" label={t('Отправить')} />
        <CopyButton text={invite} label={t('Скопировать приглашение')} />
        <ShowQrButton text={invite} title={t('Приглашение в чат')} hint={t('На другом устройстве: «Войти по приглашению» → «Сканировать QR». Приглашение — секрет чата: показывайте код только тому, кого приглашаете.')} testID="chat-invite-qr" />
      </Row>
      <Text size="s" tone="muted">
        {t('Кто видел приглашение, может читать этот чат, пока вы не смените ключ в сведениях о собеседнике.')}
      </Text>
    </Notice>
  )
}
