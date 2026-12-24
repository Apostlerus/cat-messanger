import { useEffect, useState } from 'react'
import { type FeedEntry } from '../model/types'
import { loadPicture } from './pictureCache'

// Картинка сообщения для показа: ready — её адрес data: уже здесь, wanted — ещё не пришла, bad — не читается.
// spoil — окно не смогло её нарисовать
export function usePicture(chatId: string, entry: FeedEntry) {
  const [url, setUrl] = useState<string | null>(null)
  const [broken, setBroken] = useState(false)
  const stored = entry.image === null ? null : entry.image.state

  useEffect(() => {
    // Картинка лежит на устройстве: берём её у ядра. Пока её нет, ждём: когда она скачается,
    // ядро сообщит об изменении ленты, и состояние станет ready
    if (stored !== 'ready') return
    let alive = true
    loadPicture(chatId, entry).then(
      (value) => {
        if (alive) setUrl(value)
      },
      () => {
        if (alive) setBroken(true)
      }
    )
    return () => {
      alive = false
    }
  }, [chatId, entry.id, entry.pos, stored])

  const state: 'ready' | 'wanted' | 'bad' = stored === 'bad' || broken ? 'bad' : url === null ? 'wanted' : 'ready'
  return { state, url: state === 'ready' ? url : null, spoil: () => setBroken(true) }
}
