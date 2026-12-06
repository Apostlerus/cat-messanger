import { useState } from 'react'
import { preparePicture, type PreparedPicture } from '../lib/prepare'

interface Options {
  // Отказ текстом для человека; null снимает прежний
  onError: (message: string | null) => void
  // Картинка готова и встала над полем ввода
  onReady: () => void
}

// Картинка, выбранная к отправке. Выбранный файл сначала готовится (окно узнаёт его размеры и при нужде уменьшает)
// и только потом становится картинкой к отправке. Уходит она вместе с сообщением
export function usePictureDraft({ onError, onReady }: Options) {
  const [draft, setDraft] = useState<PreparedPicture | null>(null)
  const [preparing, setPreparing] = useState(false)

  const attach = async (file: File) => {
    onError(null)
    setPreparing(true)
    try {
      setDraft(await preparePicture(file))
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
    // Файл сейчас готовится: пока отправлять нечего
    preparing,
    attach
  }
}
