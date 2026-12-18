import { Button, ErrorText, Notice, Row, Text } from '@/shared/ui'
import { type Update } from '../model/useUpdate'
import s from './UpdateNotice.module.css'

// Плашка о новой версии. Пока версия скачивается, её нет: от человека ещё ничего не нужно.
// «Позже» прячет плашку на день, «Пропустить» — насовсем, до следующей версии
export function UpdateNotice({ update }: { update: Update }) {
  const { info, hidden, error, busy, restart, postpone, skip } = update
  if (hidden || info.state === 'none' || info.state === 'loading' || info.state === 'skipped') return null

  if (info.state === 'ready') {
    return (
      <Notice as="section" tone="accent" className={s.root} data-testid="update-notice" data-state={info.state}>
        <Text size="s">
          {info.shell ? (
            <>
              <b>Обновление почти готово.</b> Осталось перезапустить Kot: встанет новый Electron — программа, в которой он работает.
            </>
          ) : (
            <>
              <b>Готова новая версия {info.version}.</b> {info.notes}
            </>
          )}
        </Text>
        <Row className={s.actions}>
          <Button size="s" data-testid="update-restart" title="Kot закроется и через пару секунд откроется обновлённым" disabled={busy} onClick={restart}>
            Перезапустить
          </Button>
          <Button
            size="s"
            variant="soft"
            data-testid="update-later"
            title="Напомню завтра. Обновление встанет само при следующем запуске Kot"
            onClick={postpone}
          >
            Позже
          </Button>
          <Button
            size="s"
            variant="soft"
            data-testid="update-skip"
            title="Это обновление не встанет, и о нём больше не напомню. Следующее придёт как обычно; передумать можно в настройках"
            disabled={busy}
            onClick={skip}
          >
            Пропустить
          </Button>
        </Row>
        {error !== null && <ErrorText data-testid="update-error">{error}</ErrorText>}
      </Notice>
    )
  }

  return (
    <Notice as="section" tone="warning" className={s.root} data-testid="update-notice" data-state={info.state}>
      <Text size="s">
        <b>Вышла версия {info.version}.</b> {manualText(info.state)}
      </Text>
      <Row className={s.actions}>
        <Button size="s" variant="soft" data-testid="update-later" title="Напомню завтра" onClick={postpone}>
          Понятно
        </Button>
        <Button size="s" variant="soft" data-testid="update-skip" title="О ней больше не напомню" disabled={busy} onClick={skip}>
          Пропустить
        </Button>
      </Row>
      {error !== null && <ErrorText data-testid="update-error">{error}</ErrorText>}
    </Notice>
  )
}

// Почему версия не встанет сама. В Linux Kot работает из домашней папки, куда сам себя и перенёс: нельзя писать,
// только если переноса не вышло, чаще всего из-за места
export function manualText(state: string) {
  if (state === 'manual') return 'Сама она не установится: возьмите новую сборку там же, где брали эту. Переписка останется.'
  return navigator.userAgent.includes('Linux')
    ? 'Установить её не получается: Kot не смог перенести себя в домашнюю папку. Освободите место на диске и откройте Kot снова.'
    : 'Установить её не получается: в папку программы нельзя писать. Закройте Kot и перенесите его папку, например, в «Документы».'
}
