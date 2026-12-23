import { useState } from 'react'
import { createChat, renameContact } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { CopyButton, ShareButton } from '~/shared/clipboard'
import { pasteText } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { ScanQrButton, ShowQrButton } from '~/shared/qr'
import { Button, Code, ErrorText, Field, Input, Page, Row, Text } from '~/shared/ui'

// Новый чат: адрес собеседника, а в ответ — приглашение для него
export function NewChatPage({ navigation }: ScreenProps<'NewChat'>) {
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [made, setMade] = useState<{ id: string; invite: string; existing: boolean } | null>(null)
  const { busy, error, run } = useAction()

  const submit = () =>
    run(async () => {
      const created = await createChat(address)
      // Подпись необязательна. У чата, который уже был, прежнюю подпись пустым полем не снимаем
      if (name.trim() !== '') await renameContact(address, name)
      return created
    }, setMade)

  return (
    <Page title={t('Новый чат')} onBack={navigation.goBack} testID="new-chat">
      {made === null ? (
        <>
          <Field label={t('Адрес собеседника')}>
            <Input code multiline testID="new-chat-address" value={address} placeholder={t('52 знака: собеседник видит свой адрес у себя в меню')} onChangeText={setAddress} />
          </Field>
          <Row>
            <ScanQrButton testID="new-chat-scan" onRead={setAddress} />
            <Button variant="soft" onPress={() => void pasteText().then(setAddress)}>
              {t('Вставить')}
            </Button>
          </Row>
          <Field label={t('Как его подписать')}>
            <Input testID="new-chat-name" value={name} maxLength={64} placeholder={t('Необязательно. Подпись видите только вы')} onChangeText={setName} />
          </Field>
          {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
          <Row>
            <Button testID="new-chat-submit" disabled={busy || address.trim() === ''} onPress={submit}>
              {t('Создать чат')}
            </Button>
          </Row>
        </>
      ) : (
        <>
          <Text style={{ marginBottom: 8 }}>{made.existing ? t('Чат с этим человеком уже есть. Его приглашение:') : t('Чат создан. Передайте собеседнику приглашение:')}</Text>
          <Code testID="invite-text">{made.invite}</Code>
          <Text size="s" tone="muted" style={{ marginTop: 8 }}>
            {t('Собеседник вставит его у себя в «Войти по приглашению». Приглашение — секрет чата: кто его видел, может читать переписку. Писать в чат сможет только владелец адреса, который вы указали.')}
          </Text>
          <Row>
            <ShareButton text={made.invite} variant="soft" label={t('Отправить')} testID="invite-share" />
            <CopyButton text={made.invite} label={t('Скопировать приглашение')} testID="invite-copy" />
            <ShowQrButton text={made.invite} title={t('Приглашение в чат')} hint={t('На другом устройстве: «Войти по приглашению» → «Сканировать QR». Приглашение — секрет чата: показывайте код только тому, кого приглашаете.')} testID="invite-qr" />
            <Button testID="new-chat-open" onPress={() => navigation.replace('Chat', { id: made.id })}>
              {t('Открыть чат')}
            </Button>
          </Row>
        </>
      )}
    </Page>
  )
}
