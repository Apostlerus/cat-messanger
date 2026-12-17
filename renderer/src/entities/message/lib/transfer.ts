import { useEffect, useState } from 'react'
import { onCoreEvent } from '@/shared/api'

// Сколько байт файла сообщения уже здесь, пока он скачивается. Ядро сообщает это событием transfer не чаще
// четырёх раз в секунду; лента о каждом шаге не перечитывается. initial — что было известно при чтении ленты
export function useTransfer(chatId: string, pos: number, initial: number | null): number | null {
  const [done, setDone] = useState<number | null>(initial)
  useEffect(() => setDone(initial), [initial])
  useEffect(
    () =>
      onCoreEvent((message) => {
        if (message.event === 'transfer' && message.data.id === chatId && message.data.pos === pos) setDone(message.data.done)
      }),
    [chatId, pos]
  )
  return done
}
