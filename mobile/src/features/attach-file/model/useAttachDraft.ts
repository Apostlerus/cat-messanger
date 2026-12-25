import { useEffect, useRef, useState } from 'react'
import { t } from '@/shared/lang'
import { chooseAttachments, forgetAttachment, MOST_PICKED, prepareAttachment, type Picked, type PickKind } from '~/shared/native'

export type AttachDraft = Picked

export const ticketOf = (draft: AttachDraft) => (draft.kind === 'picture' ? draft.picture.ticket : draft.file.ticket)

// Картинки и файлы, выбранные к отправке. Уходят вместе с сообщением, текст поля — подписью к первому из них.
// onError — отказ текстом для человека; null снимает прежний
export function useAttachDraft(onError: (message: string | null) => void) {
  const [drafts, setDrafts] = useState<AttachDraft[]>([])
  // Сколько из выбранного ещё готовится
  const [waiting, setWaiting] = useState(0)
  const held = useRef(drafts)
  held.current = drafts
  // От выбранного отказались или ушли из чата: то, что ещё готовится, тоже больше не нужно
  const round = useRef(0)

  // Подготовить выбранное по его ярлыкам. Большое фото готовится полсекунды, поэтому каждое встаёт в полоску сразу, как
  // готово, а не когда готовы все. left — сколько лишнего уже осталось за дверью: за раз уходит не больше MOST_PICKED
  const take = async (tickets: string[], left = 0) => {
    const mine = round.current
    const fits = tickets.slice(0, Math.max(0, MOST_PICKED - held.current.length))
    tickets.slice(fits.length).forEach(forgetAttachment)
    setWaiting((now) => now + fits.length)
    const refusals = new Set<string>()
    for (const ticket of fits) {
      const draft = round.current !== mine ? null : await prepareAttachment(ticket).catch((err: Error) => void refusals.add(err.message))
      if (round.current !== mine) forgetAttachment(ticket)
      else {
        if (draft) setDrafts((now) => [...now, draft])
        setWaiting((now) => now - 1)
      }
    }
    if (round.current !== mine) return
    const words: string[] = []
    if (refusals.size > 0) words.push(tickets.length === 1 ? [...refusals][0] : t('Приложено не всё: {refusals}.', { refusals: [...refusals].join('; ') }))
    if (left > 0 || fits.length < tickets.length) words.push(t('За раз уходит не больше {most} вложений, лишние не приложены.', { most: MOST_PICKED }))
    if (words.length > 0) onError(words.join(' '))
  }

  const pick = async (kind: PickKind) => {
    const mine = round.current
    onError(null)
    try {
      const { tickets, left } = await chooseAttachments(kind)
      if (round.current === mine) await take(tickets, left)
      else tickets.forEach(forgetAttachment)
    } catch (err) {
      onError((err as Error).message)
    }
  }

  const drop = () => {
    round.current++
    for (const draft of held.current) forgetAttachment(ticketOf(draft))
  }
  // Ушли из чата, ничего не отправив. То, что уже отправляется, здесь больше не лежит
  const leave = useRef(drop)
  leave.current = drop
  useEffect(() => () => leave.current(), [])

  return {
    drafts,
    setDrafts,
    // Пока что-то готовится, отправлять рано
    waiting,
    pick,
    take,
    // Убрать одно из выбранного или всё
    remove: (draft: AttachDraft) => {
      forgetAttachment(ticketOf(draft))
      setDrafts((now) => now.filter((one) => one !== draft))
    },
    clear: () => {
      drop()
      setDrafts([])
      setWaiting(0)
    }
  }
}
