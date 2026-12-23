import { useMemo, useState } from 'react'
import { inviteMessage, makeKotInvite, stopKotInvite, useGuests } from '@/entities/guest'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { CopyButton, ShareButton } from '~/shared/clipboard'
import { qrRows, ShowQrButton } from '~/shared/qr'
import { Button, Code, ErrorText, Heading, Row, Text } from '~/shared/ui'

// Приглашение в Kot, одно на всех. Кто его вставит, попросит о чате, а впустить его или нет, решаете вы
export function InviteToKot() {
  const state = useGuests()
  const [stopping, setStopping] = useState(false)
  const { busy, error, run } = useAction()
  const invite = state === null ? null : state.invite
  return (
    <>
      <Text>{t('Одно приглашение на всех: отправьте его кому хотите, хоть сразу нескольким людям. Тот, кто вставит его в свой Kot, попросит вас о чате. Без вашего согласия чат не начнётся.')}</Text>
      {state !== null && invite === null && (
        <Row>
          <Button testID="kot-invite-make" disabled={busy} onPress={() => run(makeKotInvite)}>
            {t('Создать приглашение')}
          </Button>
        </Row>
      )}
      {invite !== null && <Ready invite={invite} />}
      {invite !== null && (
        <>
          <Heading>{t('Отключить приглашение')}</Heading>
          <Text size="s" tone="muted" testID={stopping ? 'kot-invite-stop-ask' : undefined}>
            {t('По нему больше никто не попросится, а просьбы без ответа пропадут. Чаты с теми, кого вы приняли, останутся. Новое приглашение можно создать в любую минуту.')}
          </Text>
          <Row>
            {stopping ? (
              <>
                <Button variant="danger" testID="kot-invite-stop-yes" disabled={busy} onPress={() => run(stopKotInvite, () => setStopping(false))}>
                  {t('Точно отключить')}
                </Button>
                <Button variant="soft" onPress={() => setStopping(false)}>
                  {t('Оставить')}
                </Button>
              </>
            ) : (
              <Button variant="dangerOutline" testID="kot-invite-stop" onPress={() => setStopping(true)}>
                {t('Отключить')}
              </Button>
            )}
          </Row>
        </>
      )}
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
    </>
  )
}

function Ready({ invite }: { invite: string }) {
  const message = inviteMessage(invite)
  const picture = useMemo(() => qrRows(invite), [invite])
  return (
    <>
      <Heading>{t('Приглашение')}</Heading>
      <Code testID="kot-invite">{invite}</Code>
      <Row>
        <ShareButton text={message} label={t('Отправить')} testID="kot-invite-share" />
        <ShareButton text={message} picture={picture} variant="soft" label={t('Отправить картинкой')} testID="kot-invite-share-qr" />
        <CopyButton text={message} label={t('Скопировать сообщение')} testID="kot-invite-copy" />
        <ShowQrButton text={invite} title={t('Приглашение в Kot')} hint={t('В Kot на другом устройстве: «Войти по приглашению» → «Сканировать QR».')} testID="kot-invite-qr" />
      </Row>
      <Text size="s" tone="muted" style={{ marginTop: 10 }}>
        {t('Прочитать вашу переписку с ним нельзя. Но кто его получит, узнает ваш адрес Kot, а найдя ваше устройство в сети — и сетевой адрес.')}
      </Text>
    </>
  )
}
