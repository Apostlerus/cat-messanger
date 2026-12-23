import { t } from '@/shared/lang'
import { Bar, Button, Text } from '@/shared/ui'
import s from './LeftNotice.module.css'

// Нас в группе больше нет: строка над полем ввода. Почему писать нельзя, сказано в самом поле
export function LeftNotice({ onErase }: { onErase: () => void }) {
  return (
    <Bar edge="top" className={s.root} data-testid="left-notice">
      <Text as="span" tone="muted" className={s.text}>
        {t('Новых сообщений не будет')}
      </Text>
      <Button variant="soft" size="s" data-testid="left-erase" onClick={onErase}>
        {t('Удалить группу…')}
      </Button>
    </Bar>
  )
}
