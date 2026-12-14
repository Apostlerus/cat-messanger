import { useCallback, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { AttachPictureButton, PictureDraftBar, pictureFromClipboard, usePictureDraft } from '@/features/attach-picture'
import { ChangeKey } from '@/features/change-key'
import { ContactDialog } from '@/features/edit-contact'
import { useMarkRead } from '@/features/mark-read'
import { EmojiButton, useInsertAtCaret } from '@/features/pick-emoji'
import { MessageField, SendButton, useSendMessage } from '@/features/send-message'
import { type ChatInfo } from '@/entities/chat'
import { Bar, Lightbox, Text } from '@/shared/ui'
import { useFeed } from '../model/useFeed'
import { useStickToBottom } from '../model/useStickToBottom'
import { ChatHeader } from './ChatHeader'
import { Feed } from './Feed'
import { GoingNotice } from './GoingNotice'
import { InviteBanner } from './InviteBanner'
import { KeyNotice } from './KeyNotice'
import s from './ChatView.module.css'

interface Props {
  chat: ChatInfo
  // Это устройство отозвано (в этом чате или в другом месте): писать с него нельзя
  revoked: boolean
  // Уже звонят, в этом чате или в другом: второй звонок не начать
  calling: boolean
  // На месте переписки сейчас видео звонка: её не видно, и прочитанной она не становится
  covered: boolean
  onCall: (video: boolean) => void
  // Собеседник собрал групповой звонок, и он идёт без нас: войти в него. null — такого нет
  onJoin: (() => void) | null
}

// Открытый чат: шапка, лента и строка ввода. Здесь же сходится всё, что делают с сообщением:
// текст, смайлики, стикеры, картинка, отправка и отметка «прочитано»
export function ChatView({ chat, revoked, calling, covered, onCall, onJoin }: Props) {
  // Отказ ядра или подготовки картинки: одна строка над полем ввода на всё, что в чате может не получиться
  const [error, setError] = useState<string | null>(null)
  const [picker, setPicker] = useState(false) // открыта ли панель смайликов и стикеров
  const [zoom, setZoom] = useState<string | null>(null) // картинка, открытая во всё окно
  const [contact, setContact] = useState(false) // открыто ли окно сведений о собеседнике
  const input = useRef<HTMLTextAreaElement>(null)

  const feed = useFeed(chat.id, setError)
  const scroll = useStickToBottom(feed.entries)
  const lastPos = feed.entries.length > 0 ? feed.entries[feed.entries.length - 1].pos : null
  const markSeen = useMarkRead(chat.id, lastPos, scroll.stick, covered)

  // Выбранная картинка встаёт над полем ввода. Уходит она по «Отправить», текст поля становится подписью
  const picture = usePictureDraft({
    onError: setError,
    onReady: () => {
      if (input.current !== null) input.current.focus()
    }
  })
  const message = useSendMessage({
    chatId: chat.id,
    picture: picture.draft,
    setPicture: picture.setDraft,
    onStart: () => {
      setPicker(false)
      scroll.stick.current = true
    },
    onSent: feed.reload,
    onError: setError
  })
  // Смайлик встаёт туда, где в поле стоит курсор, и заменяет выделенное
  const insertEmoji = useInsertAtCaret(input, message.text, message.setText)

  const onScroll = () => {
    if (scroll.update()) markSeen()
  }

  // Картинку можно вставить из буфера обмена, например снимок экрана
  const onPaste = (evt: ClipboardEvent<HTMLTextAreaElement>) => {
    const picked = pictureFromClipboard(evt.clipboardData)
    if (picked === null) return
    evt.preventDefault()
    picture.attach(picked)
  }

  const onKeyDown = (evt: KeyboardEvent<HTMLTextAreaElement>) => {
    if (evt.key === 'Escape' && picker) setPicker(false)
  }

  const closeZoom = useCallback(() => setZoom(null), [])
  const closeContact = useCallback(() => setContact(false), [])

  const canWrite = chat.state === 'ready' && !revoked
  const placeholder = canWrite
    ? picture.draft !== null
      ? 'Подпись к картинке'
      : 'Написать сообщение…'
    : revoked || chat.state === 'revoked'
      ? 'Устройство отозвано'
      : 'Писать можно будет после входа в чат'

  return (
    <section className={s.root} data-testid="chat" data-chat-id={chat.id}>
      <ChatHeader chat={chat} canCall={canWrite && chat.peerJoined && !calling} onCall={onCall} onContact={() => setContact(true)} />

      {canWrite && !chat.peerJoined && <InviteBanner chat={chat} />}
      {canWrite && (chat.moving || chat.peerBehind) && <KeyNotice key={String(chat.moving)} moving={chat.moving} />}

      {onJoin !== null && <GoingNotice onJoin={onJoin} />}

      <Feed
        chatId={chat.id}
        entries={feed.entries}
        hasEarlier={feed.hasEarlier}
        onEarlier={feed.showEarlier}
        scroller={scroll.scroller}
        onScroll={onScroll}
        onOpenPicture={setZoom}
      />

      {error !== null && (
        <Bar edge="top" className={s.error} data-testid="chat-error">
          <Text as="span" tone="danger">
            {error}
          </Text>
        </Bar>
      )}

      {picture.draft !== null && <PictureDraftBar draft={picture.draft} onRemove={() => picture.setDraft(null)} />}

      <Bar as="footer" edge="top" align="end" className={s.composer}>
        <AttachPictureButton disabled={!canWrite || picture.preparing} onPick={picture.attach} />
        <MessageField
          ref={input}
          value={message.text}
          disabled={!canWrite}
          placeholder={placeholder}
          onChange={message.setText}
          onSubmit={message.send}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
        <EmojiButton open={picker} onOpenChange={setPicker} onPick={insertEmoji} onSticker={message.sendSticker} disabled={!canWrite} />
        <SendButton disabled={!canWrite || message.busy || picture.preparing || message.empty} onClick={message.send} />
      </Bar>

      {zoom !== null && <Lightbox src={zoom} alt="Картинка" onClose={closeZoom} data-testid="lightbox" />}
      {contact && (
        <ContactDialog chat={chat} canEdit={!revoked} onClose={closeContact}>
          <ChangeKey chat={chat} canChange={canWrite} />
        </ContactDialog>
      )}
    </section>
  )
}
