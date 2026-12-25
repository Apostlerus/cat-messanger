import { useState } from 'react'
import { cancelPairing, createIdentity, finishPairing, startPairing, type SetupState } from '@/entities/identity'
import { t } from '@/shared/lang'
import { useAction, type RunAction } from '@/shared/lib'
import { Peek, Winter } from '~/features/new-year'
import { CopyButton } from '~/shared/clipboard'
import { pasteText } from '~/shared/native'
import { ScanQrButton, ShowQrButton } from '~/shared/qr'
import { Button, CardPage, Choice, Code, ErrorText, Input, Row, Text, Title } from '~/shared/ui'

interface Props {
  state: SetupState
  onState: (state: SetupState) => void
}

// Первый запуск: личности на телефоне ещё нет. Человек создаёт новую или подключает телефон к той, что уже есть
export function SetupPage({ state, onState }: Props) {
  const { busy, error, run } = useAction()
  return (
    <CardPage testID="setup" behind={<Winter />} above={(free) => <Peek free={free} />}>
      <Title>Kot</Title>
      {state.stage === 'pairing' ? (
        <Pairing request={state.request ?? ''} busy={busy} run={run} onState={onState} />
      ) : (
        <>
          <Text>{t('На этом устройстве ещё нет личности. Личность — это ваш адрес и ключ, которым подписаны ваши сообщения.')}</Text>
          <Choice testID="setup-pair" disabled={busy} hint={t('Если Kot уже работает у вас на компьютере. Адрес, чаты и переписка будут те же. Компьютер понадобится один раз, сейчас.')} onPress={() => run(startPairing, onState)}>
            {t('Это моё второе устройство')}
          </Choice>
          <Choice testID="setup-create" variant="soft" disabled={busy} hint={t('Если вы здесь впервые.')} onPress={() => run(createIdentity, onState)}>
            {t('Создать новую личность')}
          </Choice>
        </>
      )}
      {error !== null && <ErrorText testID="setup-error">{error}</ErrorText>}
    </CardPage>
  )
}

// Подключение в два шага: показать запрос первому устройству и вставить его ответ
function Pairing({ request, busy, run, onState }: { request: string; busy: boolean; run: RunAction; onState: (state: SetupState) => void }) {
  const [response, setResponse] = useState('')
  return (
    <>
      <Text>
        <Text weight="bold">1.</Text>{t(' На устройстве, где Kot уже работает, откройте «Настройки» → «Мои устройства», нажмите «Подключить ещё одно устройство» и вставьте туда этот запрос:')}
      </Text>
      <Code testID="pair-request">{request}</Code>
      <Row>
        <ShowQrButton text={request} title={t('Запрос на подключение')} hint={t('На устройстве, где Kot уже работает: «Настройки» → «Мои устройства» → «Подключить ещё одно устройство» → «Сканировать QR».')} testID="pair-request-qr" />
        <CopyButton text={request} label={t('Скопировать запрос')} />
      </Row>
      <Text size="s" tone="muted">
        {t('Запрос не секрет: в нём только открытый ключ этого устройства.')}
      </Text>
      <Text style={{ marginTop: 12 }}>
        <Text weight="bold">2.</Text>{t(' То устройство выдаст ответ. Вставьте его сюда:')}
      </Text>
      <Input code multiline testID="pair-response" value={response} onChangeText={setResponse} placeholder={t('Длинная строка, около 560 знаков')} style={{ maxHeight: 160 }} />
      <Row>
        <ScanQrButton testID="pair-scan" onRead={setResponse} />
        <Button variant="soft" testID="pair-paste" onPress={() => void pasteText().then(setResponse)}>
          {t('Вставить')}
        </Button>
      </Row>
      <Text size="s" tone="muted">
        {t('Оба устройства должны побыть в сети одновременно, пока телефон получает чаты и входит в них. Потом он работает сам.')}
      </Text>
      <Row>
        <Button testID="pair-submit" disabled={busy || response.trim() === ''} onPress={() => run(() => finishPairing(response), onState)}>
          {t('Подключить')}
        </Button>
        <Button variant="soft" testID="pair-cancel" disabled={busy} onPress={() => run(cancelPairing, onState)}>
          {t('Назад')}
        </Button>
      </Row>
    </>
  )
}
