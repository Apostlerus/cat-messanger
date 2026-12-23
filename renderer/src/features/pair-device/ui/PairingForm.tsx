import { useState, type FormEvent } from 'react'
import { cancelPairing, finishPairing, type SetupState } from '@/entities/identity'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { type RunAction } from '@/shared/lib'
import { ScanQrButton, ShowQrButton } from '@/shared/qr'
import { Button, Code, Row, Text, TextArea } from '@/shared/ui'
import s from './PairingForm.module.css'

interface Props {
  // Запрос на подключение, который это устройство показывает первому
  request: string
  busy: boolean
  run: RunAction
  onState: (state: SetupState) => void
}

// Подключение в два шага: показать запрос первому устройству и вставить его ответ
export function PairingForm({ request, busy, run, onState }: Props) {
  const [response, setResponse] = useState('')

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => finishPairing(response), onState)
  }

  return (
    <form onSubmit={submit}>
      <p>
        <b>1.</b>{t(' На устройстве, где приложение уже работает, откройте «Мои устройства», нажмите «Подключить ещё одно устройство» и вставьте туда этот запрос:')}
      </p>
      <Code data-testid="pair-request">{request}</Code>
      <Row>
        <CopyButton text={request} label={t('Скопировать запрос')} />
        <ShowQrButton
          text={request}
          title={t('Запрос на подключение')}
          hint={t('На устройстве, где Kot уже работает: «Настройки» → «Мои устройства» → «Подключить ещё одно устройство» → «Сканировать QR».')}
          testId="pair-request-qr"
        />
        <Text as="span" tone="muted" className={s.hint}>
          {t('Запрос не секрет: в нём только открытый ключ этого устройства.')}
        </Text>
      </Row>

      <p className={s.step}>
        <b>2.</b>{t(' То устройство выдаст ответ. Вставьте его сюда:')}
      </p>
      <TextArea
        data-testid="pair-response"
        rows={6}
        spellCheck={false}
        value={response}
        placeholder={t('Длинная строка, около 560 знаков')}
        onChange={(evt) => setResponse(evt.target.value)}
      />
      <Row>
        <ScanQrButton testId="pair-scan" onRead={setResponse} />
      </Row>
      <Text tone="muted" className={s.hint}>
        {t('Оба устройства должны побыть в сети одновременно, пока это устройство получает чаты и входит в них. Потом оно работает само.')}
      </Text>
      <Row>
        <Button type="submit" data-testid="pair-submit" disabled={busy || response.trim() === ''}>
          {t('Подключить')}
        </Button>
        <Button variant="soft" data-testid="pair-cancel" disabled={busy} onClick={() => run(cancelPairing, onState)}>
          {t('Назад')}
        </Button>
      </Row>
    </form>
  )
}
