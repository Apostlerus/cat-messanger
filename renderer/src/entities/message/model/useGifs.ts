import { useCallback, useEffect, useRef, useState } from 'react'
import { onCoreEvent } from '@/shared/api'
import { fetchGifs } from '../api/gifsApi'
import { type GifInfo } from './types'

// Свои гифки (core/gifs.js); null — ещё не прочитаны. Список перечитывается сам, когда меняется лента «Сохранённых»:
// гифку добавили или убрали на другом своём устройстве. После своего изменения — reload
export function useGifs() {
  const [gifs, setGifs] = useState<GifInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  // Читаем по одному разу: пока список читается, новые просьбы сводятся в одно перечитывание после него
  const reading = useRef<'idle' | 'busy' | 'again'>('idle')
  const chats = useRef(new Set<string>())

  const reload = useCallback(() => {
    if (reading.current !== 'idle') {
      reading.current = 'again'
      return
    }
    reading.current = 'busy'
    fetchGifs().then(
      (list) => {
        if (!alive.current) return
        chats.current = new Set(list.map((gif) => gif.chat))
        setGifs(list)
        setError(null)
      },
      (err: Error) => alive.current && setError(err.message)
    ).finally(() => {
      const again = reading.current === 'again'
      reading.current = 'idle'
      if (again && alive.current) reload()
    })
  }, [])

  useEffect(() => {
    alive.current = true
    reload()
    const off = onCoreEvent((message) => {
      const id: unknown = message.event === 'feed' ? message.data?.id : undefined
      // Пока гифок нет, неизвестно и где они появятся: первая может прийти вместе с самими «Сохранёнными»
      if ((typeof id === 'string' && chats.current.has(id)) || (message.event === 'chats' && chats.current.size === 0)) reload()
    })
    return () => {
      alive.current = false
      off()
    }
  }, [reload])

  return { gifs, error, reload }
}
