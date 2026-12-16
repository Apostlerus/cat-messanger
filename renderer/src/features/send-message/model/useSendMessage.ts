import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { editMessage, sendPicture, sendText, stickerText, type FeedEntry, type PictureDraft, type Sticker } from '@/entities/message'

// К какому сообщению относится набранное: ответ на него или его новый текст
export interface ComposeTarget {
  kind: 'reply' | 'edit'
  entry: FeedEntry
}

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

// Набранный текст и его отправка, отправка стикера, ответ на сообщение и правка своего.
// Картинку к сообщению выбирают в другом месте, сюда она приходит готовой
export function useSendMessage<P extends PictureDraft>({ chatId, picture, setPicture, onStart, onSent, onError }: Options<P>) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState<ComposeTarget | null>(null)
  // Что было набрано до начала правки: после неё оно вернётся в поле
  const draft = useRef<string | null>(null)

  // Правка кончилась (ушла или её отменили): в поле возвращается прежний набор
  const leave = () => {
    if (draft.current !== null) setText(draft.current)
    draft.current = null
    setTarget(null)
  }
  const replyTo = (entry: FeedEntry) => {
    if (target?.kind === 'edit') leave()
    setTarget({ kind: 'reply', entry })
  }
  const edit = (entry: FeedEntry) => {
    if (target?.kind !== 'edit') draft.current = text
    setText(entry.text)
    setTarget({ kind: 'edit', entry })
  }
  const cancel = () => {
    if (target?.kind === 'edit') leave()
    else setTarget(null)
  }

  // Правкой подпись к картинке можно и убрать; обычное сообщение пустым не бывает
  const canBeEmpty = target?.kind === 'edit' && target.entry.image !== null

  const send = async () => {
    const typed = text
    const value = typed.trim()
    const attached = target?.kind === 'edit' ? null : picture
    const aim = target
    if ((value.length === 0 && attached === null && !canBeEmpty) || busy) return
    setBusy(true)
    onError(null)
    // Поле очищается сразу, а не после ответа ядра: иначе вместе с отправленным стёрлось бы и то,
    // что человек успел набрать, пока сообщение уходит
    setText('')
    if (attached !== null) setPicture(null)
    onStart()
    try {
      const reply = aim?.kind === 'reply' ? aim.entry.pos : null
      if (aim?.kind === 'edit') await editMessage(chatId, aim.entry.pos, value)
      else if (attached !== null) await sendPicture(chatId, attached, value, reply)
      else await sendText(chatId, value, reply)
      if (aim !== null) {
        if (aim.kind === 'edit') leave()
        else setTarget((now) => (now === aim ? null : now))
      }
      await onSent()
    } catch (err) {
      onError((err as Error).message)
      // Не ушло: набранное возвращается в поле, если человек не начал писать другое
      setText((now) => (now === '' ? typed : now))
      if (attached !== null) setPicture((now) => (now === null ? attached : now))
    } finally {
      setBusy(false)
    }
  }

  // Стикер уходит сразу и мимо поля: набранный текст и выбранная картинка остаются ждать своей отправки.
  // Если отвечали на сообщение, стикер и есть ответ
  const sendSticker = async (sticker: Sticker) => {
    if (busy) return
    const aim = target?.kind === 'reply' ? target : null
    setBusy(true)
    onError(null)
    onStart()
    try {
      await sendText(chatId, stickerText(sticker), aim === null ? null : aim.entry.pos)
      if (aim !== null) setTarget((now) => (now === aim ? null : now))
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
    empty: text.trim().length === 0 && (picture === null || target?.kind === 'edit') && !canBeEmpty,
    send,
    sendSticker,
    // Ответ или правка, к которой относится набранное; null — обычное сообщение
    target,
    replyTo,
    edit,
    // Отменить ответ или правку. При правке в поле возвращается то, что было набрано до неё
    cancel
  }
}
