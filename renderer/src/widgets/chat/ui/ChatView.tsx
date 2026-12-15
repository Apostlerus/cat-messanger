import { useCallback, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { GroupInviteNotice } from '@/features/answer-invite'
import { AttachPictureButton, PictureDraftBar, pictureFromClipboard, usePictureDraft } from '@/features/attach-picture'
import { ChangeKey } from '@/features/change-key'
import { ContactDialog } from '@/features/edit-contact'
import { GroupDialog } from '@/features/manage-group'
import { useMarkRead } from '@/features/mark-read'
import { EmojiButton, useInsertAtCaret } from '@/features/pick-emoji'
import { MessageField, SendButton, useSendMessage } from '@/features/send-message'
import { membersOf, type ChatInfo } from '@/entities/chat'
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
  // Все чаты: из них выбирают, кого позвать в группу
  chats: ChatInfo[]
  // Это устройство отозвано (в этом чате или в другом месте): писать с него нельзя
  revoked: boolean
  // Уже звонят, в этом чате или в другом: второй звонок не начать
  calling: boolean
  // На месте переписки сейчас видео звонка: её не видно, и прочитанной она не становится
  covered: boolean
  onCall: (video: boolean) => void
  // Групповой звонок идёт без нас: его собрал собеседник или в группе позвонили. Войти в него; null — такого нет
  onJoin: (() => void) | null
}

// Почему в группу сейчас нельзя писать: слова для поля ввода
const CLOSED: Partial<Record<ChatInfo['state'], string>> = {
  invited: 'Сначала вступите в группу',
  waiting: 'Вы ещё не вошли в группу',
  joining: 'Вы ещё не вошли в группу',
  left: 'Вы вышли из группы',
  removed: 'Вас исключили из группы'
}

// Что сказать в пустой ленте
const EMPTY = 'Сообщений пока нет.'
const NOT_YET: Partial<Record<ChatInfo['state'], string>> = {
  invited: 'Переписка появится, когда вступите.',
  waiting: 'Переписка появится вместе с ключом группы.'
}

// Открытый чат: шапка, лента и строка ввода. Здесь же сходится всё, что делают с сообщением:
// текст, смайлики, стикеры, картинка, отправка и отметка «прочитано»
export function ChatView({ chat, chats, revoked, calling, covered, onCall, onJoin }: Props) {
  // Отказ ядра или подготовки картинки: одна строка над полем ввода на всё, что в чате может не получиться
  const [error, setError] = useState<string | null>(null)
  const [picker, setPicker] = useState(false) // открыта ли панель смайликов и стикеров
  const [zoom, setZoom] = useState<string | null>(null) // картинка, открытая во всё окно
  const [contact, setContact] = useState(false) // открыто ли окно сведений о собеседнике или о группе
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

  const { group } = chat
  const canWrite = chat.state === 'ready' && !revoked && (group === null || !group.outdated)
  // Звонить есть кому: собеседник вошёл в чат, а в группе есть кто-то кроме нас
  const someone = group === null ? chat.peerJoined : membersOf(chat).some(({ me }) => !me)
  const placeholder = canWrite
    ? picture.draft !== null
      ? 'Подпись к картинке'
      : 'Написать сообщение…'
    : revoked || chat.state === 'revoked'
      ? 'Устройство отозвано'
      : group === null
        ? 'Писать можно будет после входа в чат'
        : (CLOSED[chat.state] ?? 'Нужно обновить Kot')

  return (
    <section className={s.root} data-testid="chat" data-chat-id={chat.id}>
      <ChatHeader chat={chat} canCall={canWrite && someone && !calling} onCall={onCall} onContact={() => setContact(true)} />

      {canWrite && !chat.peerJoined && <InviteBanner chat={chat} />}
      {canWrite && (chat.moving || chat.peerBehind) && <KeyNotice key={String(chat.moving)} moving={chat.moving} group={group !== null} />}
      {group !== null && chat.state === 'invited' && <GroupInviteNotice id={chat.id} group={group} canAnswer={!revoked} />}

      {onJoin !== null && <GoingNotice group={group !== null} onJoin={onJoin} />}

      <Feed
        chatId={chat.id}
        entries={feed.entries}
        people={group === null ? [] : group.people}
        empty={group === null ? EMPTY : (NOT_YET[chat.state] ?? EMPTY)}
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
      {contact && group !== null && <GroupDialog chat={chat} group={group} chats={chats} canWrite={canWrite} onClose={closeContact} />}
      {contact && group === null && (
        <ContactDialog chat={chat} canEdit={!revoked} onClose={closeContact}>
          <ChangeKey chat={chat} canChange={canWrite} />
        </ContactDialog>
      )}
    </section>
  )
}
