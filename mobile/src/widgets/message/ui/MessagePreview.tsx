import { useEffect, useState } from 'react'
import { loadPreviewImage, previewUrl, type FeedEntry } from '@/entities/message'
import { openLink } from '@/shared/api'
import { hostOf } from '@/shared/lib'
import { LinkCard } from '~/shared/ui'

// Превью ссылки под текстом сообщения. Всё в нём пришло вместе с сообщением: на сайт Kot за ним не ходит
export function MessagePreview({ chatId, entry, onLongPress }: { chatId: string; entry: FeedEntry; onLongPress: () => void }) {
  const url = previewUrl(entry)
  const image = entry.preview === null ? null : entry.preview.image
  const [picture, setPicture] = useState<string | null>(null)
  useEffect(() => {
    if (image === null || url === null) return
    let alive = true
    loadPreviewImage(chatId, entry).then(
      (value) => alive && setPicture(value),
      () => {}
    )
    return () => {
      alive = false
    }
  }, [chatId, entry.id, entry.pos, image === null, url])
  if (entry.preview === null || url === null) return null
  return (
    <LinkCard testID="message-preview" site={hostOf(url)} title={entry.preview.title} text={entry.preview.text} image={image === null ? null : { ...image, url: picture }} onOpen={() => openLink(url)} onLongPress={onLongPress} />
  )
}
