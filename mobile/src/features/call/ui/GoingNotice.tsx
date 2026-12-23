import { StyleSheet } from 'react-native'
import { type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { joinTalk, useCall } from '~/entities/call'
import { Button, Notice, Row, Text } from '~/shared/ui'

// Групповой звонок идёт без нас: его собрал собеседник или в группе кто-то позвонил. Полоса стоит, пока звонок идёт:
// войти можно в любую минуту
export function GoingNotice({ chat, onError }: { chat: ChatInfo; onError: (text: string) => void }) {
  const { state, calling } = useCall()
  const going = calling ? undefined : state?.going.find(({ chatId }) => chatId === chat.id)
  if (going === undefined) return null
  return (
    <Notice tone="accent" testID="going-notice">
      <Row>
        <Text style={s.text}>{chat.group !== null ? t('Идёт звонок') : t('Идёт групповой звонок')}</Text>
        <Button testID="going-join" onPress={() => void joinTalk(going).catch((err: Error) => onError(err.message))}>
          {t('Войти')}
        </Button>
      </Row>
    </Notice>
  )
}

const s = StyleSheet.create({ text: { flex: 1 } })
