import { useState, type FormEvent } from 'react'
import { attestDevice } from '@/entities/device'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ScanQrButton, ShowQrButton } from '@/shared/qr'
import { Button, Code, ErrorText, Row, Text, TextArea } from '@/shared/ui'
import s from './AttestDevice.module.css'

// Подключить ещё одно своё устройство: вставить запрос, который оно показывает, и выдать на него ответ
export function AttestDevice() {
  const [open, setOpen] = useState(false)
  const [request, setRequest] = useState('')
  const [response, setResponse] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => attestDevice(request), setResponse)
  }

  if (!open) {
    return (
      <Button data-testid="device-add" onClick={() => setOpen(true)}>
        {t('Подключить ещё одно устройство')}
      </Button>
    )
  }

  return (
    <div className={s.root}>
      <h3>{t('Подключить ещё одно устройство')}</h3>
      {response === null ? (
        <form onSubmit={submit}>
          <p>
            {t('Запустите приложение на новом устройстве и выберите «Это моё второе устройство». Оно покажет запрос. Вставьте его сюда:')}
          </p>
          <TextArea
            data-testid="attest-request"
            rows={2}
            autoFocus
            spellCheck={false}
            value={request}
            placeholder={t('53 знака')}
            onChange={(evt) => setRequest(evt.target.value)}
          />
          <Row>
            <ScanQrButton testId="attest-scan" onRead={setRequest} />
          </Row>
          <Text tone="warning" size="s" className={s.warning} data-testid="attest-warning">
            {t('Вставляйте только запрос, который сами видите на экране своего нового устройства. Запрос, который вам прислали, вставлять нельзя: устройство, показавшее запрос, получит все ваши чаты и сможет писать от вашего имени.')}
          </Text>
          {error !== null && <ErrorText data-testid="attest-error">{error}</ErrorText>}
          <Button type="submit" className={s.submit} data-testid="attest-submit" disabled={busy || request.trim() === ''}>
            {t('Выдать ответ')}
          </Button>
        </form>
      ) : (
        <div>
          <p>{t('Ответ готов. Вставьте его на новом устройстве и не закрывайте это, пока новое не появится в списке выше:')}</p>
          <Code data-testid="attest-response">{response}</Code>
          <Row>
            <CopyButton text={response} label={t('Скопировать ответ')} />
            <ShowQrButton
              text={response}
              title={t('Ответ на подключение')}
              hint={t('На новом устройстве: под полем для ответа — «Сканировать QR». Открыть ответ может только устройство, показавшее запрос.')}
              testId="attest-response-qr"
            />
            <Text as="span" tone="muted">
              {t('Открыть ответ может только устройство, показавшее этот запрос.')}
            </Text>
          </Row>
        </div>
      )}
    </div>
  )
}
