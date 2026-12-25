import { useEffect, useRef, useState } from 'react'
import { onCoreEvent } from '@/shared/api'
import { collections, editMessage, sendAttachment, sendText, stickerText, type CollectionKind, type FeedEntry, type OutgoingAttachment, type OwnPicture, type Sticker } from '@/entities/message'
import { useLinkPreview } from './useLinkPreview'

// К какому сообщению относится набранное: ответ на него или его новый текст
export interface ComposeTarget {
  kind: 'reply' | 'edit'
  entry: FeedEntry
}

interface Options<A extends OutgoingAttachment> {
  chatId: string
  // Картинки и файлы, выбранные к отправке, и как их убрать или вернуть. Каждая уходит своим сообщением, а текст поля —
  // подписью к первой. Окно прикладывает по одной, телефон — сразу несколько
  attachments: A[]
  setAttachments: (change: (now: A[]) => A[]) => void
  // Отправка началась
  onStart: () => void
  // Ядро приняло сообщение
  onSent: () => Promise<void>
  // Отказ текстом для человека; null снимает прежний
  onError: (message: string | null) => void
}

// Набранный текст и его отправка, отправка стикера, ответ на сообщение и правка своего.
// Картинку или файл к сообщению выбирают в другом месте, сюда они приходят готовыми
export function useSendMessage<A extends OutgoingAttachment>({ chatId, attachments, setAttachments, onStart, onSent, onError }: Options<A>) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  // Большой файл ядро записывает к себе не сразу: сколько уже записано. null — ничего не записывается
  const [writing, setWriting] = useState<{ ticket: string; done: number; total: number } | null>(null)
  const ticket = useRef<string | null>(null)
  // Сколько вложений ещё ждёт своей очереди за тем, что уходит сейчас
  const [queue, setQueue] = useState(0)
  useEffect(
    () =>
      onCoreEvent((message) => {
        if (message.event !== 'sending' || message.data.ticket !== ticket.current) return
        setWriting({ ticket: message.data.ticket, done: message.data.done, total: message.data.total })
      }),
    []
  )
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

  // Превью ссылки прикладывается только к новому сообщению без вложения
  const link = useLinkPreview(text, target?.kind !== 'edit' && attachments.length === 0)

  // Правкой подпись к картинке или файлу можно и убрать; обычное сообщение пустым не бывает
  const canBeEmpty = target?.kind === 'edit' && (target.entry.image !== null || target.entry.file !== null)

  const send = async () => {
    const typed = text
    const value = typed.trim()
    const attached = target?.kind === 'edit' ? [] : attachments
    const aim = target
    if ((value.length === 0 && attached.length === 0 && !canBeEmpty) || busy) return
    setBusy(true)
    onError(null)
    const preview = attached.length === 0 && aim?.kind !== 'edit' ? link.take(value) : null
    // Поле очищается сразу, а не после ответа ядра: иначе вместе с отправленным стёрлось бы и то,
    // что человек успел набрать, пока сообщение уходит
    setText('')
    if (attached.length > 0) setAttachments(() => [])
    onStart()
    // Сколько вложений уже ушло. Текст и ответ на сообщение достаются первому
    let gone = 0
    const answered = () => {
      if (aim?.kind === 'reply') setTarget((now) => (now === aim ? null : now))
    }
    try {
      const reply = aim?.kind === 'reply' ? aim.entry.pos : null
      if (aim?.kind === 'edit') {
        await editMessage(chatId, aim.entry.pos, value)
        leave()
      } else if (attached.length === 0) {
        await sendText(chatId, value, reply, await preview)
        answered()
      }
      for (const one of attached) {
        ticket.current = one.kind === 'file' ? one.file.ticket : null
        setWriting(null)
        setQueue(attached.length - gone - 1)
        await sendAttachment(chatId, one, gone === 0 ? value : '', gone === 0 ? reply : null)
        gone++
        answered()
      }
      await onSent()
    } catch (err) {
      onError((err as Error).message)
      // Не ушло: набранное возвращается в поле, если человек не начал писать другое, а вложения — те, что остались
      if (gone === 0) setText((now) => (now === '' ? typed : now))
      if (gone < attached.length) {
        setAttachments((now) => [...attached.slice(gone), ...now])
        if (gone > 0) await onSent().catch(() => {})
      }
    } finally {
      ticket.current = null
      setWriting(null)
      setQueue(0)
      setBusy(false)
    }
  }

  // Стикер и гифка уходят сразу и мимо поля: набранный текст и выбранное вложение остаются ждать своей отправки.
  // Если отвечали на сообщение, стикер или гифка и есть ответ
  const sendSticker = (sticker: Sticker) => sendAside((reply) => sendText(chatId, stickerText(sticker), reply))
  const sendOwn = (kind: CollectionKind, one: OwnPicture) => sendAside((reply) => collections[kind].send(chatId, one, reply))

  const sendAside = async (go: (reply: number | null) => Promise<unknown>) => {
    if (busy) return
    const aim = target?.kind === 'reply' ? target : null
    setBusy(true)
    onError(null)
    onStart()
    try {
      await go(aim === null ? null : aim.entry.pos)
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
    // Сколько большого файла уже записано к отправке и сколько вложений ждёт за ним; null — ничего не записывается
    writing: writing === null ? null : { done: writing.done, total: writing.total, queue },
    // Отправлять нечего: ни текста, ни картинки, ни файла
    empty: text.trim().length === 0 && (attachments.length === 0 || target?.kind === 'edit') && !canBeEmpty,
    send,
    sendSticker,
    // Своя гифка или свой стикер
    sendOwn,
    // Превью ссылки, которое уйдёт вместе с сообщением; null — его нет. refuse — отправить без него
    preview: link.shown,
    refusePreview: link.refuse,
    // Ответ или правка, к которой относится набранное; null — обычное сообщение
    target,
    replyTo,
    edit,
    // Отменить ответ или правку. При правке в поле возвращается то, что было набрано до неё
    cancel
  }
}
