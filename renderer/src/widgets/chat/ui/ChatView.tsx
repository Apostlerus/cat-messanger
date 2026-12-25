import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { GroupInviteNotice } from '@/features/answer-invite'
import { AttachButton, AttachDraftBar, AttachDropZone, filesFromClipboard, useAttachDraft, type AttachDraft } from '@/features/attach-file'
import { ChangeKey } from '@/features/change-key'
import { type ChatAction } from '@/features/chat-actions'
import { DrawButton, DrawDialog } from '@/features/draw-picture'
import { ContactDialog } from '@/features/edit-contact'
import { GroupDialog } from '@/features/manage-group'
import { useMarkRead } from '@/features/mark-read'
import { MentionList, MissedCalls, useMentions, useMissedCalls } from '@/features/mention-people'
import { MessageMenu, PictureView, RemoveDialog, useToggleReaction } from '@/features/message-actions'
import { Scene } from '@/features/new-year'
import { EmojiButton, OwnAddedNotice, OwnStickerDialog, showOwn, StickerSetDialog } from '@/features/pick-emoji'
import { RecordingBar, useVoiceRecorder, VoiceButton } from '@/features/record-voice'
import { CardDialog, KeptNotice, NewCardButton, SavedCard, SecretGateDialog, useCardEditor } from '@/features/saved-notes'
import { ChatSearchBar, useChatSearch, useFoundPaint } from '@/features/search-in-chat'
import { ComposeTargetBar, LinkPreviewBar, MessageField, SendButton, useSendMessage } from '@/features/send-message'
import { canCallIn, canEraseIn, canWriteIn, chatKnown, chatTitle, isSaved, personName, personOf, type ChatInfo } from '@/entities/chat'
import { collections, editable, keepMessage, loadPicture, locateMessage, removeMessage, stickerOf, type CollectionKind, type FeedEntry } from '@/entities/message'
import { type EmojiFieldHandle } from '@/shared/emoji'
import { t } from '@/shared/lang'
import { formatSize, shortAddress } from '@/shared/lib'
import { Bar, Meter, Text } from '@/shared/ui'
import { useFeed } from '../model/useFeed'
import { useStickToBottom } from '../model/useStickToBottom'
import { ChatHeader } from './ChatHeader'
import { Feed } from './Feed'
import { GoingNotice } from './GoingNotice'
import { InviteBanner } from './InviteBanner'
import { KeyNotice } from './KeyNotice'
import { LeftNotice } from './LeftNotice'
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
  // Перейти к сообщению на месте pos (его нашли поиском). n растёт с каждым переходом: к тому же месту можно ещё раз
  jump?: { pos: number; n: number } | null
  // Что попросили из меню чата в списке: позвонить, показать сведения, спросить «Выйти из группы?»
  // или «Удалить группу?».
  // n растёт с каждой просьбой; выполнив её, чат зовёт onAsked
  ask?: { action: ChatAction; n: number } | null
  onAsked?: () => void
  // Открыть чат «Сохранённые»: туда только что положили сообщение отсюда
  onSaved: () => void
}

// Почему в группу сейчас нельзя писать: слова для поля ввода
const CLOSED: Partial<Record<ChatInfo['state'], string>> = {
  invited: t('Сначала вступите в группу'),
  waiting: t('Вы ещё не вошли в группу'),
  joining: t('Вы ещё не вошли в группу'),
  left: t('Вы вышли из группы'),
  removed: t('Вас исключили из группы')
}

// Поле ввода, когда набранное станет подписью
const CAPTION = {
  picture: t('Подпись к картинке'),
  file: t('Подпись к файлу'),
  several: t('Подпись к первому')
}

// Что сказать в пустой ленте
const EMPTY = t('Сообщений пока нет.')
const EMPTY_SAVED = t('Пишите сюда заметки самому себе. Список дел, напоминание и пароль — кнопкой «+». Сообщение из другого чата — правой кнопкой по нему.')
const NOT_YET: Partial<Record<ChatInfo['state'], string>> = {
  invited: t('Переписка появится, когда вступите.'),
  waiting: t('Переписка появится вместе с ключом группы.')
}

// Открытый чат: шапка, поиск по чату, лента и строка ввода. Здесь же сходится всё, что делают с сообщением:
// текст, смайлики, стикеры, картинка или файл (скрепкой, из буфера обмена или броском на чат), голосовое,
// отправка и отметка «прочитано»
export function ChatView({ chat, chats, revoked, calling, covered, onCall, onJoin, jump = null, ask = null, onAsked, onSaved }: Props) {
  // Отказ ядра или подготовки вложения: одна строка над полем ввода на всё, что в чате может не получиться
  const [error, setError] = useState<string | null>(null)
  const [picker, setPicker] = useState(false) // открыта ли панель смайликов и стикеров
  const [zoom, setZoom] = useState<{ entry: FeedEntry; url: string } | null>(null) // картинка, открытая во всё окно
  const [stickers, setStickers] = useState<FeedEntry | null>(null) // нажали на стикер: показан весь его набор
  // Окно сведений о собеседнике или о группе: info — просто открыто, leave — и сразу с вопросом «Выйти из группы?»,
  // erase — с вопросом «Удалить группу?»
  const [contact, setContact] = useState<'info' | 'leave' | 'erase' | null>(null)
  const [menu, setMenu] = useState<{ entry: FeedEntry; x: number; y: number } | null>(null) // меню сообщения
  const [removing, setRemoving] = useState<FeedEntry | null>(null) // «Удалить сообщение?»: какое
  const [flash, setFlash] = useState<number | null>(null) // к этому месту ленты только что перешли
  // Открыто окно рисования: base — картинка под рисунком или null — чистый лист; over — рисуют на приложенной, и готовый
  // рисунок встанет на её место
  const [drawing, setDrawing] = useState<{ base: string | null; over: AttachDraft | null } | null>(null)
  const input = useRef<EmojiFieldHandle>(null)
  // Чат «Сохранённые»: окошко карточки и код-пароль, который открывает пароли
  const saved = isSaved(chat)
  const cards = useCardEditor(chat.id, setError)
  const [kept, setKept] = useState(0) // сообщение отсюда положили в «Сохранённые»; 0 — об этом уже не говорим
  // Гифку или стикер отсюда взяли в свои; null — об этом уже не говорим. key — который это раз
  const [added, setAdded] = useState<{ kind: CollectionKind; key: number } | null>(null)

  const feed = useFeed(chat.id, setError)
  const scroll = useStickToBottom(feed.entries)
  const lastPos = feed.entries.length > 0 ? feed.entries[feed.entries.length - 1].pos : null
  const markSeen = useMarkRead(chat.id, lastPos, scroll.stick, covered)

  // Выбранные картинки и файлы встают над полем ввода. Уходят по «Отправить», текст поля становится подписью
  const attach = useAttachDraft({
    onError: setError,
    onReady: () => {
      if (input.current !== null) input.current.focus()
    }
  })
  const message = useSendMessage({
    chatId: chat.id,
    attachments: attach.drafts,
    setAttachments: attach.setDrafts,
    onStart: () => {
      setPicker(false)
      scroll.stick.current = true
    },
    onSent: feed.reload,
    onError: setError
  })
  // Своё сообщение, которое сейчас правят. Приложенное к новому ждёт в стороне, пока правка не кончится
  const editing = message.target?.kind === 'edit' ? message.target.entry : null
  // Сколько всего приложено, вместе с тем, что ещё готовится
  const attached = attach.drafts.length + attach.waiting
  // Голосовое: пока оно пишется, вместо поля ввода — строка записи. Если отвечали на сообщение, голосовое и есть ответ
  const voice = useVoiceRecorder({
    chatId: chat.id,
    replyTo: () => (message.target?.kind === 'reply' ? message.target.entry.pos : null),
    onStart: () => setPicker(false),
    onSent: async () => {
      scroll.stick.current = true
      if (message.target?.kind === 'reply') message.cancel()
      await feed.reload()
    },
    onError: setError
  })
  // Смайлик из панели встаёт туда, где стоял курсор, и заменяет выделенное — сразу картинкой
  const insertEmoji = (piece: string, spaced?: boolean) => input.current?.insert(piece, spaced)
  const toggleReaction = useToggleReaction(chat.id, setError)
  // Набрали «@»: кого позвать. В чате на двоих и в «Сохранённых» звать некого
  const mention = useMentions(chat.group === null || saved ? null : chat.group.people, message.text, (start, end, piece) => input.current?.replace(start, end, piece))
  // Сообщения, которые звали человека, пока чат был закрыт, и остались выше видимого
  const missed = useMissedCalls(chat.calls, feed.entries.length > 0, (pos) => {
    const box = scroll.scroller.current?.querySelector('[data-pos="' + pos + '"]')?.getBoundingClientRect()
    const view = scroll.scroller.current?.getBoundingClientRect()
    return box !== undefined && view !== undefined && box.bottom > view.top && box.top < view.bottom
  })

  // Как назвать человека в цитате, в подсказке у реакции и над полем ввода
  const people = chat.group === null ? [] : chat.group.people
  const nameOf = useCallback(
    (address: string) => {
      if (chat.group === null) return address === chat.peer ? chatTitle(chat) : t('Вы')
      const person = personOf(people, address)
      if (person === null) return shortAddress(address)
      return person.me ? t('Вы') : personName(person)
    },
    [chat, people]
  )

  // Показать сообщение: прокрутить к нему ленту, подгрузив раннее, и подсветить
  const show = async (pos: number) => {
    if (!(await feed.reveal(pos))) {
      setError(t('Этого сообщения в ленте уже нет'))
      return
    }
    scroll.stick.current = false
    // Подгруженное раньше рисуется не сразу: ищем сообщение несколько кадров подряд
    let frames = 0
    const find = () => {
      const el = scroll.scroller.current?.querySelector('[data-pos="' + pos + '"]')
      if (!(el instanceof HTMLElement)) {
        if (++frames < 30) requestAnimationFrame(find)
        return
      }
      el.scrollIntoView({ block: 'center' })
      // Пока ранние сообщения подгружались, лента стояла внизу, и запоздалое событие прокрутки могло снова
      // включить «держаться низа». Тогда новое сообщение или выросшее поле унесли бы ленту от найденного
      scroll.stick.current = false
      setFlash(null)
      requestAnimationFrame(() => setFlash(pos))
    }
    requestAnimationFrame(find)
  }
  // Переход к найденному поиском
  const jumpTo = useRef(show)
  jumpTo.current = show
  const jumpN = jump === null ? null : jump.n
  useEffect(() => {
    // Зависит только от номера перехода: show новая при каждой отрисовке
    if (jump !== null) jumpTo.current(jump.pos)
  }, [jumpN])

  // Поиск по этому чату: лупа в шапке или Ctrl+F (по клавише F, в любой раскладке). Найденное подсвечено в ленте
  const search = useChatSearch(chat.id, show, setError)
  useFoundPaint(scroll.scroller, search.found, search.current, feed.entries)
  const startSearch = search.start
  useEffect(() => {
    const onKey = (evt: globalThis.KeyboardEvent) => {
      if (!(evt.ctrlKey || evt.metaKey) || evt.altKey || evt.shiftKey || evt.code !== 'KeyF') return
      // Поверх чата открыто окно: Ctrl+F не его
      if (document.querySelector('[role="dialog"]') !== null) return
      evt.preventDefault()
      startSearch()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [startSearch])
  const closeSearch = () => {
    search.close()
    input.current?.focus()
  }
  const showQuoted = async (entry: FeedEntry) => {
    if (entry.reply === null) return
    try {
      const pos = await locateMessage(chat.id, entry.reply.id)
      if (pos === null) setError(t('Этого сообщения в ленте нет: его убрали или оно ещё не пришло'))
      else await show(pos)
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const startReply = (entry: FeedEntry) => {
    message.replyTo(entry)
    input.current?.focus()
  }
  const keep = (entry: FeedEntry) => {
    setError(null)
    keepMessage(chat.id, entry.pos).then(
      () => setKept((n) => n + 1),
      (err: Error) => setError(err.message)
    )
  }
  const sayAdded = (kind: CollectionKind) => setAdded((was) => ({ kind, key: (was?.key ?? 0) + 1 }))
  const keepOwn = (kind: CollectionKind, entry: FeedEntry) => {
    setError(null)
    collections[kind].keep(chat.id, entry.pos).then(
      () => sayAdded(kind),
      (err: Error) => setError(err.message)
    )
  }
  const startEdit = (entry: FeedEntry) => {
    if (entry.card !== null) return cards.change(entry)
    message.edit(entry)
    input.current?.focus()
  }

  const onScroll = () => {
    if (scroll.update()) markSeen()
  }

  // Картинки и файлы можно вставить из буфера обмена: снимок экрана или то, что скопировали в Проводнике
  const onPaste = (evt: ClipboardEvent<HTMLDivElement>) => {
    const picked = filesFromClipboard(evt.clipboardData)
    if (picked.length === 0) return
    evt.preventDefault()
    if (editing === null) void attach.attach(picked)
  }

  const onKeyDown = (evt: KeyboardEvent<HTMLDivElement>) => {
    // Открыта подсказка имён: стрелки, Enter, Tab и Esc — её. Дальше клавиша не идёт: Esc закрыл бы заодно и поиск по чату
    if (!evt.shiftKey && !evt.nativeEvent.isComposing && mention.onKey(evt.key)) {
      evt.preventDefault()
      evt.stopPropagation()
      return
    }
    if (evt.key === 'Escape' && picker) setPicker(false)
    else if (evt.key === 'Escape' && message.target !== null) message.cancel()
    // Стрелка вверх в пустом поле — исправить своё последнее сообщение
    if (evt.key === 'ArrowUp' && message.text === '' && message.target === null && attached === 0 && canWrite) {
      const last = [...feed.entries].reverse().find((entry) => entry.event === null && entry.mine && entry.removed === null)
      if (last !== undefined && (editable(last) || last.card !== null)) {
        evt.preventDefault()
        startEdit(last)
      }
    }
  }

  const closeZoom = useCallback(() => setZoom(null), [])
  const closeContact = useCallback(() => setContact(null), [])
  const closeMenu = useCallback(() => setMenu(null), [])
  const closeKept = useCallback(() => setKept(0), [])
  const closeAdded = useCallback(() => setAdded(null), [])
  const closeStickers = useCallback(() => setStickers(null), [])
  // Стикер из встроенного набора, по которому нажали; null — не нажимали или он не из встроенных
  const builtIn = stickers === null ? null : stickerOf(stickers.text)

  const { group } = chat
  const canWrite = canWriteIn(chat, revoked)
  // Звонить есть кому: собеседник вошёл в чат, а в группе есть кто-то кроме нас
  const canCall = canCallIn(chat, revoked, calling)

  // Просьба из меню чата в списке. Выполняется один раз: чат открылся заново — просьбы уже нет
  useEffect(() => {
    if (ask === null) return
    onAsked?.()
    if (ask.action === 'info') {
      if (chatKnown(chat)) setContact('info')
    } else if (ask.action === 'leave') {
      if (canWrite && group !== null) setContact('leave')
    } else if (ask.action === 'erase') {
      if (canEraseIn(chat)) setContact('erase')
    } else if (canCall) onCall(ask.action === 'video')
    // Только новая просьба: остальное читается таким, какое оно сейчас
  }, [ask?.n])
  // К чему набранное станет подписью
  const captioned = editing !== null ? (editing.image !== null ? 'picture' : editing.file !== null ? 'file' : null) : attached > 1 ? 'several' : (attach.drafts[0]?.kind ?? null)
  const placeholder = canWrite
    ? captioned !== null
      ? CAPTION[captioned]
      : saved
        ? t('Заметка себе…')
        : t('Написать сообщение…')
    : revoked || chat.state === 'revoked'
      ? t('Устройство отозвано')
      : group === null
        ? t('Писать можно будет после входа в чат')
        : (CLOSED[chat.state] ?? t('Нужно обновить Kot'))
  // Почему сейчас ничего не бросить на чат; null — можно. Те же запреты, что у скрепки
  const recording = voice.phase !== 'idle'
  // Дорисовать на картинке из ленты: её байты уже на этом устройстве, окно берёт их у ядра
  const drawOn = (entry: FeedEntry) => {
    loadPicture(chat.id, entry).then(
      (url) => (url === null ? setError(t('Картинки ещё нет на этом устройстве')) : setDrawing({ base: url, over: null })),
      (err: Error) => setError(err.message)
    )
  }
  const dropBlocked = !canWrite ? placeholder : editing !== null ? t('Пока правите сообщение, ничего не приложить') : recording ? t('Сначала закончите голосовое') : null
  // На месте «Отправить» — микрофон: отправлять нечего, ничего не выбрано и сообщение не правится
  const showMic = message.empty && attached === 0 && editing === null && !message.busy
  // Выбранное ещё готовится: текст без него не уходит
  const early = attach.preparing && editing === null

  return (
    <section className={s.root} data-testid="chat" data-chat-id={chat.id}>
      <ChatHeader chat={chat} canCall={canCall} onCall={onCall} onContact={() => setContact('info')} onSearch={search.start} />
      {search.open && (
        <ChatSearchBar
          query={search.query}
          onQuery={search.setQuery}
          count={search.count}
          canOlder={search.canOlder}
          canNewer={search.canNewer}
          onOlder={search.older}
          onNewer={search.newer}
          onClose={closeSearch}
          focus={search.focus}
        />
      )}

      {canWrite && !chat.peerJoined && <InviteBanner chat={chat} />}
      {canWrite && !saved && (chat.moving || chat.peerBehind) && <KeyNotice key={String(chat.moving)} moving={chat.moving} group={group !== null} />}
      {group !== null && chat.state === 'invited' && <GroupInviteNotice id={chat.id} group={group} canAnswer={!revoked} />}

      {onJoin !== null && <GoingNotice group={group !== null} onJoin={onJoin} />}
      <MissedCalls
        count={missed.left.length}
        onShow={() => {
          void show(missed.left[0])
          missed.next()
        }}
        onClose={missed.clear}
      />

      <Scene covered={covered}>
        <Feed
          chatId={chat.id}
          entries={feed.entries}
          people={group === null ? [] : group.people}
          empty={saved ? EMPTY_SAVED : group === null ? EMPTY : (NOT_YET[chat.state] ?? EMPTY)}
          hasEarlier={feed.hasEarlier}
          onEarlier={feed.showEarlier}
          scroller={scroll.scroller}
          onScroll={onScroll}
          onOpenPicture={(entry, url) => setZoom({ entry, url })}
          nameOf={nameOf}
          onMenu={(entry, x, y) => setMenu({ entry, x, y })}
          onQuote={showQuoted}
          onSticker={setStickers}
          onReact={(entry, cat, mine) => {
            if (canWrite) toggleReaction(entry.pos, cat, mine)
          }}
          flash={flash}
          cardOf={
            saved
              ? (entry) =>
                  entry.card === null ? null : (
                    <SavedCard chatId={chat.id} pos={entry.pos} card={entry.card} canWrite={canWrite} gate={cards.gate} onEdit={() => cards.change(entry)} />
                  )
              : undefined
          }
        />
      </Scene>

      {error !== null && (
        <Bar edge="top" className={s.error} data-testid="chat-error">
          <Text as="span" tone="danger">
            {error}
          </Text>
        </Bar>
      )}

      {kept > 0 && <KeptNotice key={kept} onOpen={onSaved} onClose={closeKept} />}
      {added !== null && (
        <OwnAddedNotice
          key={'added-' + added.key}
          kind={added.kind}
          onOpen={() => {
            setAdded(null)
            showOwn(added.kind)
            setPicker(true)
          }}
          onClose={closeAdded}
        />
      )}

      {message.target !== null && canWrite && (
        <ComposeTargetBar
          target={message.target}
          seed={message.target.entry.author}
          name={message.target.entry.mine ? t('Вы') : message.target.entry.author !== null ? nameOf(message.target.entry.author) : chatTitle(chat)}
          onShow={() => message.target !== null && show(message.target.entry.pos)}
          onCancel={message.cancel}
        />
      )}
      {editing === null && canWrite && (
        <AttachDraftBar drafts={attach.drafts} waiting={attach.waiting} onRemove={attach.remove} onClear={attach.clear} onDraw={(over, base) => setDrawing({ base, over })} />
      )}
      {message.preview !== null && canWrite && <LinkPreviewBar preview={message.preview} onRefuse={message.refusePreview} />}
      {message.writing !== null && (
        <Bar edge="top" className={s.writing} data-testid="file-writing">
          <Text as="span" tone="muted" size="s">
            {t('Файл готовится к отправке: {done} из {total}', { done: formatSize(message.writing.done), total: formatSize(message.writing.total) })}
            {message.writing.queue > 0 && t('. Ждут очереди: {queue}', { queue: message.writing.queue })}
          </Text>
          <Meter label={t('Файл готовится к отправке')} value={message.writing.done / Math.max(1, message.writing.total)} className={s.writingMeter} />
        </Bar>
      )}

      {canEraseIn(chat) && <LeftNotice onErase={() => setContact('erase')} />}

      {canWrite && !recording && <MentionList options={mention.options} index={mention.index} onPick={mention.pick} />}
      <Bar as="footer" edge="top" align="end" className={s.composer}>
        {recording ? (
          <RecordingBar phase={voice.phase} elapsed={voice.elapsed} level={voice.level} onCancel={voice.cancel} onSend={voice.send} />
        ) : (
          <>
            {saved && <NewCardButton disabled={!canWrite} onPick={cards.create} />}
            <AttachButton disabled={!canWrite || editing !== null} onPick={attach.attach} />
            <DrawButton disabled={!canWrite || editing !== null} onClick={() => setDrawing({ base: null, over: null })} />
            <MessageField
              ref={input}
              value={message.text}
              disabled={!canWrite}
              placeholder={placeholder}
              onChange={message.setText}
              onSubmit={() => {
                if (!early) void message.send()
              }}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              onCaret={mention.onCaret}
            />
            <EmojiButton open={picker} onOpenChange={setPicker} onPick={insertEmoji} onSticker={message.sendSticker} onOwn={message.sendOwn} disabled={!canWrite} />
            {showMic ? (
              <VoiceButton disabled={!canWrite} onClick={voice.start} />
            ) : (
              <SendButton disabled={!canWrite || message.busy || early || message.empty} onClick={message.send} />
            )}
          </>
        )}
      </Bar>

      {menu !== null && (
        <MessageMenu
          chatId={chat.id}
          entry={menu.entry}
          x={menu.x}
          y={menu.y}
          canWrite={canWrite}
          onReact={(cat, mine) => toggleReaction(menu.entry.pos, cat, mine)}
          onReply={() => startReply(menu.entry)}
          onEdit={() => startEdit(menu.entry)}
          onRemove={() => setRemoving(menu.entry)}
          people={group === null ? null : group.people}
          onKeep={saved || revoked ? undefined : () => keep(menu.entry)}
          onKeepOwn={revoked ? undefined : (kind) => keepOwn(kind, menu.entry)}
          onDraw={message.target?.kind === 'edit' ? undefined : () => drawOn(menu.entry)}
          onError={setError}
          onClose={closeMenu}
        />
      )}
      {removing !== null && (
        <RemoveDialog
          entry={removing}
          canWrite={canWrite}
          people={group === null ? null : group.people}
          saved={saved}
          onRemove={(scope) => void removeMessage(chat.id, removing.pos, scope).catch((err: Error) => setError(err.message))}
          onClose={() => setRemoving(null)}
        />
      )}
      <AttachDropZone blocked={dropBlocked} onPick={attach.attach} />
      {drawing !== null && (
        <DrawDialog
          base={drawing.base}
          onClose={() => setDrawing(null)}
          onDone={(file) => {
            setDrawing(null)
            void attach.attachDrawing(file, drawing.over)
          }}
        />
      )}
      {builtIn !== null && (
        <StickerSetDialog
          set={builtIn.set}
          current={builtIn.id}
          onSticker={
            canWrite
              ? (sticker) => {
                  setStickers(null)
                  void message.sendSticker(sticker)
                }
              : null
          }
          onClose={closeStickers}
        />
      )}
      {stickers !== null && builtIn === null && (
        <OwnStickerDialog
          chatId={chat.id}
          entry={stickers}
          canAdd={!revoked}
          onSticker={
            canWrite
              ? (one) => {
                  setStickers(null)
                  void message.sendOwn('stickers', one)
                }
              : null
          }
          onAdded={() => sayAdded('stickers')}
          onClose={closeStickers}
        />
      )}
      {zoom !== null && <PictureView chatId={chat.id} entry={zoom.entry} url={zoom.url} onClose={closeZoom} />}
      {cards.card !== null && (
        <CardDialog
          edit={cards.card.edit}
          onClose={cards.close}
          onSave={(draft) => {
            if (cards.card?.pos === null) scroll.stick.current = true
            return cards.save(draft)
          }}
        />
      )}
      <SecretGateDialog gate={cards.gate} />
      {contact !== null && group !== null && !saved && (
        <GroupDialog chat={chat} group={group} chats={chats} canWrite={canWrite} ask={contact === 'info' ? null : contact} onClose={closeContact} />
      )}
      {contact !== null && group === null && (
        <ContactDialog chat={chat} canEdit={!revoked} onClose={closeContact}>
          <ChangeKey chat={chat} canChange={canWrite} />
        </ContactDialog>
      )}
    </section>
  )
}
