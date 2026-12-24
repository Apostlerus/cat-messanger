import { useState } from 'react'
import { takeOverGroup } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Text } from '@/shared/ui'
import { TAKEOVER_QUESTION, VACANT_TEXT } from '../config/texts'
import s from './TakeOver.module.css'

// Того, кто ведёт группу, давно не видно: помощнику предлагают вести её самому
export function TakeOver({ id }: { id: string }) {
  const [ask, setAsk] = useState(false)
  const { busy, error, run } = useAction()
  return (
    <section className={s.root} data-testid="group-vacant">
      <Text tone="warning">{VACANT_TEXT}</Text>
      {ask && <p>{TAKEOVER_QUESTION}</p>}
      <Row>
        {ask ? (
          <>
            <Button size="s" data-testid="group-takeover-confirm" disabled={busy} onClick={() => run(() => takeOverGroup(id))}>
              {t('Вести группу')}
            </Button>
            <Button variant="soft" autoFocus size="s" disabled={busy} onClick={() => setAsk(false)}>
              {t('Отмена')}
            </Button>
          </>
        ) : (
          <Button variant="soft" size="s" data-testid="group-takeover" onClick={() => setAsk(true)}>
            {t('Вести группу')}
          </Button>
        )}
      </Row>
      {error !== null && <ErrorText data-testid="group-takeover-error">{error}</ErrorText>}
    </section>
  )
}
