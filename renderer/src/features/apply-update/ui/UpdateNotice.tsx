import { Button, ErrorText, Notice, Row, Text } from '@/shared/ui'
import { type Update } from '../model/useUpdate'
import s from './UpdateNotice.module.css'

// Плашка о новой версии. Пока версия скачивается, её нет: от человека ещё ничего не нужно
export function UpdateNotice({ update }: { update: Update }) {
  const { info, hidden, error, restart, postpone } = update
  if (hidden || info.state === 'none' || info.state === 'loading') return null

  if (info.state === 'ready') {
    return (
      <Notice as="section" tone="accent" className={s.root} data-testid="update-notice" data-state={info.state}>
        <Text size="s">
          <b>Готова новая версия {info.version}.</b> {info.notes}
        </Text>
        <Row className={s.actions}>
          <Button size="s" data-testid="update-restart" title="Kot закроется и сразу откроется новой версией" onClick={restart}>
            Перезапустить
          </Button>
          <Button size="s" variant="soft" data-testid="update-later" title="Новая версия включится при следующем запуске" onClick={postpone}>
            Позже
          </Button>
        </Row>
        {error !== null && <ErrorText data-testid="update-error">{error}</ErrorText>}
      </Notice>
    )
  }

  return (
    <Notice as="section" tone="warning" className={s.root} data-testid="update-notice" data-state={info.state}>
      <Text size="s">
        <b>Вышла версия {info.version}.</b>{' '}
        {info.state === 'manual'
          ? 'Сама она не установится: возьмите новую сборку там же, где брали эту. Переписка останется.'
          : 'Установить её не получается: в папку программы нельзя писать. Закройте Kot и перенесите его папку, например, в «Документы».'}
      </Text>
      <Button size="s" variant="soft" data-testid="update-later" onClick={postpone}>
        Понятно
      </Button>
    </Notice>
  )
}
