import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AppState, FlatList, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, View } from 'react-native'
import { useMissedCalls } from '@/features/mention-people'
import { useToggleReaction } from '@/features/message-actions'
import { useCardEditor } from '@/features/saved-notes'
import { useSendMessage } from '@/features/send-message'
import { answerInvite, canEraseIn, canWriteIn, chatKnown, chatStatus, chatTitle, eventText, isSaved, personName, personOf, type ChatInfo, type Person } from '@/entities/chat'
import { layoutFeed, locateMessage, markFeedSeen, openSaved, removeMessage, stickerOf, type FeedEntry, type FeedRow } from '@/entities/message'
import { shortAddress, useAction } from '@/shared/lib'
import { useFeed } from '@/widgets/chat'
import { t } from '@/shared/lang'
import { ticketOf, useAttachDraft, type AttachDraft } from '~/features/attach-file'
import { CallButtons, GoingNotice } from '~/features/call'
import { DrawScreen, type DrawBase } from '~/features/draw-picture'
import { useVoiceRecorder } from '~/features/record-voice'
import { EraseSheet } from '~/features/manage-group'
import { MissedCalls } from '~/features/mention-people'
import { Scene } from '~/features/new-year'
import { CardScreen, COVERED, KeptNotice, ReminderNotice, SecretGateScreen } from '~/features/saved-notes'
import { ChatSearchField, ChatSearchSteps, useChatSearch, useFound } from '~/features/search-in-chat'
import { ChatAvatar } from '~/entities/chat'
import { pictureFile, stopVoice } from '~/entities/message'
import { useChat, useKot } from '~/entities/messenger'
import { type EmojiFieldHandle } from '~/shared/emoji'
import { toast, type Given } from '~/shared/native'
import { useNav, type ScreenProps } from '~/shared/nav'
import { BAR_GROWTH, Button, ErrorText, Header, IconButton, Notice, Page, Pill, Row, Text, useBottomInset, useColors, Wallpaper } from '~/shared/ui'
import { MessageBubble } from '~/widgets/message'
import { usePickPanel } from '../model/usePickPanel'
import { useSeekMessage } from '../model/useSeekMessage'
import { Composer } from './Composer'
import { InviteNotice } from './InviteNotice'
import { KeyNotice } from './KeyNotice'
import { MessageMenu } from './MessageMenu'
import { OwnStickerSheet } from './OwnStickerSheet'
import { PictureView } from './PictureView'
import { StickerSetSheet } from './StickerSetSheet'
import { ReactorsSheet } from './WhoSheet'

// Почему сейчас нельзя писать: слова на месте поля ввода
const CLOSED: Partial<Record<ChatInfo['state'], string>> = {
  invited: t('Сначала вступите в группу'),
  waiting: t('Вы ещё не вошли в группу'),
  joining: t('Вы ещё не вошли в группу'),
  left: t('Вы вышли из группы'),
  removed: t('Вас исключили из группы')
}

// От низа ленты не дальше этого — человек читает последнее
const NEAR = 60
// Сколько миллисекунд после нового сообщения лента добирается до низа. Пока она растёт, срок идёт заново: слабый телефон
// разбирает большую картинку дольше секунды
const CHASE = 5000
// Как часто в этот срок проверять, что она там
const CHASE_CHECK = 1000

export function ChatPage({ navigation, route }: ScreenProps<'Chat'>) {
  const chat = useChat(route.params.id)
  // Чат пропал (группу удалили на другом устройстве) или список ещё читается
  if (chat === null) {
    return (
      <Page title="" onBack={navigation.goBack}>
        <Text tone="muted">{t('Этого чата здесь нет')}</Text>
      </Page>
    )
  }
  return <Chat key={chat.id} chat={chat} jump={route.params.pos ?? null} asked={route.params.asked ?? 0} given={route.params.given ?? null} onTaken={() => navigation.setParams({ given: undefined })} onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.replace('Chats'))} onInfo={() => navigation.navigate('ChatInfo', { id: chat.id })} />
}

interface ChatProps {
  chat: ChatInfo
  jump: number | null
  asked: number
  // Что отдала сюда другая программа; onTaken — забрали
  given: Given | null
  onTaken: () => void
  onBack: () => void
  onInfo: () => void
}

function Chat({ chat, jump, asked, given, onTaken, onBack, onInfo }: ChatProps) {
  const c = useColors()
  const { navigate } = useNav()
  const { profile } = useKot()
  const [error, setErrorHere] = useState<string | null>(null)
  // Из чата можно уйти, пока сообщения ещё отправляются. Об отказе человек тогда узнаёт там, где он сейчас
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const setError = useCallback((text: string | null) => {
    if (here.current) setErrorHere(text)
    else if (text !== null) toast(text)
  }, [])
  const [menu, setMenu] = useState<FeedEntry | null>(null)
  // Чьи реакции показать
  const [reacted, setReacted] = useState<FeedEntry | null>(null)
  const [picture, setPicture] = useState<{ entry: FeedEntry; url: string } | null>(null)
  // Рисуют: base — на чём, over — вложение, вместо которого встанет нарисованное
  const [drawing, setDrawing] = useState<{ base: DrawBase; over: AttachDraft | null } | null>(null)
  // Нажали на стикер: показан весь его набор
  const [sticker, setSticker] = useState<FeedEntry | null>(null)
  // Он же, если это стикер из встроенного набора
  const builtIn = sticker === null ? null : stickerOf(sticker.text)
  // Который раз положили сообщение в «Сохранённые»: об этом полоска над полем ввода. 0 — её нет
  const [kept, setKept] = useState(0)
  const closeKept = useCallback(() => setKept(0), [])
  // Вопрос «Удалить группу?»: нас в ней больше нет
  const [erasing, setErasing] = useState(false)
  const list = useRef<FlatList<FeedRow>>(null)
  const input = useRef<EmojiFieldHandle>(null)
  const panel = usePickPanel(input)
  // Под панелью смайликов кнопки Android видны всегда: клавиатуры под ней нет или вот-вот не будет
  const floor = useBottomInset(panel.shown)
  const bottom = useRef(true)
  const [away, setAway] = useState(false)

  const revoked = profile !== null && profile.revoked !== null
  const canWrite = canWriteIn(chat, revoked)
  const saved = isSaved(chat)
  const { group } = chat
  // Карточки «Сохранённых»: экран правки и код-пароль, который открывает пароли
  const cards = useCardEditor(chat.id, setError)
  const changeCard = useRef(cards.change)
  changeCard.current = cards.change
  const editCard = useCallback((entry: FeedEntry) => changeCard.current(entry), [])
  // Поверх чата открыт экран карточки или кода: чата под ним не видно
  const covered = cards.card !== null || cards.gate.asking !== null

  const feed = useFeed(chat.id, setError)
  // Список перевёрнут: первым идёт последнее сообщение, и лента сама стоит внизу
  const rows = useMemo(() => layoutFeed(feed.entries).reverse(), [feed.entries])
  const { seek, stop, flash, looked, onScreen, feed: seeking } = useSeekMessage(list, rows)
  // Сообщения, которые звали человека, пока чат был закрыт, и остались выше видимого
  const missed = useMissedCalls(chat.calls, looked, onScreen)
  const toBottom = () => {
    stop()
    list.current?.scrollToOffset({ offset: 0, animated: false })
  }

  const attach = useAttachDraft(setError)
  const message = useSendMessage({ chatId: chat.id, attachments: attach.drafts, setAttachments: attach.setDrafts, onStart: toBottom, onSent: feed.reload, onError: setError })
  const voice = useVoiceRecorder({
    chatId: chat.id,
    replyTo: () => (message.target?.kind === 'reply' ? message.target.entry.pos : null),
    onStart: () => {
      Keyboard.dismiss()
      stopVoice()
    },
    onSent: async () => {
      toBottom()
      if (message.target?.kind === 'reply') message.cancel()
      await feed.reload()
    },
    onError: setError
  })
  // Вышли из чата — голосовое замолкает
  useEffect(() => stopVoice, [])
  const toggle = useToggleReaction(chat.id, setError)

  // Прочитано — когда чат на экране, лента внизу и человек в Kot
  const last = feed.entries.length > 0 ? feed.entries[feed.entries.length - 1].pos : null
  const seen = useRef<number | null>(null)
  const markSeen = useCallback(() => {
    if (last === null || !bottom.current || AppState.currentState !== 'active' || (seen.current !== null && seen.current >= last)) return
    seen.current = last
    markFeedSeen(chat.id, last).catch(() => {})
  }, [chat.id, last])
  // Новое пришло, пока лента внизу: она едет к нему. В дороге до низа далеко, но читать раннее человек не уходил.
  // Без этого второе из пришедших подряд сообщений ленту бы остановило. Время — по performance.now(): обычные часы
  // могут перевести назад, и лента не дала бы читать раннее
  const chase = useRef(0)
  useLayoutEffect(() => {
    if (bottom.current) chase.current = performance.now() + CHASE
  }, [last])
  // Плавную прокрутку обрывает сдвиг, которым список удерживает место при вставке. Если после неё лента больше не росла,
  // она так и стояла бы выше последнего, а Kot считал бы, что оно на экране. Поэтому доводим её до низа ещё раз
  useEffect(() => {
    if (performance.now() >= chase.current) return // читают раннее: новое ленту не трогает
    const timer = setInterval(() => {
      if (chase.current !== 0) list.current?.scrollToOffset({ offset: 0, animated: false })
      if (performance.now() >= chase.current) clearInterval(timer)
    }, CHASE_CHECK)
    return () => clearInterval(timer)
  }, [last])

  useEffect(() => {
    markSeen()
    const sub = AppState.addEventListener('change', markSeen)
    return () => sub.remove()
  }, [markSeen])

  const nameOf = useCallback(
    (address: string) => {
      if (chat.group === null) return address === chat.peer ? chatTitle(chat) : t('Вы')
      const person = personOf(chat.group.people, address)
      return person === null ? shortAddress(address) : person.me ? t('Вы') : personName(person)
    },
    [chat]
  )
  const authorOf = (entry: FeedEntry): Person | null =>
    entry.author === null || entry.mine || group === null ? null : (personOf(group.people, entry.author) ?? { address: entry.author, name: '', contactName: '' })

  // Показать сообщение: подгрузить раннее, прокрутить к нему и подсветить
  const [target, setTarget] = useState<number | null>(null)
  const reveal = feed.reveal
  const show = useCallback(
    async (pos: number) => {
      if (await reveal(pos)) setTarget(pos)
      else setError(t('Этого сообщения в ленте уже нет'))
    },
    [reveal]
  )
  useEffect(() => {
    if (target === null) return
    const index = rows.findIndex(({ entry }) => entry.pos === target)
    if (index === -1) return
    chase.current = 0
    bottom.current = false
    seek(target)
    setTarget(null)
  }, [target, rows, seek])
  useEffect(() => {
    if (jump !== null) void show(jump)
    // Только когда просят: show новая при каждом чтении ленты
  }, [jump, asked])

  const search = useChatSearch(chat.id, show, setError)
  const startSearch = () => {
    panel.close()
    search.start()
  }
  const foundIn = useFound(search.found, search.current)

  const quote = useCallback(
    (entry: FeedEntry) => {
      if (entry.reply === null) return
      locateMessage(chat.id, entry.reply.id).then(
        (pos) => (pos === null ? setError(t('Этого сообщения в ленте нет: его убрали или оно ещё не пришло')) : show(pos)),
        (err: Error) => setError(err.message)
      )
    },
    [chat.id, show]
  )
  const react = useCallback((entry: FeedEntry, cat: string, mine: boolean) => void toggle(entry.pos, cat, mine), [toggle])
  const openPicture = useCallback((entry: FeedEntry, url: string) => setPicture({ entry, url }), [])
  const focus = () => setTimeout(() => input.current?.focus(), 50)
  // Поделились сюда из другой программы: файлы встают к отправке, текст — в поле, после набранного
  useEffect(() => {
    if (given === null) return
    onTaken()
    if (message.target?.kind === 'edit') message.cancel()
    if (given.text !== '') message.setText((now) => (now.trim() === '' ? given.text : now.trimEnd() + '\n' + given.text))
    setError(given.cut ? t('Текст длиннее одного сообщения: взято его начало.') : null)
    void attach.take(given.tickets, given.left)
  }, [given])

  const closed = revoked || chat.state === 'revoked' ? t('Устройство отозвано') : group === null ? t('Писать можно будет после входа в чат') : (CLOSED[chat.state] ?? t('Нужно обновить Kot'))

  return (
    <View style={s.fill} testID="chat">
      <View style={[s.fill, covered && s.covered]} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        {search.open ? (
          <ChatSearchField search={search} />
        ) : (
          <Header
            onBack={onBack}
            middle={
              <Pressable testID="chat-header" accessibilityRole="button" accessibilityHint={t('Сведения')} disabled={saved || !chatKnown(chat)} onPress={onInfo} style={s.who}>
                <ChatAvatar chat={chat} size={40} />
                <View style={s.fill}>
                  <Text weight="bold" numberOfLines={1} maxFontSizeMultiplier={BAR_GROWTH}>
                    {chatTitle(chat)}
                  </Text>
                  <Text size="xs" tone="muted" numberOfLines={1} maxFontSizeMultiplier={BAR_GROWTH} testID="chat-status">
                    {chatStatus(chat)}
                  </Text>
                </View>
              </Pressable>
            }
          >
            {/* Пока идёт запись, поле ввода занято ею, а поиск встал бы на его место */}
            <IconButton name="Search" size={44} label={t('Поиск в этом чате')} testID="chat-find-open" disabled={voice.phase !== 'idle'} onPress={startSearch} />
            <CallButtons chat={chat} revoked={revoked} onError={setError} />
          </Header>
        )}
        <ReminderNotice />
        <GoingNotice chat={chat} onError={setError} />
        <KeyboardAvoidingView behavior="padding" enabled={!covered && !panel.shown} style={s.fill}>
          <Wallpaper>
            {chat.state === 'invited' && group !== null && <GroupInvite chat={chat} canAnswer={!revoked} />}
            {chat.state === 'ready' && group === null && !chat.peerJoined && <InviteNotice chat={chat} />}
            {canWrite && <KeyNotice chat={chat} />}
            <MissedCalls
              count={missed.left.length}
              onShow={() => {
                void show(missed.left[0])
                missed.next()
              }}
              onClose={missed.clear}
            />
            <Scene>
              <FlatList
                ref={list}
                inverted
                data={rows}
                testID="feed"
                keyExtractor={({ entry }) => String(entry.pos)}
                contentContainerStyle={s.feed}
                keyboardShouldPersistTaps="handled"
                // Пока читают раннее, новое снизу ленту не сдвигает
                maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: NEAR }}
                onContentSizeChange={() => {
                  if (performance.now() >= chase.current) return
                  chase.current = performance.now() + CHASE
                  list.current?.scrollToOffset({ offset: 0, animated: true })
                }}
                onScrollBeginDrag={() => {
                  chase.current = 0
                  stop()
                }}
                onScroll={({ nativeEvent }) => {
                  bottom.current = nativeEvent.contentOffset.y < NEAR || performance.now() < chase.current
                  setAway(!bottom.current)
                  if (bottom.current) markSeen()
                }}
                scrollEventThrottle={64}
                onEndReachedThreshold={1}
                onEndReached={() => feed.hasEarlier && feed.showEarlier()}
                {...seeking}
                renderItem={({ item: { entry, day, head, tail } }) => (
                  <View>
                    {day !== null && <Pill>{day}</Pill>}
                    {entry.event !== null ? (
                      <Pill>{eventText(entry.event, entry.author, group === null ? [] : group.people)}</Pill>
                    ) : (
                      <MessageBubble entry={entry} chatId={chat.id} head={head} tail={tail} author={authorOf(entry)} nameOf={nameOf} flash={flash === entry.pos} found={foundIn(entry.pos)} ticked={!saved} onMenu={setMenu} onQuote={quote} onReact={react} onReactors={group === null || saved ? undefined : setReacted} onOpenPicture={openPicture} onSticker={setSticker} ensure={cards.gate.ensure} onCard={canWrite ? editCard : undefined} />
                    )}
                  </View>
                )}
              />
              {rows.length === 0 && (
                <View style={s.empty} pointerEvents="none">
                  <Pill>{saved ? t('Пишите сюда заметки самому себе.') : chat.state === 'invited' ? t('Переписка появится, когда вступите.') : t('Сообщений пока нет.')}</Pill>
                </View>
              )}
              <View style={s.low} pointerEvents="box-none">
                {away && (
                  <View style={[s.down, { backgroundColor: c.bg }]}>
                    <IconButton name="ChevronDown" label={t('К последним сообщениям')} onPress={toBottom} />
                  </View>
                )}
                {kept > 0 && <KeptNotice key={kept} onOpen={() => void openSaved().then(({ id }) => navigate('Chat', { id }), (err: Error) => setError(err.message))} onClose={closeKept} />}
              </View>
            </Scene>
          </Wallpaper>
          <View style={{ backgroundColor: c.bg, paddingBottom: floor }}>
            {error !== null && (
              <Pressable onPress={() => setError(null)} style={s.error}>
                <ErrorText testID="chat-error">{error}</ErrorText>
              </Pressable>
            )}
            {search.open ? (
              <ChatSearchSteps search={search} />
            ) : canWrite ? (
              <Composer message={message} attach={attach} voice={voice} input={input} panel={panel} nameOf={nameOf} people={group === null || saved ? null : group.people} placeholder={saved ? t('Заметка себе…') : t('Сообщение')} onDraw={(draft) => setDrawing({ base: draft === null ? {} : { ticket: ticketOf(draft) }, over: draft })} onCard={saved ? cards.create : undefined} onError={setError} />
            ) : (
              <View style={s.closed}>
                <Text tone="muted" style={s.middle}>
                  {closed}
                </Text>
                {canEraseIn(chat) && (
                  <Button variant="soft" testID="left-erase" onPress={() => setErasing(true)}>
                    {t('Удалить группу…')}
                  </Button>
                )}
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </View>

      {menu !== null && (
        <MessageMenu
          entry={menu}
          canWrite={canWrite}
          people={group === null || saved ? null : group.people}
          saved={saved}
          nameOf={nameOf}
          onReact={(cat, mine) => react(menu, cat, mine)}
          onReply={() => {
            message.replyTo(menu)
            focus()
          }}
          onEdit={() => {
            if (menu.card !== null) return cards.change(menu)
            message.edit(menu)
            focus()
          }}
          onDraw={message.target?.kind === 'edit' ? undefined : () => void pictureFile(chat.id, menu).then((path) => setDrawing({ base: { path }, over: null }), (err: Error) => setError(err.message))}
          onRemove={(scope) => void removeMessage(chat.id, menu.pos, scope).catch((err: Error) => setError(err.message))}
          onKept={() => setKept((count) => count + 1)}
          onError={setError}
          chatId={chat.id}
          onClose={() => setMenu(null)}
        />
      )}
      {reacted !== null && group !== null && <ReactorsSheet entry={reacted} people={group.people} nameOf={nameOf} onClose={() => setReacted(null)} />}
      {builtIn !== null && (
        <StickerSetSheet
          sticker={builtIn}
          onPick={
            canWrite
              ? (one) => {
                  setSticker(null)
                  void message.sendSticker(one)
                }
              : null
          }
          onClose={() => setSticker(null)}
        />
      )}
      {sticker !== null && builtIn === null && (
        <OwnStickerSheet
          chatId={chat.id}
          entry={sticker}
          canAdd={!revoked}
          onPick={
            canWrite
              ? (one) => {
                  setSticker(null)
                  void message.sendOwn('stickers', one)
                }
              : null
          }
          onError={setError}
          onClose={() => setSticker(null)}
        />
      )}
      {erasing && <EraseSheet chat={chat} onErased={onBack} onClose={() => setErasing(false)} />}
      {picture !== null && <PictureView chatId={chat.id} entry={picture.entry} url={picture.url} onClose={() => setPicture(null)} />}
      {drawing !== null && (
        <DrawScreen
          base={drawing.base}
          onDone={(ticket) => {
            setDrawing(null)
            void attach.draw(ticket, drawing.over)
          }}
          onClose={() => setDrawing(null)}
        />
      )}
      {cards.card !== null && (
        <CardScreen
          edit={cards.card.edit}
          covered={cards.gate.asking !== null}
          onClose={cards.close}
          onSave={(draft) => {
            if (cards.card?.pos === null) toBottom()
            return cards.save(draft)
          }}
        />
      )}
      <SecretGateScreen gate={cards.gate} />
    </View>
  )
}

// Вас зовут в группу. Без согласия в неё никто не попадает: участники видят адреса друг друга
function GroupInvite({ chat, canAnswer }: { chat: ChatInfo; canAnswer: boolean }) {
  const { busy, error, run } = useAction()
  const group = chat.group!
  return (
    <Notice tone="accent" testID="group-invite">
      <Text weight="bold">
        {group.by === null ? t('Вас зовут в группу «{title}»', { title: group.title }) : t('{name} зовёт вас в группу «{title}»', { name: personName(group.by), title: group.title })}
      </Text>
      <Text size="s" tone="muted">
        {t('Если вступите, все участники увидят ваш адрес Kot и имя, а их устройства смогут узнать сетевой адрес вашего. Вы увидите всю переписку группы, и прежнюю тоже. Выйти можно в любую минуту.')}
      </Text>
      <Row>
        <Button testID="group-invite-yes" disabled={busy || !canAnswer} onPress={() => run(() => answerInvite(chat.id, true))}>
          {t('Вступить')}
        </Button>
        <Button variant="soft" testID="group-invite-no" disabled={busy || !canAnswer} onPress={() => run(() => answerInvite(chat.id, false))}>
          {t('Отказаться')}
        </Button>
      </Row>
      {error !== null && <ErrorText>{error}</ErrorText>}
    </Notice>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  covered: COVERED,
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 10 },
  feed: { paddingVertical: 8, flexGrow: 1 },
  empty: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  low: { position: 'absolute', left: 12, right: 12, bottom: 12, gap: 8 },
  down: { alignSelf: 'flex-end', borderRadius: 24, elevation: 4 },
  error: { paddingHorizontal: 14, paddingTop: 8 },
  closed: { alignItems: 'center', gap: 10, padding: 16 },
  middle: { textAlign: 'center' }
})
