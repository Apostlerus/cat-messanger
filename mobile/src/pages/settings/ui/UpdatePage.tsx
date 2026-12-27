import { useEffect, useState } from 'react'
import { RELEASE_NOTES, useUpdate } from '@/features/apply-update'
import { appInfo } from '@/shared/api'
import { t } from '@/shared/lang'
import { formatTime } from '@/shared/lib'
import { NoteLines, UpdateStatus } from '~/features/apply-update'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, Heading, Page, Row, Text } from '~/shared/ui'

// Обновление: какая версия стоит, что с новой и что нового в этой и в прежних
export function UpdatePage({ navigation }: ScreenProps<'Update'>) {
  const update = useUpdate()
  const { info, error, busy, checked, check, skip } = update
  const [version, setVersion] = useState('')
  useEffect(() => void appInfo().then((app) => setVersion(app.version)), [])
  const [latest, ...older] = RELEASE_NOTES
  const skippable = info.state === 'ready' || info.state === 'waiting' || info.state === 'manual' || info.state === 'blocked'
  return (
    <Page title={t('Обновление')} onBack={navigation.goBack} testID="update">
      <Text testID="update-current">{t('Сейчас стоит Kot {version}', { version })}</Text>
      {info.state === 'none' ? (
        <>
          <Text size="s" tone="muted" testID="update-none">
            {t('Новее версии нет. Kot проверяет сам, при запуске и раз в 10–12 минут.{checked}', { checked: checked === null ? '' : t(' Проверено в {time}.', { time: formatTime(checked) }) })}
          </Text>
          {error !== null && <ErrorText testID="update-error">{error}</ErrorText>}
          <Row>
            <Button variant="soft" testID="update-check" disabled={busy} onPress={check}>
              {t('Проверить сейчас')}
            </Button>
          </Row>
        </>
      ) : (
        <>
          <Heading>{t('Новая версия')}</Heading>
          <UpdateStatus update={update}>
            {skippable && (
              <Button variant="soft" testID="update-skip" disabled={busy} onPress={skip}>
                {t('Пропустить')}
              </Button>
            )}
          </UpdateStatus>
        </>
      )}
      {latest !== undefined && (
        <>
          <Heading>{t('Что нового в {version}', { version: latest.version })}</Heading>
          <NoteLines note={latest} testID="update-notes" />
        </>
      )}
      {older.length > 0 && (
        <Row>
          <Button variant="soft" testID="update-older" onPress={() => navigation.navigate('News')}>
            {t('Прежние версии: {count}', { count: older.length })}
          </Button>
        </Row>
      )}
      <Heading>{t('Откуда берётся')}</Heading>
      <Text size="s" tone="muted">
        {t('Новую версию Kot получает по своей сети, от других Kot, и принимает только подписанную выпускающим. Скачивается то, что изменилось. По мобильной сети Kot сам не качает, а ставит версию, только когда вы нажмёте «Обновить».')}
      </Text>
      <Heading>{t('Если спросит Play Защита')}</Heading>
      <Text size="s" tone="muted">
        {t('Google не знает Kot, поэтому на телефоне с его сервисами может появиться «Рекомендуется проверка приложения». «Проверить» отправит в Google файл программы, вашей переписки в нём нет. Поставить без отправки: «Подробнее» → «Установить без проверки».')}
      </Text>
    </Page>
  )
}
