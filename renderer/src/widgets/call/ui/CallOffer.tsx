import { type CallSession } from '@/features/call'
import { type GoingCall } from '@/entities/call'
import { ChatAvatar, chatTitle, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { Button, CloseIcon, IconButton, Popover, Text } from '@/shared/ui'
import s from './CallPanel.module.css'

interface Props {
  // Чат с организатором, а у звонка из группы — сама группа
  chat: ChatInfo
  offer: GoingCall
  session: CallSession
}

// Групповой звонок идёт без нас: звонили, пока приложение было закрыто, или связь пропала. Войти можно самому
export function CallOffer({ chat, offer, session }: Props) {
  return (
    <Popover className={s.root} data-layer="call" role="region" aria-label={t('Идёт групповой звонок')} data-testid="call-offer" data-chat-id={chat.id}>
      <div className={s.head}>
        <ChatAvatar chat={chat} size={44} />
        <div className={s.about}>
          <Text as="div" size="l" weight="bold" truncate>
            {chatTitle(chat)}
          </Text>
          <Text as="div" tone="muted">
            {chat.group !== null ? t('Идёт звонок в группе, вас ждут') : t('Идёт групповой звонок, вас ждут')}
          </Text>
        </div>
        <IconButton label={t('Закрыть')} size="s" data-testid="call-offer-close" onClick={session.declineOffer}>
          <CloseIcon size={16} />
        </IconButton>
      </div>
      <div className={s.action}>
        <Button data-testid="call-offer-join" onClick={() => session.join(offer)}>
          {t('Войти')}
        </Button>
      </div>
    </Popover>
  )
}
