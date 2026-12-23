import { useState } from 'react'
import { isSaved } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useKot } from '~/entities/messenger'
import { askUnrestricted, isOnline, openNotices } from '~/shared/native'
import { Button, Notice, Row, Text } from '~/shared/ui'
import { usePermits } from '../model/usePermits'

const LATER_KEY = 'kot.online.later'

// Над списком чатов: Android не даст Kot сказать о сообщении. Сам он об этом не предупреждает, а человек узнал бы,
// только пропустив письмо. Пока писать некому, полосы нет. «Не сейчас» прячет её насовсем: то же есть в настройках
export function OnlineNotice() {
  const { chats } = useKot()
  const { allowed, free } = usePermits()
  const [later, setLater] = useState(() => localStorage.getItem(LATER_KEY) !== null)
  if (later || (allowed && free) || isOnline() === false || chats.every(isSaved)) return null
  return (
    <Notice tone="accent" testID="online-notice">
      <Text weight="bold">{t('Вы можете пропустить сообщение')}</Text>
      <Text size="s" tone="muted">
        {allowed ? t('Когда телефон лежит, Android отключает Kot от сети. Разрешите ему работать в фоне.') : t('Android не показывает уведомления Kot. Включите их в настройках.')}
      </Text>
      <Row>
        <Button testID="online-allow" onPress={allowed ? askUnrestricted : openNotices}>
          {allowed ? t('Разрешить') : t('Открыть настройки')}
        </Button>
        <Button
          variant="soft"
          testID="online-later"
          onPress={() => {
            localStorage.setItem(LATER_KEY, 'yes')
            setLater(true)
          }}
        >
          {t('Не сейчас')}
        </Button>
      </Row>
    </Notice>
  )
}
