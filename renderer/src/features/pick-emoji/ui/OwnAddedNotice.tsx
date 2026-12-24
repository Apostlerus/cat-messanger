import { useEffect } from 'react'
import { type CollectionKind } from '@/entities/message'
import { Bar, Button, Text } from '@/shared/ui'
import { LOOKS } from '../config/collections'
import s from './OwnAddedNotice.module.css'

// Гифку или стикер из переписки взяли в свои: строка над полем ввода на несколько секунд
const TIME = 6000

interface Props {
  kind: CollectionKind
  onOpen: () => void
  onClose: () => void
}

export function OwnAddedNotice({ kind, onOpen, onClose }: Props) {
  const look = LOOKS[kind]
  useEffect(() => {
    const timer = window.setTimeout(onClose, TIME)
    return () => window.clearTimeout(timer)
  }, [onClose])
  return (
    <Bar edge="top" className={s.root} data-testid={look.mark('added')}>
      <Text as="span">{look.added}</Text>
      <Button variant="soft" size="s" data-testid={look.mark('added-open')} onClick={onOpen}>
        {look.open}
      </Button>
    </Bar>
  )
}
