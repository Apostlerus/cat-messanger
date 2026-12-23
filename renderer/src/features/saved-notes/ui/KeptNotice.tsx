import { useEffect } from 'react'
import { t } from '@/shared/lang'
import { Bar, Button, Text } from '@/shared/ui'
import s from './KeptNotice.module.css'

// Сообщение положено в «Сохранённые»: строка над полем ввода на несколько секунд
const TIME = 6000

export function KeptNotice({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, TIME)
    return () => window.clearTimeout(timer)
  }, [onClose])
  return (
    <Bar edge="top" className={s.root} data-testid="kept-notice">
      <Text as="span">{t('Сохранено')}</Text>
      <Button variant="soft" size="s" data-testid="kept-open" onClick={onOpen}>
        {t('Открыть «Сохранённые»')}
      </Button>
    </Bar>
  )
}
