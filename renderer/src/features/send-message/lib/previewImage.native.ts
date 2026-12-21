import { type PreviewDraft } from '@/entities/message'

// То же на телефоне (mobile): картинку уже уменьшила система (Web.kt), размеры пришли вместе с ней
export async function previewImage(source: { mime: string; data: string; width?: number; height?: number }): Promise<PreviewDraft['image']> {
  const { mime, data, width = 0, height = 0 } = source
  return mime === 'image/jpeg' && width > 0 && height > 0 ? { data, width, height } : null
}
