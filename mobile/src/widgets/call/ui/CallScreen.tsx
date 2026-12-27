import { useEffect, useState, type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { callStatus, memberLooks, shownTitle, useNow } from '@/widgets/call'
import { type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { GatherSheet, RoomCallSheet } from '~/features/call'
import { dismissTalk, gatherTalk, joinTalk, roomTalk, useCall, type PhoneCall } from '~/entities/call'
import { ChatAvatar } from '~/entities/chat'
import { useKot } from '~/entities/messenger'
import { CallVideo, keepScreen } from '~/shared/native'
import { Avatar, BAR_GROWTH, Button, ErrorText, IconButton, Sheet, Text, useColors } from '~/shared/ui'
import { callChat, callTitle, namesake } from '../lib/title'
import { CallControls } from './CallControls'
import { CallMembers, listedMembers } from './CallMembers'
import { MemberAvatar } from './MemberAvatar'

// Отступ нижней полосы с кнопками от края экрана
const EDGE = 12

// Звонок во весь экран. «Назад» его сворачивает: разговор идёт дальше, а над остальными экранами стоит полоса (CallTop).
// Телефон лежит на боку — по высоте места вдвое меньше: имя встаёт рядом с кружком, люди группы сбоку от них.
// Полосы поверх видео прячет и возвращает нажатие на само видео: на боку они закрывали бы половину чужого экрана
export function CallScreen() {
  const { state, open, setOpen } = useCall()
  const { chats } = useKot()
  if (state === null || !open) return null
  return <Shown state={state} chats={chats} onHide={() => setOpen(false)} />
}

function Shown({ state, chats, onHide }: { state: PhoneCall; chats: ChatInfo[]; onHide: () => void }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const wide = width > height
  const sides = (room: number) => ({ paddingLeft: insets.left + room, paddingRight: insets.right + room })
  const [sheet, setSheet] = useState<'add' | 'members' | null>(null)
  const { call, opening, error, camera, picture, pictureScreen, canVideo, muted, silent, since } = state
  const now = useNow(since)
  const stage = call === null ? (opening ? 'opening' : 'refused') : call.stage
  const over = stage === 'ended' || stage === 'refused'
  const group = call === null ? null : call.group
  const named = namesake(state, chats)
  const video = !over && (picture || camera.on)
  // Полосы спрятаны нажатием. Есть что сказать человеку — стоят в любом случае
  const [bare, setBare] = useState(false)
  const hushed = !over && silent && !muted
  const clear = bare && video && error === null && !hushed
  useEffect(() => {
    if (!video) setBare(false)
  }, [video])
  // Где кончается верхняя полоса: своя картинка стоит под ней, а высота полосы зависит от шрифта
  const [barEnd, setBarEnd] = useState(0)
  // Из этого звонка вышли или в него не успели, а он ещё идёт
  const back = stage === 'ended' && call !== null ? state.going.find((one) => one.call === call.id) : undefined

  // На видео смотрят, а экран не трогают: сам он не гаснет
  useEffect(() => {
    if (!video) return undefined
    void keepScreen(true)
    return () => void keepScreen(false)
  }, [video])

  // Добавлять людей можно в свой групповой и в разговор вдвоём, который уже начался
  const canAdd = !over && call !== null && (group === null ? stage === 'active' && call.canGroup : group.host)
  const room = group !== null && group.room ? callChat(state, chats) : null
  const present = group === null ? (state.chatId === null ? [] : [state.chatId]) : group.members.flatMap(({ chatId, stage }) => (chatId !== null && stage !== 'ended' ? [chatId] : []))
  const roomPresent = group === null ? [] : group.members.flatMap(({ address, stage }) => (address !== null && stage !== 'ended' ? [address] : []))
  // Пока выбирали, кого позвать, звонок кончился: выбирать больше не для чего
  useEffect(() => {
    if (!canAdd) setSheet((name) => (name === 'add' ? null : name))
  }, [canAdd])

  const leave = over ? () => void dismissTalk() : onHide
  const tone = video ? 'onDark' : 'normal'
  const listed = listedMembers(state).length > 0
  const who = (
    <>
      {named !== null ? <ChatAvatar chat={named} size={wide ? 72 : group === null ? 128 : 88} /> : <Avatar seed={null} name={t('Групповой звонок')} icon="Group" size={wide ? 72 : 88} />}
      <View style={wide ? s.names : s.namesTall}>
        <Text size="3xl" weight="bold" maxFontSizeMultiplier={BAR_GROWTH} style={!wide && s.center} testID="call-title">
          {callTitle(state, chats)}
        </Text>
        <Text tone="muted" style={!wide && s.center} testID="call-status">
          {callStatus(state, now)}
        </Text>
      </View>
    </>
  )
  return (
    <Modal statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={leave}>
      {/* На тёмном фоне видео часы и значки Android должны быть светлыми */}
      {video && <StatusBar barStyle="light-content" />}
      <View testID="call-screen" style={[s.fill, { backgroundColor: video ? c.stage : c.bg }]}>
        {!over && picture && <CallVideo which="remote" whole={pictureScreen} style={StyleSheet.absoluteFill} testID="call-picture" />}
        {!over && camera.on && <CallVideo which="own" mirror={camera.front} style={picture ? [s.own, wide ? s.ownWide : s.ownTall, { top: clear ? insets.top + 12 : barEnd + 6, right: insets.right + 12 }] : StyleSheet.absoluteFill} testID="call-own" />}
        {video && <Pressable accessibilityRole="button" accessibilityLabel={clear ? t('Показать кнопки') : t('Спрятать кнопки')} testID="call-bars" onPress={() => setBare(!clear)} style={StyleSheet.absoluteFill} />}

        {!clear && (
          <View style={[s.top, sides(6), { paddingTop: insets.top + 4 }, video && { backgroundColor: c.scrim }]} onLayout={({ nativeEvent }) => setBarEnd(nativeEvent.layout.height)}>
            <IconButton name={over ? 'Close' : 'ChevronDown'} label={over ? t('Закрыть') : t('Свернуть звонок')} color={video ? c.onDark : c.text} testID={over ? 'call-close' : 'call-hide'} onPress={leave} />
            <View style={s.fill}>
              {video && (
                <>
                  <Text weight="bold" tone="onDark" numberOfLines={1} maxFontSizeMultiplier={BAR_GROWTH} testID="call-title">
                    {callTitle(state, chats)}
                  </Text>
                  <Text size="s" tone="onDark" maxFontSizeMultiplier={BAR_GROWTH} testID="call-status">
                    {callStatus(state, now)}
                  </Text>
                </>
              )}
            </View>
            {canAdd && <IconButton name="AddPerson" label={t('Добавить людей')} color={video ? c.onDark : c.text} testID="call-add" onPress={() => setSheet('add')} />}
          </View>
        )}

        {video ? (
          <View style={s.fill} pointerEvents="none" />
        ) : (
          // key: повернули телефон — середина собирается заново. Иначе вёрстка помнит высоту списка людей и на боку берёт
          // её за ширину: столбцы делятся не поровну, и название рвётся посреди слова
          <ScrollView key={wide ? 'wide' : 'tall'} contentContainerStyle={[s.middle, sides(20), wide ? s.middleWide : s.middleTall]}>
            {wide ? <View style={[s.who, listed && s.half]}>{who}</View> : who}
            {listed && (
              <View style={wide ? s.half : s.members}>
                <CallMembers state={state} chats={chats} />
              </View>
            )}
          </ScrollView>
        )}

        {!clear && (
          <View style={[s.bottom, sides(EDGE), wide ? { paddingTop: 8, paddingBottom: insets.bottom + 8 } : { paddingBottom: insets.bottom + 20 }, video && { backgroundColor: c.scrim }]}>
            {error !== null && (
              <Note video={video}>
                <ErrorText testID="call-error">{error}</ErrorText>
              </Note>
            )}
            {hushed && (
              <Text size="s" tone={video ? tone : 'warning'} style={s.center} testID="call-mic-silent">
                {t('Микрофон молчит: вас не слышно')}
              </Text>
            )}
            {stage === 'active' && call !== null && call.video && canVideo === false && (
              <Text size="s" tone={video ? tone : 'muted'} style={s.center} testID="call-no-video">
                {group === null ? t('У собеседника старая версия Kot: видео она не умеет. Звонок остался голосовым') : t('У того, кто держит звонок, старая версия Kot: видео в группе она не умеет')}
              </Text>
            )}
            {video && picture && pictureScreen && group === null && (
              <Text size="s" tone={tone} style={s.center} testID="call-screen-note">
                {t('Собеседник показывает экран')}
              </Text>
            )}
            {/* Пока разговор не начался, о чужой камере ничего не известно */}
            {video && !picture && since !== null && canVideo !== false && (
              <Text size="s" tone={tone} style={s.center} testID="call-picture-off">
                {group === null ? t('Камера собеседника выключена') : t('Камеры остальных выключены')}
              </Text>
            )}
            {video && group !== null && (
              <Pressable testID="call-faces" accessibilityRole="button" accessibilityLabel={t('Кто в звонке')} onPress={() => setSheet('members')}>
                <Faces state={state} chats={chats} />
                {shownTitle(state, chats) !== '' && (
                  <Text size="s" tone="onDark" numberOfLines={1} style={s.center} testID="call-shown">
                    {t('На видео: {shownTitle}', { shownTitle: shownTitle(state, chats) })}
                  </Text>
                )}
              </Pressable>
            )}
            {!over && <CallControls state={state} onVideo={video} edge={EDGE} />}
            {over && back !== undefined && (
              <Button block testID="call-back" onPress={() => void joinTalk(back)}>
                {call !== null && call.reason === 'missed' ? t('Войти') : t('Вернуться')}
              </Button>
            )}
            {over && (
              <Button block variant="soft" testID="call-done" onPress={leave}>
                {t('Закрыть')}
              </Button>
            )}
          </View>
        )}
      </View>

      {sheet === 'members' && (
        <Sheet title={t('Кто в звонке')} testID="members-sheet" onClose={() => setSheet(null)}>
          <CallMembers state={state} chats={chats} />
        </Sheet>
      )}
      {sheet === 'add' && room !== null && <RoomCallSheet chat={room} present={roomPresent} adding onCall={(people) => roomTalk(room.id, people)} onClose={() => setSheet(null)} />}
      {sheet === 'add' && room === null && <GatherSheet chats={chats} present={present} adding onGather={gatherTalk} onClose={() => setSheet(null)} />}
    </Modal>
  )
}

const Note = ({ video, children }: { video: boolean; children: ReactNode }) => {
  const c = useColors()
  return <View style={[s.note, video && { backgroundColor: c.bg }]}>{children}</View>
}

// Те, кто сейчас в разговоре, рядом кружков поверх видео
function Faces({ state, chats }: { state: PhoneCall; chats: ChatInfo[] }) {
  const lookOf = memberLooks(state, chats)
  return (
    <View style={s.faces}>
      {state.call!.group!.members
        .filter(({ stage }) => stage === 'active')
        .map((member) => (
          <MemberAvatar key={member.n} member={member} look={lookOf(member)} size={36} active={state.voices.speaking.includes(member.n)} />
        ))}
    </View>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', paddingBottom: 6, minHeight: 56 },
  middle: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  middleTall: { paddingVertical: 20, gap: 8 },
  middleWide: { flexDirection: 'row', paddingVertical: 8, gap: 24 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  names: { flexShrink: 1, gap: 2 },
  namesTall: { alignSelf: 'stretch', gap: 8 },
  half: { flex: 1, maxWidth: 480 },
  center: { textAlign: 'center' },
  members: { alignSelf: 'stretch', maxWidth: 480, marginTop: 12 },
  own: { position: 'absolute' },
  ownTall: { width: 104, height: 150 },
  ownWide: { width: 150, height: 104 },
  bottom: { paddingTop: 14, gap: 12 },
  note: { padding: 10, borderRadius: 10 },
  faces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, marginBottom: 4 }
})
