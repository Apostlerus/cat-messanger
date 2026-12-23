import { useState } from 'react'
import { offerFile } from '@/shared/api'
import { type FileDraft } from '@/entities/message'
import { t } from '@/shared/lang'
import { fileToBase64, isPicture, preparePicture, type PreparedPicture } from '../lib/prepare'

// Что выбрано к отправке: подготовленная картинка или файл
export type AttachDraft = { kind: 'picture'; picture: PreparedPicture } | { kind: 'file'; file: FileDraft }

// Файл без места на диске (вставлен из буфера) окно читает само: такой берём не больше этого
const MAX_PASTED = 20 * 1024 * 1024

interface Options {
  // Отказ текстом для человека; null снимает прежний
  onError: (message: string | null) => void
  // Выбранное готово и встало над полем ввода
  onReady: () => void
}

// Картинка или файл, выбранные к отправке. Уходят вместе с сообщением, текст поля — подписью.
// Картинка сначала готовится (окно узнаёт её размеры и при нужде уменьшает). Картинка, которая не готовится
// (GIF больше 8 МБ, слишком большой снимок, испорченный файл), и любой другой файл уходят файлом
export function useAttachDraft({ onError, onReady }: Options) {
  const [draft, setDraft] = useState<AttachDraft | null>(null)
  const [preparing, setPreparing] = useState(false)

  const asFile = async (file: File): Promise<AttachDraft> => {
    const offered = await offerFile(file)
    const mime = file.type
    if (offered !== null) return { kind: 'file', file: { name: offered.name, size: offered.size, mime, ticket: offered.ticket, data: null } }
    if (file.size === 0) throw new Error(t('Файл пустой'))
    if (file.size > MAX_PASTED) throw new Error(t('Такой большой файл вставить из буфера нельзя: перетащите его из папки или выберите скрепкой'))
    return { kind: 'file', file: { name: file.name || t('файл'), size: file.size, mime, ticket: null, data: await fileToBase64(file) } }
  }

  // rest — сколько ещё файлов бросили вместе с этим: их Kot не прикладывает, а говорит об этом
  const attach = async (file: File, rest = 0) => {
    onError(null)
    setPreparing(true)
    try {
      let ready: AttachDraft | null = null
      if (isPicture(file)) {
        try {
          ready = { kind: 'picture', picture: await preparePicture(file) }
        } catch {
          ready = null
        }
      }
      setDraft(ready ?? (await asFile(file)))
      if (rest > 0) onError(t('Kot отправляет файлы по одному: приложен один из брошенных'))
      onReady()
    } catch (err) {
      onError((err as Error).message)
    } finally {
      setPreparing(false)
    }
  }

  return {
    draft,
    setDraft,
    // Выбранное сейчас готовится: пока отправлять нечего
    preparing,
    attach
  }
}
