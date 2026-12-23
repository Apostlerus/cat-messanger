import { LOCALE, t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { Button, Code, Disclosure, ErrorText, Meter, Row, SectionHeading, Text } from '@/shared/ui'
import { RELEASE_NOTES } from '../config/releaseNotes'
import { pieces, type ReleaseNote } from '../lib/notes'
import { type Update } from '../model/useUpdate'
import { manualText } from './UpdateNotice'
import s from './UpdateSettings.module.css'

interface Props {
  update: Update
  // Какая версия работает сейчас
  version: string
}

const time = (ms: number) => new Date(ms).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })

// Раздел настроек «Обновление»: какая версия работает, что с новой, и что нового — последняя версия открыто,
// прежние под раскрывающимся блоком
export function UpdateSettings({ update, version }: Props) {
  const { info, error, busy, checked, restart, skip, unskip, check } = update
  const [latest, ...older] = RELEASE_NOTES

  return (
    <div data-testid="update-settings" data-state={info.state}>
      <SectionHeading>{t('Версия')}</SectionHeading>
      <Text data-testid="update-current">{t('Сейчас работает Kot {version}.', { version })}</Text>
      <div className={s.status} data-testid="update-status">
        {info.state === 'none' && (
          <>
            <Text tone="muted" size="s">
              {t('Новее версии нет. Kot проверяет сам, при запуске и раз в 10–12 минут.')}
              {checked !== null && t(' Проверено в {time}.', { time: time(checked) })}
            </Text>
            <Row className={s.actions}>
              <Button size="s" variant="soft" data-testid="update-check" disabled={busy} onClick={check}>
                {t('Проверить сейчас')}
              </Button>
            </Row>
          </>
        )}
        {info.state === 'loading' && (
          <>
            <Text size="s">
              {t('{lead} Когда всё будет готово, Kot предложит перезапуститься.', { lead: info.shell ? t('Скачивается новый Electron — программа, в которой работает Kot.') : t('Скачивается версия {version}.', { version: info.version }) })}
            </Text>
            {info.total > 0 && (
              <>
                <Text tone="muted" size="s" data-testid="update-progress">
                  {t('{lead}Скачано {done} из {total}.', { lead: info.shell ? '' : t('С ней приходит новый Electron — программа, в которой работает Kot. '), done: formatSize(info.done), total: formatSize(info.total) })}
                </Text>
                <Meter label={t('Сколько скачано')} value={info.done / info.total} />
              </>
            )}
          </>
        )}
        {info.state === 'ready' && (
          <>
            <Text size="s">
              {info.shell ? <b>{t('Готов новый Electron.')}</b> : <b>{t('Готова версия ')}{info.version}.</b>}{t(' {notes}Обновление встанет при следующем запуске Kot или сейчас, по «Перезапустить».', { notes: info.shell ? '' : info.notes + ' ' })}
            </Text>
            <Row className={s.actions}>
              <Button size="s" data-testid="update-restart" disabled={busy} onClick={restart}>
                {t('Перезапустить')}
              </Button>
              <Button size="s" variant="soft" data-testid="update-skip" disabled={busy} onClick={skip}>
                {info.shell ? t('Пропустить') : t('Пропустить эту версию')}
              </Button>
            </Row>
          </>
        )}
        {(info.state === 'manual' || info.state === 'blocked') && (
          <>
            <Text size="s">
              <b>{t('Вышла версия ')}{info.version}.</b> {manualText(info.state)}
            </Text>
            <Row className={s.actions}>
              <Button size="s" variant="soft" data-testid="update-skip" disabled={busy} onClick={skip}>
                {t('Не напоминать о ней')}
              </Button>
            </Row>
          </>
        )}
        {info.state === 'skipped' && (
          <>
            <Text size="s">
              {info.shell ? (
                <>
                  <b>{t('Новый Electron пропущен.')}</b>{t(' Он не встанет, и Kot о нём не напоминает. Следующая версия придёт как обычно.')}
                </>
              ) : (
                <>
                  <b>{t('Версия ')}{info.version}{t(' пропущена.')}</b>{t(' Она не встанет, и Kot о ней не напоминает. Следующая версия придёт как обычно.')}
                </>
              )}
            </Text>
            <Row className={s.actions}>
              <Button size="s" variant="soft" data-testid="update-unskip" disabled={busy} onClick={unskip}>
                {t('Всё-таки поставить')}
              </Button>
            </Row>
          </>
        )}
        {error !== null && <ErrorText data-testid="update-error">{error}</ErrorText>}
      </div>

      {latest !== undefined && (
        <>
          <SectionHeading>{t('Что нового в {version}', { version: latest.version })}</SectionHeading>
          <NoteLines note={latest} testid="update-notes" />
        </>
      )}
      {older.length > 0 && (
        <Disclosure title={t('Прежние версии: {count}', { count: older.length })} data-testid="update-older">
          {older.map((note) => (
            <section key={note.version} className={s.older} data-testid="update-older-version" data-version={note.version}>
              <Text size="s" className={s.version}>
                <b>{note.version}</b>
                {note.date !== '' && ' · ' + note.date}
              </Text>
              <NoteLines note={note} />
            </section>
          ))}
        </Disclosure>
      )}
    </div>
  )
}

function NoteLines({ note, testid }: { note: ReleaseNote; testid?: string }) {
  return (
    <ul className={s.lines} data-testid={testid} data-version={note.version}>
      {note.lines.map((line, index) => (
        <li key={index} className={line.paragraph ? s.paragraph : undefined}>
          <Text as="span" size="s">
            {pieces(line.text).map((piece, at) =>
              piece.kind === 'bold' ? (
                <b key={at}>{piece.text}</b>
              ) : piece.kind === 'code' ? (
                <Code key={at} className={s.code}>
                  {piece.text}
                </Code>
              ) : (
                piece.text
              )
            )}
          </Text>
        </li>
      ))}
    </ul>
  )
}
