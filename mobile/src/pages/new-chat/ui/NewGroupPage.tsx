import { useState } from 'react'
import { StyleSheet } from 'react-native'
import { addressesOf, createGroup, GROUP_LIMIT } from '@/entities/chat'
import { CREATE_HINT, TITLE_EXAMPLE } from '@/features/create-group'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { GroupCandidates } from '~/entities/chat'
import { useKot } from '~/entities/messenger'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, Field, Heading, Input, Page, Row, Text } from '~/shared/ui'

// Новая группа: название и кого позвать. Создатель в ней сразу, остальные получают приглашение и решают сами
export function NewGroupPage({ navigation }: ScreenProps<'NewGroup'>) {
  const { chats } = useKot()
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const { busy, error, run } = useAction()

  return (
    <Page title={t('Новая группа')} onBack={navigation.goBack} testID="new-group">
      <Field label={t('Название')}>
        <Input testID="new-group-title" value={title} maxLength={64} placeholder={TITLE_EXAMPLE} onChangeText={setTitle} />
      </Field>
      <Heading>{t('Кого позвать')}</Heading>
      <GroupCandidates chats={chats} present={[]} room={GROUP_LIMIT - 1} picked={picked} onChange={setPicked} />
      <Text size="s" tone="muted" style={s.hint}>
        {CREATE_HINT}
      </Text>
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
      <Row>
        <Button testID="new-group-submit" disabled={busy || title.trim() === ''} onPress={() => run(() => createGroup(title, addressesOf(chats, picked)), ({ id }) => navigation.replace('Chat', { id }))}>
          {t('Создать группу')}
        </Button>
      </Row>
    </Page>
  )
}

const s = StyleSheet.create({
  hint: { marginTop: 12 }
})
