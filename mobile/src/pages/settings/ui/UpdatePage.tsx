import { useEffect, useState } from 'react'
import { useUpdate } from '@/features/apply-update'
import { appInfo } from '@/shared/api'
import { formatTime } from '@/shared/lib'
import { UpdateStatus } from '~/features/apply-update'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, Heading, Page, Row, Text } from '~/shared/ui'

// Обновление: какая версия стоит и что с новой
export function UpdatePage({ navigation }: ScreenProps<'Update'>) {
  const update = useUpdate()
  const { info, error, busy, checked, check, skip } = update
  const [version, setVersion] = useState('')
  useEffect(() => void appInfo().then((app) => setVersion(app.version)), [])
  const skippable = info.state === 'ready' || info.state === 'waiting' || info.state === 'manual' || info.state === 'blocked'
  return (
    <Page title="Обновление" onBack={navigation.goBack} testID="update">
      <Text testID="update-current">{'Сейчас стоит Kot ' + version}</Text>
      {info.state === 'none' ? (
        <>
          <Text size="s" tone="muted" testID="update-none">
            {'Новее версии нет. Kot проверяет сам, при запуске и раз в 10–12 минут.' + (checked === null ? '' : ' Проверено в ' + formatTime(checked) + '.')}
          </Text>
          {error !== null && <ErrorText testID="update-error">{error}</ErrorText>}
          <Row>
            <Button variant="soft" testID="update-check" disabled={busy} onPress={check}>
              Проверить сейчас
            </Button>
          </Row>
        </>
      ) : (
        <>
          <Heading>Новая версия</Heading>
          <UpdateStatus update={update}>
            {skippable && (
              <Button variant="soft" testID="update-skip" disabled={busy} onPress={skip}>
                Пропустить
              </Button>
            )}
          </UpdateStatus>
        </>
      )}
      <Heading>Откуда берётся</Heading>
      <Text size="s" tone="muted">
        Новую версию Kot получает по своей сети, от других Kot, и принимает только подписанную выпускающим. Скачивается то, что изменилось. По мобильной сети Kot сам не качает, а ставит версию, только когда вы нажмёте «Обновить».
      </Text>
      <Heading>Если спросит Play Защита</Heading>
      <Text size="s" tone="muted">
        Google не знает Kot, поэтому на телефоне с его сервисами может появиться «Рекомендуется проверка приложения». «Проверить» отправит в Google файл программы, вашей переписки в нём нет. Поставить без отправки: «Подробнее» → «Установить без проверки».
      </Text>
    </Page>
  )
}
