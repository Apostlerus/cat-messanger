import { useState } from 'react'
import { takeOverGroup } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Text } from '@/shared/ui'
import s from './TakeOver.module.css'

// Того, кто ведёт группу, давно не видно: помощнику предлагают вести её самому
export function TakeOver({ id }: { id: string }) {
  const [ask, setAsk] = useState(false)
  const { busy, error, run } = useAction()
  return (
    <section className={s.root} data-testid="group-vacant">
      <Text tone="warning">Того, кто ведёт группу, Kot не видел в сети больше 30 дней. Вы помощник и можете вести группу сами.</Text>
      {ask && <p>Вести группу? Прежний ведущий станет вашим помощником. Вернуть ему группу сможете только вы.</p>}
      <Row>
        {ask ? (
          <>
            <Button size="s" data-testid="group-takeover-confirm" disabled={busy} onClick={() => run(() => takeOverGroup(id))}>
              Вести группу
            </Button>
            <Button variant="soft" size="s" disabled={busy} onClick={() => setAsk(false)}>
              Отмена
            </Button>
          </>
        ) : (
          <Button variant="soft" size="s" data-testid="group-takeover" onClick={() => setAsk(true)}>
            Вести группу
          </Button>
        )}
      </Row>
      {error !== null && <ErrorText data-testid="group-takeover-error">{error}</ErrorText>}
    </section>
  )
}
