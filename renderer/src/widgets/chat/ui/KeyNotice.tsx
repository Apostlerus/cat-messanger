import { useEffect, useState } from 'react'
import { t } from '@/shared/lang'
import { Notice } from '@/shared/ui'
import s from './KeyNotice.module.css'

// Обычно новый ключ доходит за секунду-другую: столько о нём не говорим, чтобы полоса не мелькала
const QUIET = 3000

// Ключ чата сменился, а у кого-то из двоих нового ещё нет: у этого устройства (moving) или у собеседника.
// В группе (group) говорим только о себе: остальные передадут ключ друг другу сами
export function KeyNotice({ moving, group }: { moving: boolean; group: boolean }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), QUIET)
    return () => clearTimeout(timer)
  }, [])
  if (!shown) return null
  return (
    <Notice className={s.root} data-testid="key-notice" data-moving={moving}>
      {group
        ? t('Ключ группы сменился, а новая переписка сюда ещё не пришла. Писать можно будет, когда в сети окажется кто-нибудь из группы.')
        : moving
        ? t('Ключ чата сменился, а новая переписка сюда ещё не пришла. Писать можно будет, когда в сети окажется собеседник или другое ваше устройство.')
        : t('Ключ чата сменился, а собеседник нового ещё не получил. Ваши сообщения он увидит, когда вы оба окажетесь в сети. Если он в сети, а ключ не доходит, ему нужно обновить Kot до 0.5.0 или новее.')}
    </Notice>
  )
}
