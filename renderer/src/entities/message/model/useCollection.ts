import { useCallback, useEffect, useRef, useState } from 'react'
import { onCoreEvent } from '@/shared/api'
import { collections, type CollectionKind } from '../api/collectionsApi'
import { type OwnPicture } from './types'

// Своя коллекция: гифки или стикеры; null — ещё не прочитана. Список перечитывается сам, когда меняется лента
// «Сохранённых»: картинку добавили или убрали на другом своём устройстве. После своего изменения — reload
export function useCollection(kind: CollectionKind) {
  const [items, setItems] = useState<OwnPicture[] | null>(null)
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
    collections[kind]
      .list()
      .then(
        (list) => {
          if (!alive.current) return
          chats.current = new Set(list.map((one) => one.chat))
          setItems(list)
          setError(null)
        },
        (err: Error) => alive.current && setError(err.message)
      )
      .finally(() => {
        const again = reading.current === 'again'
        reading.current = 'idle'
        if (again && alive.current) reload()
      })
  }, [kind])

  useEffect(() => {
    alive.current = true
    reload()
    const off = onCoreEvent((message) => {
      const id: unknown = message.event === 'feed' ? message.data?.id : undefined
      // Пока картинок нет, неизвестно и где они появятся: первая может прийти вместе с самими «Сохранёнными»
      if ((typeof id === 'string' && chats.current.has(id)) || (message.event === 'chats' && chats.current.size === 0)) reload()
    })
    return () => {
      alive.current = false
      off()
    }
  }, [reload])

  return { items, error, reload }
}
