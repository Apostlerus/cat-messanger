import { useCallback, useState } from 'react'
import { CallPanel, CallStage } from '@/widgets/call'
import { ChatView } from '@/widgets/chat'
import { DevicesDialog } from '@/widgets/devices'
import { MainMenu } from '@/widgets/main-menu'
import { Sidebar } from '@/widgets/sidebar'
import { useUpdate } from '@/features/apply-update'
import { hasVideo, useCallSession } from '@/features/call'
import { CreateChatDialog } from '@/features/create-chat'
import { JoinChatDialog } from '@/features/join-chat'
import { PasscodeDialog } from '@/features/manage-passcode'
import { RenameSelfDialog } from '@/features/rename-self'
import { useTheme } from '@/features/switch-theme'
import { silentDevices } from '@/entities/device'
import { RevokedNotice } from '@/entities/viewer'
import { type AppInfo } from '@/shared/api'
import { Banner, cx, Notice, Pill, Wallpaper } from '@/shared/ui'
import { useLock } from '../model/useLock'
import { useMessenger } from '../model/useMessenger'
import s from './MessengerPage.module.css'

// Окна поверх приложения, которые открываются из меню
type DialogName = 'new' | 'join' | 'devices' | 'name' | 'passcode' | null

// Основное окно: слева список чатов, справа открытый чат. Меню, диалоги и звонок открываются поверх
export function MessengerPage({ info }: { info: AppInfo }) {
  const { profile, chats, devices, peers, fatal, reloadChats } = useMessenger()
  const { theme, choose: chooseTheme } = useTheme()
  const { state: call, session } = useCallSession()
  const lock = useLock()
  const update = useUpdate()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [dialog, setDialog] = useState<DialogName>(null)

  // Открыть чат после создания или входа: список мог ещё не обновиться
  const openChat = useCallback(
    async (id: string) => {
      await reloadChats()
      setActiveId(id)
    },
    [reloadChats]
  )

  const closeMenu = useCallback(() => setMenu(false), [])
  const closeDialog = useCallback(() => setDialog(null), [])
  // Пункт меню: меню закрывается, открывается окно
  const open = (name: DialogName) => {
    setMenu(false)
    setDialog(name)
  }

  // Открытый чат мог оказаться тем же, что и другой: ядро свело их, и остался второй
  const active = chats.find((chat) => chat.id === activeId || (activeId !== null && chat.formerly.includes(activeId))) ?? null
  // Свои устройства, которые давно молчат и ещё не отозваны: о них напоминаем
  const silent = silentDevices(devices)
  const revoked = profile !== null && profile.revoked !== null
  // Чат, в котором звонят. Он может быть и не открыт
  const callChat = chats.find((chat) => chat.id === call.chatId) ?? null
  const calling = call.opening || (call.call !== null && call.call.stage !== 'ended')
  // Видео звонка стоит на месте переписки. Сама она остаётся под ним: набранное и место в ленте не теряются
  const covered = callChat !== null && call.wide && hasVideo(call)

  return (
    <div className={s.root} data-testid="app" data-revoked={profile === null ? 'none' : (profile.revoked ?? 'none')}>
      <Sidebar
        profile={profile}
        chats={chats}
        activeId={active === null ? null : active.id}
        silent={revoked ? [] : silent}
        update={update}
        // Открыли чат — значит, хотят читать: видео уходит на плашку
        onSelect={(id) => {
          session.collapse()
          setActiveId(id)
        }}
        onMenu={() => setMenu(true)}
        onDevices={() => open('devices')}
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
          {active !== null ? (
            <ChatView
              key={active.id}
              chat={active}
              revoked={revoked}
              calling={calling}
              covered={covered}
              onCall={(video) => session.start(active.id, video)}
            />
          ) : (
            <div className={s.empty} data-testid="empty">
              <Pill as="p">Выберите чат, чтобы начать переписку</Pill>
              <Pill as="p" weight="normal" className={s.hint}>
                Чтобы вам написали, передайте собеседнику свой адрес: он в меню слева вверху. Чтобы написать самому, возьмите
                адрес у него.
              </Pill>
            </div>
          )}
        </div>
        {covered && <CallStage chat={callChat} state={call} session={session} />}
      </Wallpaper>

      {callChat !== null && !covered && <CallPanel chat={callChat} state={call} session={session} />}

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
          onJoin={() => open('join')}
          onName={() => open('name')}
          onDevices={() => open('devices')}
          onPasscode={() => open('passcode')}
        />
      )}

      {dialog === 'new' && <CreateChatDialog onClose={closeDialog} onCreated={openChat} />}
      {dialog === 'join' && (
        <JoinChatDialog
          onClose={closeDialog}
          onJoined={(id) => {
            setDialog(null)
            openChat(id)
          }}
        />
      )}
      {dialog === 'name' && <RenameSelfDialog name={profile === null ? '' : profile.name} onClose={closeDialog} />}
      {dialog === 'devices' && <DevicesDialog list={devices} onClose={closeDialog} />}
      {dialog === 'passcode' && lock.settings !== null && (
        <PasscodeDialog settings={lock.settings} onSettings={lock.setSettings} onClose={closeDialog} />
      )}
    </div>
  )
}
