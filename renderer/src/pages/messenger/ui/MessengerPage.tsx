import { useCallback, useEffect, useState } from 'react'
import { CallOffer, CallPanel, CallStage } from '@/widgets/call'
import { ChatView } from '@/widgets/chat'
import { MainMenu } from '@/widgets/main-menu'
import { SettingsDialog, type SettingsSection } from '@/widgets/settings'
import { Sidebar } from '@/widgets/sidebar'
import { useUpdate } from '@/features/apply-update'
import { GatherDialog, hasVideo, RoomCallDialog, ScreenPicker, useCallSession } from '@/features/call'
import { type ChatAction } from '@/features/chat-actions'
import { CreateChatDialog } from '@/features/create-chat'
import { CreateGroupDialog } from '@/features/create-group'
import { AvatarDialog } from '@/features/edit-profile'
import { JoinChatDialog } from '@/features/join-chat'
import { ReminderNotice, useReminders } from '@/features/saved-notes'
import { useTheme } from '@/features/switch-theme'
import { InviteToKotDialog } from '@/features/welcome-guests'
import { isSaved, type ChatInfo } from '@/entities/chat'
import { openSaved } from '@/entities/message'
import { silentDevices } from '@/entities/device'
import { RevokedNotice } from '@/entities/viewer'
import { onCoreEvent, type AppInfo } from '@/shared/api'
import { Banner, cx, Notice, Wallpaper } from '@/shared/ui'
import { useLock } from '../model/useLock'
import { useMessageSound } from '../model/useMessageSound'
import { useMessenger } from '../model/useMessenger'
import { EmptyChat } from './EmptyChat'
import s from './MessengerPage.module.css'

// Окна поверх приложения, которые открываются из меню
type DialogName = 'new' | 'group' | 'join' | 'invite' | 'gather' | 'add' | 'room' | 'screen' | 'settings' | null

// Основное окно: слева список чатов, справа открытый чат. Меню, диалоги и звонок открываются поверх
export function MessengerPage({ info }: { info: AppInfo }) {
  const { profile, chats, tabs, devices, peers, fatal, reloadChats } = useMessenger()
  const { choice: theme, choose: chooseTheme } = useTheme()
  const { state: call, session } = useCallSession()
  const lock = useLock()
  const update = useUpdate()
  const reminders = useReminders()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [avatarFile, setAvatarFile] = useState<File | null>(null) // новая аватарка, выбранная из меню
  const [dialog, setDialog] = useState<DialogName>(null)
  // С какого раздела открыть настройки
  const [section, setSection] = useState<SettingsSection>('profile')
  // Переход к найденному поиском сообщению: в каком чате и к какому месту ленты
  const [jump, setJump] = useState<{ chatId: string; pos: number; n: number } | null>(null)
  // Просьба из меню чата в списке: открытый чат выполнит её сам и уберёт (onAsked)
  const [ask, setAsk] = useState<{ chatId: string; action: ChatAction; n: number } | null>(null)

  // Открыть чат после создания или входа: список мог ещё не обновиться
  const openChat = useCallback(
    async (id: string) => {
      await reloadChats()
      setActiveId(id)
    },
    [reloadChats]
  )

  // «Сохранённые»: есть ли уже этот чат, знает ядро — если нет, заведёт
  const [savedError, setSavedError] = useState<string | null>(null)
  const openSavedChat = () => {
    session.collapse()
    setSavedError(null)
    openSaved().then(
      ({ id }) => openChat(id),
      (err: Error) => setSavedError(err.message)
    )
  }
  useEffect(() => {
    if (savedError === null) return
    const timer = window.setTimeout(() => setSavedError(null), 6000)
    return () => window.clearTimeout(timer)
  }, [savedError])

  // Открыть чат на этом месте ленты: нашли поиском или нажали на напоминание
  const openAt = useCallback((chatId: string, pos: number) => {
    setActiveId(chatId)
    setJump((last) => ({ chatId, pos, n: last === null ? 1 : last.n + 1 }))
  }, [])
  // Нажали на уведомление Windows: о напоминании или о сообщении. Чат из уведомления — тот же, что открыт или открывали
  useEffect(
    () =>
      onCoreEvent((message) => {
        if (message.event === 'remind') openAt(message.data.id, message.data.pos)
        else if (message.event === 'open') setActiveId(message.data.chat)
      }),
    [openAt]
  )

  const closeMenu = useCallback(() => setMenu(false), [])
  const closeDialog = useCallback(() => setDialog(null), [])
  // Пункт меню: меню закрывается, открывается окно
  const open = (name: DialogName) => {
    setMenu(false)
    setDialog(name)
  }
  const openSettings = (first: SettingsSection) => {
    setSection(first)
    open('settings')
  }

  // Открытый чат мог оказаться тем же, что и другой: ядро свело их, и остался второй
  const active = chats.find((chat) => chat.id === activeId || (activeId !== null && chat.formerly.includes(activeId))) ?? null
  // Свои устройства, которые давно молчат и ещё не отозваны: о них напоминаем
  const silent = silentDevices(devices)
  const revoked = profile !== null && profile.revoked !== null
  // Начать ещё не с кем: чаты прочитаны (вместе с вкладками), а их нет. Подключённое устройство своих чатов ещё ждёт
  const ready = tabs !== null && profile !== null
  const fresh = ready && profile.accountReady && !revoked && chats.every(isSaved)
  // Чат, в котором звонят. Он может быть и не открыт
  const callChat = chats.find((chat) => chat.id === call.chatId) ?? null
  const calling = call.opening || (call.call !== null && call.call.stage !== 'ended')
  // Групповой звонок, который собираем мы: своего чата у него нет
  const hosting = call.hosting || (call.call !== null && call.call.group !== null && call.call.group.host)
  // Видео звонка стоит на месте переписки. Сама она остаётся под ним: набранное и место в ленте не теряются
  const covered = (callChat !== null || hosting) && call.wide && hasVideo(call)
  // Добавлять людей можно в свой групповой и в разговор вдвоём, который уже начался
  const running = call.call !== null && call.call.stage !== 'ended'
  const canAdd = running && (hosting || (call.call!.group === null && call.call!.stage === 'active'))
  // Показать экран можно в идущем разговоре, если собеседник (в группе — тот, кто держит звонок) умеет видео
  const canShow = running && call.call!.stage === 'active' && call.canVideo === true
  const present = !running
    ? []
    : call.call!.group === null
      ? [call.chatId!]
      : call.call!.group.members.flatMap(({ chatId, stage }) => (chatId !== null && stage !== 'ended' ? [chatId] : []))
  // Звонок из группы: людей в него зовут из этой группы, по адресам
  const roomCall = running && call.call!.group !== null && call.call!.group.room
  const roomPresent = roomCall ? call.call!.group!.members.flatMap(({ address, stage }) => (address !== null && stage !== 'ended' ? [address] : [])) : []
  const offerChat = call.offer === null ? null : (chats.find(({ id }) => id === call.offer!.chatId) ?? null)
  const going = active === null || calling ? undefined : call.going.find(({ chatId }) => chatId === active.id)

  useMessageSound(chats, active === null ? null : active.id, covered, profile !== null && profile.state === 'dnd')

  // Пока выбирали, кого позвать или что показать, звонок кончился или начался другой: выбирать больше не для чего
  useEffect(() => {
    setDialog((name) => ((name === 'add' && !canAdd) || (name === 'screen' && !canShow) || ((name === 'gather' || name === 'room') && calling) ? null : name))
  }, [canAdd, canShow, calling])

  // Трубка в шапке. В группе: если звонок в ней уже идёт, входим в него, иначе выбираем, кого позвать
  const callIn = (chat: ChatInfo, video: boolean) => {
    if (chat.group === null) session.start(chat.id, video)
    else if (going !== undefined) session.join(going)
    else open('room')
  }

  return (
    <div className={s.root} data-testid="app" data-revoked={profile === null ? 'none' : (profile.revoked ?? 'none')}>
      <Sidebar
        profile={profile}
        chats={chats}
        tabs={tabs}
        activeId={active === null ? null : active.id}
        silent={revoked ? [] : silent}
        update={update}
        revoked={revoked}
        calling={calling}
        // Открыли чат — значит, хотят читать: видео уходит на плашку
        onSelect={(id) => {
          session.collapse()
          setActiveId(id)
        }}
        onChatAction={(id, action) => {
          session.collapse()
          setActiveId(id)
          setAsk((last) => ({ chatId: id, action, n: last === null ? 1 : last.n + 1 }))
        }}
        onOpenMessage={(chatId, pos) => {
          session.collapse()
          openAt(chatId, pos)
        }}
        onSaved={openSavedChat}
        onGuest={(id) => {
          session.collapse()
          openChat(id)
        }}
        onMenu={() => setMenu(true)}
        onNew={() => open('new')}
        onDevices={() => openSettings('devices')}
        onLock={lock.enabled ? lock.lock : null}
      />

      {/* Правая часть стоит на обоях: они видны и под лентой, и когда чат не выбран */}
      <Wallpaper as="main" className={s.main}>
        <div className={cx(s.content, covered && s.covered)}>
          {fatal !== null && <Banner data-testid="fatal">{fatal}</Banner>}
          {profile !== null && <RevokedNotice profile={profile} />}
          {lock.notice !== null && (
            <Notice tone="warning" data-testid="lock-notice">
              {lock.notice}
            </Notice>
          )}
          {savedError !== null && (
            <Notice tone="warning" data-testid="saved-error">
              {savedError}
            </Notice>
          )}
          <ReminderNotice
            due={reminders}
            onOpen={({ id, pos }) => {
              session.collapse()
              openAt(id, pos)
            }}
          />
          {active !== null ? (
            <ChatView
              key={active.id}
              chat={active}
              chats={chats}
              revoked={revoked}
              calling={calling}
              covered={covered}
              onCall={(video) => callIn(active, video)}
              onJoin={going === undefined ? null : () => session.join(going)}
              jump={jump !== null && jump.chatId === active.id ? jump : null}
              ask={ask !== null && ask.chatId === active.id ? ask : null}
              onAsked={() => setAsk(null)}
              onSaved={openSavedChat}
            />
          ) : (
            <EmptyChat first={fresh} ready={ready} address={profile === null ? '' : profile.address} covered={covered} onJoin={() => open('join')} onInvite={() => open('invite')} />
          )}
        </div>
        {covered && (
          <CallStage chat={callChat} chats={chats} state={call} session={session} onAdd={() => open('add')} onScreen={() => open('screen')} />
        )}
      </Wallpaper>

      {(callChat !== null || hosting) && !covered && (
        <CallPanel
          chat={callChat}
          chats={chats}
          state={call}
          session={session}
          behind={dialog === 'add' || dialog === 'screen'}
          onAdd={() => open('add')}
          onScreen={() => open('screen')}
        />
      )}
      {call.offer !== null && offerChat !== null && <CallOffer chat={offerChat} offer={call.offer} session={session} />}

      {menu && (
        <MainMenu
          instance={info.name}
          version={info.version}
          update={update.info}
          profile={profile}
          peers={peers}
          attention={silent.length > 0 && !revoked}
          revoked={revoked}
          theme={theme}
          onTheme={chooseTheme}
          onClose={closeMenu}
          onNew={() => open('new')}
          onNewGroup={() => open('group')}
          onJoin={() => open('join')}
          onInvite={() => open('invite')}
          onGather={revoked || calling ? null : () => open('gather')}
          onSettings={() => openSettings(silent.length > 0 && !revoked ? 'devices' : 'profile')}
          onAvatar={(file) => {
            closeMenu()
            setAvatarFile(file)
          }}
        />
      )}
      {avatarFile !== null && <AvatarDialog file={avatarFile} onClose={() => setAvatarFile(null)} />}

      {dialog === 'new' && <CreateChatDialog onClose={closeDialog} onCreated={openChat} />}
      {dialog === 'group' && (
        <CreateGroupDialog
          chats={chats}
          onClose={closeDialog}
          onCreated={(id) => {
            setDialog(null)
            openChat(id)
          }}
        />
      )}
      {dialog === 'join' && (
        <JoinChatDialog
          onClose={closeDialog}
          onJoined={(id) => {
            setDialog(null)
            openChat(id)
          }}
        />
      )}
      {dialog === 'invite' && <InviteToKotDialog onClose={closeDialog} />}
      {dialog === 'room' && active !== null && active.group !== null && (
        <RoomCallDialog chat={active} present={[]} adding={false} onCall={(people) => session.startRoom(active.id, people)} onClose={closeDialog} />
      )}
      {dialog === 'add' && roomCall && callChat !== null && (
        <RoomCallDialog chat={callChat} present={roomPresent} adding onCall={(people) => session.startRoom(callChat.id, people)} onClose={closeDialog} />
      )}
      {(dialog === 'gather' || (dialog === 'add' && !roomCall)) && (
        <GatherDialog
          chats={chats}
          present={present}
          adding={dialog === 'add'}
          onGather={session.gather}
          onClose={closeDialog}
        />
      )}
      {dialog === 'screen' && <ScreenPicker onPick={session.showScreen} onClose={closeDialog} />}
      {dialog === 'settings' && (
        <SettingsDialog
          section={section}
          profile={profile}
          devices={devices}
          attention={silent.length > 0 && !revoked}
          lock={lock.settings}
          onLock={lock.setSettings}
          theme={theme}
          onTheme={chooseTheme}
          update={update}
          version={info.version}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}
