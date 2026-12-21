import { linkSpans } from '@/shared/lib'
import { type FeedEntry } from '../model/types'

// Какой адрес открывает превью сообщения; null — превью нет.
// Превью составила программа отправителя, поэтому показывается оно, только если стоит под той же ссылкой, которую
// видно в тексте: превью одного сайта под ссылкой на другой не показать
export function previewUrl({ preview, text }: Pick<FeedEntry, 'preview' | 'text'>): string | null {
  if (preview === null) return null
  return linkSpans(text).find((link) => link.text === preview.url)?.url ?? null
}
