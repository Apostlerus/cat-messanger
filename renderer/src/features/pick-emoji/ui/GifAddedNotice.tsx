import { useEffect } from 'react'
import { t } from '@/shared/lang'
import { Bar, Button, Text } from '@/shared/ui'
import s from './GifAddedNotice.module.css'

// Гифку из переписки положили в свои: строка над полем ввода на несколько секунд
const TIME = 6000

export function GifAddedNotice({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, TIME)
    return () => window.clearTimeout(timer)
  }, [onClose])
  return (
    <Bar edge="top" className={s.root} data-testid="gif-added">
      <Text as="span">{t('Гифка добавлена в ваши')}</Text>
      <Button variant="soft" size="s" data-testid="gif-added-open" onClick={onOpen}>
        {t('Открыть гифки')}
      </Button>
    </Bar>
  )
}
