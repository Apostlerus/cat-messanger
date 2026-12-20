import { useState } from 'react'
import { pickAttachment, type Picked, type PickKind } from '~/shared/native'

export type AttachDraft = Picked

// Картинка или файл, выбранные к отправке. Уходят вместе с сообщением, текст поля — подписью.
// onError — отказ текстом для человека; null снимает прежний
export function useAttachDraft(onError: (message: string | null) => void) {
  const [draft, setDraft] = useState<AttachDraft | null>(null)
  const [preparing, setPreparing] = useState(false)

  const pick = async (kind: PickKind) => {
    onError(null)
    setPreparing(true)
    try {
      const picked = await pickAttachment(kind)
      if (picked !== null) setDraft(picked)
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
    pick
  }
}
