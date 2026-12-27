import { useState } from 'react'
import { inviteMessage, makeKotInvite, stopKotInvite, useGuests } from '@/entities/guest'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ShowQrButton } from '@/shared/qr'
import { Button, Code, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'

// «Пригласить в Kot»: одно приглашение на всех. Кто его вставит, попросит о чате, а впустить его или нет, решаете вы
export function InviteToKotDialog({ onClose }: { onClose: () => void }) {
  const state = useGuests()
  const [stopping, setStopping] = useState(false)
  const { busy, error, run } = useAction()
  const invite = state === null ? null : state.invite
  return (
    <Dialog title={t('Пригласить в Kot')} onClose={onClose}>
      <Text as="p">
        {t('Одно приглашение на всех: отправьте его кому хотите, хоть сразу нескольким людям. Тот, кто вставит его в свой Kot, попросит вас о чате. Без вашего согласия чат не начнётся.')}
      </Text>
      {state !== null && invite === null && (
        <DialogActions>
          <Button data-testid="kot-invite-make" disabled={busy} onClick={() => run(makeKotInvite)}>
            {t('Создать приглашение')}
          </Button>
        </DialogActions>
      )}
      {invite !== null && (
        <>
          <Code data-testid="kot-invite">{invite}</Code>
          <Text as="p" tone="muted">
            {t('Прочитать вашу переписку с ним нельзя. Но кто его получит, узнает ваш адрес Kot, а найдя ваше устройство в сети — и сетевой адрес.')}
          </Text>
          {stopping ? (
            <>
              <Text as="p" data-testid="kot-invite-stop-ask">
                {t('Отключить приглашение? По нему больше никто не попросится, а просьбы без ответа пропадут. Чаты с теми, кого вы приняли, останутся.')}
              </Text>
              <DialogActions>
                <Button variant="soft" autoFocus onClick={() => setStopping(false)}>
                  {t('Оставить')}
                </Button>
                <Button variant="danger" data-testid="kot-invite-stop-yes" disabled={busy} onClick={() => run(stopKotInvite, () => setStopping(false))}>
                  {t('Отключить')}
                </Button>
              </DialogActions>
            </>
          ) : (
            <DialogActions>
              <Button variant="soft" data-testid="kot-invite-stop" onClick={() => setStopping(true)}>
                {t('Отключить')}
              </Button>
              <ShowQrButton text={invite} title={t('Приглашение в Kot')} hint={t('В Kot на другом устройстве: «Войти по приглашению» → «Сканировать QR».')} asPicture testId="kot-invite-qr" />
              <CopyButton text={inviteMessage(invite)} label={t('Скопировать сообщение')} testId="kot-invite-copy" />
            </DialogActions>
          )}
        </>
      )}
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
    </Dialog>
  )
}
