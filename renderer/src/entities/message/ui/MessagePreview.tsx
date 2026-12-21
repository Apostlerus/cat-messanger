import { useEffect, useState } from 'react'
import { openLink } from '@/shared/api'
import { hostOf } from '@/shared/lib'
import { LinkCard } from '@/shared/ui'
import { loadPreviewImage } from '../lib/pictureCache'
import { previewUrl } from '../lib/preview'
import { type FeedEntry } from '../model/types'

// Превью ссылки под текстом сообщения. Всё в нём пришло вместе с сообщением: на сайт Kot за ним не ходит
export function MessagePreview({ chatId, entry }: { chatId: string; entry: FeedEntry }) {
  const { preview } = entry
  const url = previewUrl(entry)
  const image = preview === null ? null : preview.image
  const [picture, setPicture] = useState<string | null>(null)
  useEffect(() => {
    if (image === null || url === null) return
    let alive = true
    loadPreviewImage(chatId, entry).then(
      (value) => {
        if (alive) setPicture(value)
      },
      () => {}
    )
    return () => {
      alive = false
    }
  }, [chatId, entry.id, entry.pos, image === null, url])
  if (preview === null || url === null) return null
  return (
    <LinkCard
      href={url}
      site={hostOf(url)}
      title={preview.title}
      text={preview.text}
      image={image === null ? null : { ...image, url: picture }}
      data-testid="message-preview"
      data-picture={image === null ? 'none' : picture === null ? 'wanted' : 'ready'}
      onOpen={() => openLink(url)}
    />
  )
}
