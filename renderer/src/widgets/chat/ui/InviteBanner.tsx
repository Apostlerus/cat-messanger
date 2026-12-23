import { useEffect, useState } from 'react'
import { fetchInvite, type ChatInfo } from '@/entities/chat'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { ShowQrButton } from '@/shared/qr'
import { Code, Notice, Row, Text } from '@/shared/ui'
import s from './InviteBanner.module.css'

// Пока собеседник не вошёл, создателю показываем приглашение
export function InviteBanner({ chat }: { chat: ChatInfo }) {
  const [invite, setInvite] = useState<string | null>(null)
  useEffect(() => {
    fetchInvite(chat.id).then(setInvite, () => {})
    // Со сменой ключа меняется и приглашение
  }, [chat.id, chat.changedAt])
  if (invite === null) return null
  return (
    <Notice className={s.root} data-testid="invite-banner">
      <p>
        {t('Передайте собеседнику это приглашение: он вставит его у себя в «Войти по приглашению». Сообщения, написанные до его входа, дойдут, когда вы оба окажетесь в сети.')}
      </p>
      <Code data-testid="chat-invite">{invite}</Code>
      <Row>
        <CopyButton text={invite} label={t('Скопировать приглашение')} />
        <ShowQrButton text={invite} title={t('Приглашение в чат')} hint={t('На другом устройстве: «Войти по приглашению» → «Сканировать QR». Приглашение — секрет чата: показывайте код только тому, кого приглашаете.')} testId="chat-invite-qr" />
        <Text as="span" tone="muted">
          {t('Кто видел приглашение, может читать этот чат, пока вы не смените ключ в сведениях о собеседнике.')}
        </Text>
      </Row>
    </Notice>
  )
}
