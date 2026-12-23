import { t } from '@/shared/lang'
import { Button, Notice, Row } from '@/shared/ui'
import s from './GoingNotice.module.css'

// Групповой звонок идёт без нас: его собрал собеседник или в группе кто-то позвонил. Полоса стоит, пока звонок идёт:
// войти можно в любую минуту
export function GoingNotice({ group, onJoin }: { group: boolean; onJoin: () => void }) {
  return (
    <Notice tone="accent" className={s.root} data-testid="going-notice">
      <Row>
        <span className={s.text}>{group ? t('Идёт звонок') : t('Идёт групповой звонок')}</span>
        <Button data-testid="going-join" onClick={onJoin}>
          {t('Войти')}
        </Button>
      </Row>
    </Notice>
  )
}
