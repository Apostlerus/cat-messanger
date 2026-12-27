import { useEffect, useState } from 'react'
import { t } from '@/shared/lang'
import { type ChatInfo } from '../model/types'
import { isSaved } from './saved'

// Обычно новый ключ доходит за секунду-другую: столько о нём не говорим, чтобы полоса не мелькала
const QUIET = 3000

// Ключ чата сменился, а у кого-то из двоих нового ещё нет: у этого устройства (moving) или у собеседника (peerBehind).
// Что об этом сказать над полем ввода; null — нечего. В группе говорим только о себе: остальные передадут ключ друг
// другу сами
export function useKeyNotice(chat: ChatInfo): string | null {
  const late = isSaved(chat) ? null : chat.moving ? 'here' : chat.peerBehind ? 'there' : null
  const [shown, setShown] = useState<typeof late>(null)
  useEffect(() => {
    if (late === null) return setShown(null)
    const timer = setTimeout(() => setShown(late), QUIET)
    return () => clearTimeout(timer)
  }, [late])
  if (late === null || shown !== late) return null
  if (chat.group !== null) return t('Ключ группы сменился, а новая переписка сюда ещё не пришла. Писать можно будет, когда в сети окажется кто-нибудь из группы.')
  return late === 'here'
    ? t('Ключ чата сменился, а новая переписка сюда ещё не пришла. Писать можно будет, когда в сети окажется собеседник или другое ваше устройство.')
    : t('Ключ чата сменился, а собеседник нового ещё не получил. Ваши сообщения он увидит, когда вы оба окажетесь в сети. Если он в сети, а ключ не доходит, ему нужно обновить Kot до 0.5.0 или новее.')
}
