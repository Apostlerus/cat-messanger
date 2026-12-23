import { type PreviewDraft } from '@/entities/message'
import { t } from '@/shared/lang'

// Картинка со страницы для превью ссылки: JPEG, который целиком помещается в запись о сообщении. Ядро больше не примет
// (core/preview.js, MAX_IMAGE_BYTES)
const MAX_BYTES = 47 * 1024
const MAX_SIDE = 560
// Мельче этого на страницах бывают только счётчики и значки
const MIN_SIDE = 32

const TRIES = [
  { scale: 1, quality: 0.8 },
  { scale: 1, quality: 0.6 },
  { scale: 0.75, quality: 0.6 },
  { scale: 0.5, quality: 0.5 }
]

// Байты строкой base64
const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^[^,]*,/, ''))
    reader.onerror = () => reject(new Error(t('Картинку не удалось прочитать')))
    reader.readAsDataURL(blob)
  })

// null — картинка не годится
export async function previewImage(source: { mime: string; data: string }): Promise<PreviewDraft['image']> {
  const bytes = Uint8Array.from(atob(source.data), (c) => c.charCodeAt(0))
  const bitmap = await createImageBitmap(new Blob([bytes], { type: source.mime }))
  try {
    if (Math.min(bitmap.width, bitmap.height) < MIN_SIDE) return null
    const fit = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    for (const { scale, quality } of TRIES) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * fit * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * fit * scale))
      const context = canvas.getContext('2d')
      if (context === null) return null
      // У JPEG прозрачности нет: под прозрачные места кладётся белый лист
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (blob !== null && blob.size <= MAX_BYTES) return { data: await toBase64(blob), width: canvas.width, height: canvas.height }
    }
    return null
  } finally {
    bitmap.close()
  }
}
