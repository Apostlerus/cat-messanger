import { useState } from 'react'
import { joinChat } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { pasteText } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { ScanQrButton } from '~/shared/qr'
import { Button, ErrorText, Field, Input, Page, Row, Text } from '~/shared/ui'

// Войти по приглашению: вставить строку, полученную от создателя чата, или приглашение в Kot — одно на всех.
// По второму чат сразу не начинается: сначала тот, кто приглашал, должен согласиться
export function JoinChatPage({ navigation }: ScreenProps<'JoinChat'>) {
  const [invite, setInvite] = useState('')
  const [asked, setAsked] = useState(false)
  const { busy, error, run } = useAction()
  if (asked) {
    return (
      <Page title={t('Просьба отправлена')} onBack={navigation.goBack} testID="join-asked">
        <Text>{t('Это приглашение в Kot. Тот, кто его прислал, увидит вашу просьбу, когда вы оба будете в сети. Примет её — и чат сам появится в списке.')}</Text>
        <Row>
          <Button testID="join-asked-done" onPress={navigation.goBack}>
            {t('Понятно')}
          </Button>
        </Row>
      </Page>
    )
  }
  return (
    <Page title={t('Войти по приглашению')} onBack={navigation.goBack} testID="join-chat">
      <Field label={t('Приглашение')} hint={t('Войти получится, когда тот, кто вас зовёт, окажется в сети одновременно с вами.')}>
        <Input code multiline testID="join-invite" value={invite} placeholder={t('Приглашение или всё сообщение, в котором оно пришло')} onChangeText={setInvite} />
      </Field>
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
      <Row>
        <Button testID="join-submit" disabled={busy || invite.trim() === ''} onPress={() => run(() => joinChat(invite), (joined) => (joined.id === null ? setAsked(true) : navigation.replace('Chat', { id: joined.id })))}>
          {t('Войти')}
        </Button>
        <ScanQrButton testID="join-scan" onRead={setInvite} />
        <Button variant="soft" testID="join-paste" onPress={() => void pasteText().then(setInvite)}>
          {t('Вставить')}
        </Button>
      </Row>
    </Page>
  )
}
