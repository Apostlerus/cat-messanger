import { type HTMLAttributes } from 'react'
import { t } from '@/shared/lang'
import { useNewYear } from '@/shared/newyear'
import { Card } from '@/shared/ui'
import { Peek } from './Peek'
import s from './Greeting.module.css'

// Поздравление на обоях: карточка, из-за которой выглядывает манул. Внутри — то, что стояло бы здесь в обычный день
export function Greeting({ children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const { come } = useNewYear()
  return (
    <div className={s.root} {...rest}>
      <Peek />
      <Card variant="elevated" className={s.card}>
        <h2>{come ? t('С Новым годом!') : t('С наступающим!')}</h2>
        {children}
      </Card>
    </div>
  )
}
