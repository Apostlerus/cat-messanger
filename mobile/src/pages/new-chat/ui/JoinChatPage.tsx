import { useState } from 'react'
import { joinChat } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { pasteText } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, Field, Input, Page, Row } from '~/shared/ui'

// Войти по приглашению: вставить строку, полученную от создателя чата
export function JoinChatPage({ navigation }: ScreenProps<'JoinChat'>) {
  const [invite, setInvite] = useState('')
  const { busy, error, run } = useAction()
  return (
    <Page title="Войти по приглашению" onBack={navigation.goBack} testID="join-chat">
      <Field label="Приглашение" hint="Войти получится, когда создатель чата окажется в сети одновременно с вами.">
        <Input code multiline testID="join-invite" value={invite} placeholder="104 знака: строку выдаёт создатель чата" onChangeText={setInvite} />
      </Field>
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
      <Row>
        <Button testID="join-submit" disabled={busy || invite.trim() === ''} onPress={() => run(() => joinChat(invite), (joined) => navigation.replace('Chat', { id: joined.id }))}>
          Войти
        </Button>
        <Button variant="soft" onPress={() => void pasteText().then(setInvite)}>
          Вставить
        </Button>
      </Row>
    </Page>
  )
}
