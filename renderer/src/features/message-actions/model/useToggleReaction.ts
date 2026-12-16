import { useCallback } from 'react'
import { reactTo } from '@/entities/message'

// Реакция по нажатию: своя такая же — снять, иначе поставить эту (прежняя своя сменится ею).
// onError получает отказ ядра текстом для человека
export function useToggleReaction(chatId: string, onError: (message: string) => void) {
  return useCallback(
    async (pos: number, cat: string, mine: boolean) => {
      try {
        await reactTo(chatId, pos, mine ? null : cat)
      } catch (err) {
        onError((err as Error).message)
      }
    },
    [chatId, onError]
  )
}
