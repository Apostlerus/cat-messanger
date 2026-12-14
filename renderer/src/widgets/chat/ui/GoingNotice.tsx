import { Button, Notice, Row } from '@/shared/ui'
import s from './GoingNotice.module.css'

// Собеседник собрал групповой звонок, и он идёт без нас. Полоса стоит, пока звонок идёт: войти можно в любую минуту
export function GoingNotice({ onJoin }: { onJoin: () => void }) {
  return (
    <Notice tone="accent" className={s.root} data-testid="going-notice">
      <Row>
        <span className={s.text}>Идёт групповой звонок</span>
        <Button data-testid="going-join" onClick={onJoin}>
          Войти
        </Button>
      </Row>
    </Notice>
  )
}
