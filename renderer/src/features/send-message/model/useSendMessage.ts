import { useState, type Dispatch, type SetStateAction } from 'react'
import { sendPicture, sendText, stickerText, type PictureDraft, type Sticker } from '@/entities/message'

interface Options<P extends PictureDraft> {
  chatId: string
  // Картинка, выбранная к отправке, и как её убрать или вернуть. Текст поля тогда уходит подписью к ней
  picture: P | null
  setPicture: Dispatch<SetStateAction<P | null>>
  // Отправка началась
  onStart: () => void
  // Ядро приняло сообщение
  onSent: () => Promise<void>
  // Отказ текстом для человека; null снимает прежний
  onError: (message: string | null) => void
}

// Набранный текст и его отправка, отправка стикера. Картинку к сообщению выбирают в другом месте, сюда она приходит готовой
export function useSendMessage<P extends PictureDraft>({ chatId, picture, setPicture, onStart, onSent, onError }: Options<P>) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const send = async () => {
    const typed = text
    const value = typed.trim()
    const attached = picture
    if ((value.length === 0 && attached === null) || busy) return
    setBusy(true)
    onError(null)
    // Поле очищается сразу, а не после ответа ядра: иначе вместе с отправленным стёрлось бы и то,
    // что человек успел набрать, пока сообщение уходит
    setText('')
    setPicture(null)
    onStart()
    try {
      if (attached !== null) await sendPicture(chatId, attached, value)
      else await sendText(chatId, value)
      await onSent()
    } catch (err) {
      onError((err as Error).message)
      // Не ушло: набранное возвращается в поле, если человек не начал писать другое
      setText((now) => (now === '' ? typed : now))
      setPicture((now) => (now === null ? attached : now))
    } finally {
      setBusy(false)
    }
  }

  // Стикер уходит сразу и мимо поля: набранный текст и выбранная картинка остаются ждать своей отправки
  const sendSticker = async (sticker: Sticker) => {
    if (busy) return
    setBusy(true)
    onError(null)
    onStart()
    try {
      await sendText(chatId, stickerText(sticker))
      await onSent()
    } catch (err) {
      onError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return {
    text,
    setText,
    // Сообщение сейчас уходит
    busy,
    // Отправлять нечего: ни текста, ни картинки
    empty: text.trim().length === 0 && picture === null,
    send,
    sendSticker
  }
}
