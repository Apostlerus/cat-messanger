import { type ReactNode } from 'react'
import { type Update, type UpdateInfo } from '@/features/apply-update'
import { t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { Button, ErrorText, Meter, Row, Text } from '~/shared/ui'

// Коротко, что с новой версией: для заголовка и строки в настройках. null — новее ничего нет
export function updateTitle({ state, version, allow }: UpdateInfo): string | null {
  if (state === 'none') return null
  if (state === 'loading') return t('Скачивается версия {version}', { version })
  if (state === 'skipped') return t('Версия {version} пропущена', { version })
  if (state !== 'ready') return t('Вышла версия {version}', { version })
  return allow === true ? t('Android просит разрешения') : t('Готова версия {version}', { version })
}

function explain({ state, notes, allow }: UpdateInfo): string {
  const what = notes === '' ? '' : notes + ' '
  if (state === 'ready' && allow === true) return t('Откройте настройки, включите для Kot «Разрешить установку из этого источника» и вернитесь. Если Kot при этом закроется, откройте его и нажмите «Обновить» ещё раз.')
  if (state === 'ready') return t('{what}Kot закроется на несколько секунд, переписка останется. Android может спросить согласия.', { what })
  if (state === 'waiting') return t('{what}Телефон сейчас не в Wi-Fi. Когда Wi-Fi появится, Kot скачает её сам.', { what })
  if (state === 'loading') return t('Когда всё будет готово, Kot предложит обновиться.')
  if (state === 'blocked') return t('На телефоне не хватает места, чтобы её подготовить. Освободите его, и Kot попробует ещё раз.')
  if (state === 'skipped') return t('Она не встанет, и Kot о ней не напоминает. Следующая придёт как обычно.')
  return t('Сама она на этот телефон не встанет: возьмите новый файл Kot там же, где брали этот. Переписка останется.')
}

// Новая версия: что с ней и что можно сделать. children — остальные кнопки того места, где это показано
export function UpdateStatus({ update, children }: { update: Update; children?: ReactNode }) {
  const { info, error, busy, restart, download, allow, unskip } = update
  const trouble = error ?? info.trouble ?? null
  return (
    <>
      <Text weight="bold" testID="update-title">
        {updateTitle(info)}
      </Text>
      <Text size="s" tone="muted" testID="update-text">
        {explain(info)}
      </Text>
      {info.state === 'loading' && info.total > 0 && (
        <>
          <Meter label={t('Сколько скачано')} value={info.done / info.total} />
          <Text size="s" tone="muted" testID="update-progress">
            {t('Скачано {done} из {total}', { done: formatSize(info.done), total: formatSize(info.total) })}
          </Text>
        </>
      )}
      {trouble !== null && <ErrorText testID="update-error">{trouble}</ErrorText>}
      <Row>
        {info.state === 'ready' && info.allow === true && (
          <Button testID="update-allow" disabled={busy} onPress={allow}>
            {t('Открыть настройки')}
          </Button>
        )}
        {info.state === 'ready' && info.allow !== true && (
          <Button testID="update-restart" disabled={busy} onPress={restart}>
            {t('Обновить')}
          </Button>
        )}
        {info.state === 'waiting' && (
          <Button testID="update-fetch" disabled={busy} onPress={download}>
            {t('Скачать {size}', { size: formatSize(info.total - info.done) })}
          </Button>
        )}
        {info.state === 'skipped' && (
          <Button variant="soft" testID="update-unskip" disabled={busy} onPress={unskip}>
            {t('Всё-таки поставить')}
          </Button>
        )}
        {children}
      </Row>
    </>
  )
}
