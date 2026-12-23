import { t } from '@/shared/lang'
import { Button, CloseIcon, IconButton, Notice, Row } from '@/shared/ui'
import { missedText } from '../lib/missed'
import s from './MissedCalls.module.css'

interface Props {
  // Сколько сообщений звали человека, пока чат был закрыт
  count: number
  // Показать самое раннее из них
  onShow: () => void
  onClose: () => void
}

// Чат открывается внизу, а человека звали выше: полоса ведёт к этим сообщениям по одному
export function MissedCalls({ count, onShow, onClose }: Props) {
  if (count === 0) return null
  return (
    <Notice tone="accent" className={s.root} data-testid="missed-calls" data-count={count}>
      <Row>
        <span className={s.text}>{missedText(count)}</span>
        <Button data-testid="missed-calls-show" onClick={onShow}>
          {t('Показать')}
        </Button>
        <IconButton label={t('Убрать')} data-testid="missed-calls-close" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </Row>
    </Notice>
  )
}
