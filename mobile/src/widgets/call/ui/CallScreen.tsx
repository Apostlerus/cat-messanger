import { useEffect, useState, type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StatusBar, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { callStatus, memberLooks, shownTitle, useNow } from '@/widgets/call'
import { type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { GatherSheet, RoomCallSheet } from '~/features/call'
import { dismissTalk, gatherTalk, joinTalk, roomTalk, useCall, type PhoneCall } from '~/entities/call'
import { ChatAvatar } from '~/entities/chat'
import { useKot } from '~/entities/messenger'
import { CallVideo, keepScreen } from '~/shared/native'
import { Avatar, Button, ErrorText, IconButton, Sheet, Text, useColors } from '~/shared/ui'
import { callChat, callTitle, namesake } from '../lib/title'
import { CallControls } from './CallControls'
import { CallMembers } from './CallMembers'
import { MemberAvatar } from './MemberAvatar'

// Звонок во весь экран. «Назад» его сворачивает: разговор идёт дальше, а над остальными экранами стоит полоса (CallTop)
export function CallScreen() {
  const { state, open, setOpen } = useCall()
  const { chats } = useKot()
  if (state === null || !open) return null
  return <Shown state={state} chats={chats} onHide={() => setOpen(false)} />
}

function Shown({ state, chats, onHide }: { state: PhoneCall; chats: ChatInfo[]; onHide: () => void }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const now = useNow(state.since)
  const [sheet, setSheet] = useState<'add' | 'members' | null>(null)
  const { call, opening, error, camera, picture, pictureScreen, canVideo } = state
  const stage = call === null ? (opening ? 'opening' : 'refused') : call.stage
  const over = stage === 'ended' || stage === 'refused'
  const group = call === null ? null : call.group
  const named = namesake(state, chats)
  const video = !over && (picture || camera.on)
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
  return (
    <Modal statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={leave}>
      {/* На тёмном фоне видео часы и значки Android должны быть светлыми */}
      {video && <StatusBar barStyle="light-content" />}
      <View testID="call-screen" style={[s.fill, { backgroundColor: video ? c.stage : c.bg }]}>
        {!over && picture && <CallVideo which="remote" whole={pictureScreen} style={StyleSheet.absoluteFill} testID="call-picture" />}
        {!over && camera.on && <CallVideo which="own" mirror={camera.front} style={picture ? [s.own, { top: insets.top + 64 }] : StyleSheet.absoluteFill} testID="call-own" />}

        <View style={[s.top, { paddingTop: insets.top + 4 }, video && { backgroundColor: c.scrim }]}>
          <IconButton name={over ? 'Close' : 'ChevronDown'} label={over ? t('Закрыть') : t('Свернуть звонок')} color={video ? c.onDark : c.text} testID={over ? 'call-close' : 'call-hide'} onPress={leave} />
          <View style={s.fill}>
            {video && (
              <>
                <Text weight="bold" tone="onDark" numberOfLines={1} testID="call-title">
                  {callTitle(state, chats)}
                </Text>
                <Text size="s" tone="onDark" testID="call-status">
                  {callStatus(state, now)}
                </Text>
              </>
            )}
          </View>
          {canAdd && <IconButton name="AddPerson" label={t('Добавить людей')} color={video ? c.onDark : c.text} testID="call-add" onPress={() => setSheet('add')} />}
        </View>

        {video ? (
          <View style={s.fill} pointerEvents="none" />
        ) : (
          <ScrollView contentContainerStyle={s.middle}>
            {named !== null ? <ChatAvatar chat={named} size={group === null ? 128 : 88} /> : <Avatar seed={null} name={t('Групповой звонок')} icon="Group" size={88} />}
            <Text size="3xl" weight="bold" style={s.center} testID="call-title">
              {callTitle(state, chats)}
            </Text>
            <Text tone="muted" style={s.center} testID="call-status">
              {callStatus(state, now)}
            </Text>
            <View style={s.members}>
              <CallMembers state={state} chats={chats} />
            </View>
          </ScrollView>
        )}

        <View style={[s.bottom, { paddingBottom: insets.bottom + 20 }, video && { backgroundColor: c.scrim }]}>
          {error !== null && (
            <Note video={video}>
              <ErrorText testID="call-error">{error}</ErrorText>
            </Note>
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
          {!over && <CallControls state={state} onVideo={video} />}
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
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingBottom: 6, minHeight: 56 },
  middle: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 8 },
  center: { textAlign: 'center' },
  members: { alignSelf: 'stretch', maxWidth: 480, marginTop: 12 },
  own: { position: 'absolute', right: 12, width: 104, height: 150 },
  bottom: { paddingTop: 14, paddingHorizontal: 12, gap: 12 },
  note: { padding: 10, borderRadius: 10 },
  faces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, marginBottom: 4 }
})
