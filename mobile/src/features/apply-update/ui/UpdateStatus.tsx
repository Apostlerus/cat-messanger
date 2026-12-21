import { type ReactNode } from 'react'
import { type Update, type UpdateInfo } from '@/features/apply-update'
import { formatSize } from '@/shared/lib'
import { Button, ErrorText, Meter, Row, Text } from '~/shared/ui'

// Коротко, что с новой версией: для заголовка и строки в настройках. null — новее ничего нет
export function updateTitle({ state, version, allow }: UpdateInfo): string | null {
  if (state === 'none') return null
  if (state === 'loading') return 'Скачивается версия ' + version
  if (state === 'skipped') return 'Версия ' + version + ' пропущена'
  if (state !== 'ready') return 'Вышла версия ' + version
  return allow === true ? 'Android просит разрешения' : 'Готова версия ' + version
}

function explain({ state, notes, allow }: UpdateInfo): string {
  const what = notes === '' ? '' : notes + ' '
  if (state === 'ready' && allow === true) return 'Откройте настройки, включите для Kot «Разрешить установку из этого источника» и вернитесь. Если Kot при этом закроется, откройте его и нажмите «Обновить» ещё раз.'
  if (state === 'ready') return what + 'Kot закроется на несколько секунд, переписка останется. Android может спросить согласия.'
  if (state === 'waiting') return what + 'Телефон сейчас не в Wi-Fi. Когда Wi-Fi появится, Kot скачает её сам.'
  if (state === 'loading') return 'Когда всё будет готово, Kot предложит обновиться.'
  if (state === 'blocked') return 'На телефоне не хватает места, чтобы её подготовить. Освободите его, и Kot попробует ещё раз.'
  if (state === 'skipped') return 'Она не встанет, и Kot о ней не напоминает. Следующая придёт как обычно.'
  return 'Сама она на этот телефон не встанет: возьмите новый файл Kot там же, где брали этот. Переписка останется.'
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
          <Meter label="Сколько скачано" value={info.done / info.total} />
          <Text size="s" tone="muted" testID="update-progress">
            {'Скачано ' + formatSize(info.done) + ' из ' + formatSize(info.total)}
          </Text>
        </>
      )}
      {trouble !== null && <ErrorText testID="update-error">{trouble}</ErrorText>}
      <Row>
        {info.state === 'ready' && info.allow === true && (
          <Button testID="update-allow" disabled={busy} onPress={allow}>
            Открыть настройки
          </Button>
        )}
        {info.state === 'ready' && info.allow !== true && (
          <Button testID="update-restart" disabled={busy} onPress={restart}>
            Обновить
          </Button>
        )}
        {info.state === 'waiting' && (
          <Button testID="update-fetch" disabled={busy} onPress={download}>
            {'Скачать ' + formatSize(info.total - info.done)}
          </Button>
        )}
        {info.state === 'skipped' && (
          <Button variant="soft" testID="update-unskip" disabled={busy} onPress={unskip}>
            Всё-таки поставить
          </Button>
        )}
        {children}
      </Row>
    </>
  )
}
