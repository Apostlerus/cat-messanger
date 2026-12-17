import { Button, Code, Disclosure, ErrorText, Row, SectionHeading, Text } from '@/shared/ui'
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

const time = (ms: number) => new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })

// Раздел настроек «Обновление»: какая версия работает, что с новой, и что нового — последняя версия открыто,
// прежние под раскрывающимся блоком
export function UpdateSettings({ update, version }: Props) {
  const { info, error, busy, checked, restart, skip, unskip, check } = update
  const [latest, ...older] = RELEASE_NOTES

  return (
    <div data-testid="update-settings" data-state={info.state}>
      <SectionHeading>Версия</SectionHeading>
      <Text data-testid="update-current">Сейчас работает Kot {version}.</Text>
      <div className={s.status} data-testid="update-status">
        {info.state === 'none' && (
          <>
            <Text tone="muted" size="s">
              Новее версии нет. Kot проверяет сам, при запуске и раз в 10–12 минут.
              {checked !== null && ' Проверено в ' + time(checked) + '.'}
            </Text>
            <Row className={s.actions}>
              <Button size="s" variant="soft" data-testid="update-check" disabled={busy} onClick={check}>
                Проверить сейчас
              </Button>
            </Row>
          </>
        )}
        {info.state === 'loading' && (
          <Text size="s">
            Скачивается версия {info.version}. Когда она будет готова, Kot предложит перезапуститься.
          </Text>
        )}
        {info.state === 'ready' && (
          <>
            <Text size="s">
              <b>Готова версия {info.version}.</b> {info.notes} Она встанет при следующем запуске Kot или сейчас, по «Перезапустить».
            </Text>
            <Row className={s.actions}>
              <Button size="s" data-testid="update-restart" disabled={busy} onClick={restart}>
                Перезапустить
              </Button>
              <Button size="s" variant="soft" data-testid="update-skip" disabled={busy} onClick={skip}>
                Пропустить эту версию
              </Button>
            </Row>
          </>
        )}
        {(info.state === 'manual' || info.state === 'blocked') && (
          <>
            <Text size="s">
              <b>Вышла версия {info.version}.</b> {manualText(info.state)}
            </Text>
            <Row className={s.actions}>
              <Button size="s" variant="soft" data-testid="update-skip" disabled={busy} onClick={skip}>
                Не напоминать о ней
              </Button>
            </Row>
          </>
        )}
        {info.state === 'skipped' && (
          <>
            <Text size="s">
              <b>Версия {info.version} пропущена.</b> Она не встанет, и Kot о ней не напоминает. Следующая версия придёт как обычно.
            </Text>
            <Row className={s.actions}>
              <Button size="s" variant="soft" data-testid="update-unskip" disabled={busy} onClick={unskip}>
                Всё-таки поставить
              </Button>
            </Row>
          </>
        )}
        {error !== null && <ErrorText data-testid="update-error">{error}</ErrorText>}
      </div>

      {latest !== undefined && (
        <>
          <SectionHeading>Что нового в {latest.version}</SectionHeading>
          <NoteLines note={latest} testid="update-notes" />
        </>
      )}
      {older.length > 0 && (
        <Disclosure title={'Прежние версии: ' + older.length} data-testid="update-older">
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
