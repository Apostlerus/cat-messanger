import { useEffect, useState } from 'react'
import { DefaultTheme, NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { fetchLock, fetchSetupState, type SetupState } from '@/entities/identity'
import { locateMessage } from '@/entities/message'
import { onCoreEvent } from '@/shared/api'
import { t } from '@/shared/lang'
import { CallScreen, CallTop } from '~/widgets/call'
import { CallProvider } from '~/entities/call'
import { MessengerProvider } from '~/entities/messenger'
import { useFestive } from '~/features/new-year'
import { ChatPage } from '~/pages/chat'
import { ChatInfoPage, GroupInvitePage } from '~/pages/chat-info'
import { ChatsPage } from '~/pages/chats'
import { GivePage } from '~/pages/give'
import { LockPage } from '~/pages/lock'
import { InviteToKotPage, JoinChatPage, NewChatPage, NewGroupPage } from '~/pages/new-chat'
import { BackgroundPage, DevicesPage, LookPage, NewsPage, PasscodePage, ProfilePage, SettingsPage, SoundsPage, UpdatePage } from '~/pages/settings'
import { SetupPage } from '~/pages/setup'
import { TabPage, TabsPage } from '~/pages/tabs'
import { askedToOpen, askNotices, hideRecents, isOnline, setOnline, takeGiven, toast } from '~/shared/native'
import { type Screens } from '~/shared/nav'
import { Pill, Sides, ThemeProvider, useColors, Wallpaper } from '~/shared/ui'

const Stack = createNativeStackNavigator<Screens>()
const navigation = createNavigationContainerRef<Screens>()

export function App() {
  const festive = useFestive()
  return (
    <SafeAreaProvider>
      <ThemeProvider festive={festive}>
        <Root />
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

// Сначала выясняем, есть ли на телефоне личность и не под замком ли она
function Root() {
  const [setup, setSetup] = useState<SetupState | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)

  useEffect(() => {
    const read = () => void fetchSetupState().then(setSetup, (err: Error) => setFatal(err.message))
    read()
    return onCoreEvent(({ event, data }) => {
      // Kot закрылся кодом: всё, что окно показывало, с него уходит
      if ((event as string) === 'locked') read()
      else if (event === 'fatal') setFatal(data.text)
    })
  }, [])

  // С кодом-паролем чат не должен быть виден и в списке недавних программ. Включают код в настройках (PasscodePage)
  useEffect(() => {
    if (setup !== null) void fetchLock().then((lock) => hideRecents(lock.enabled), () => {})
  }, [setup])

  if (setup === null) {
    return (
      <Wallpaper testID="starting" style={{ justifyContent: 'center' }}>
        <Pill>{fatal ?? t('Запуск…')}</Pill>
      </Wallpaper>
    )
  }
  if (setup.stage === 'locked') return <LockPage state={setup} onState={setSetup} />
  if (setup.stage !== 'ready') return <SetupPage state={setup} onState={setSetup} />
  return <Messenger />
}

// Нажали на уведомление: открыть его чат, а у напоминания — и само сообщение
async function openAsked() {
  const asked = askedToOpen()
  if (asked === null) return
  // Просьбы о чате: они стоят над списком чатов (core/notices.js)
  if (asked.id === 'guests') return void (navigation.isReady() && navigation.dispatch(StackActions.popToTop()))
  const pos = asked.msg === null ? null : await locateMessage(asked.id, asked.msg).catch(() => null)
  if (navigation.isReady()) navigation.navigate('Chat', { id: asked.id, pos: pos ?? undefined, asked: Date.now() })
}

// В другой программе нажали «Поделиться» и выбрали Kot: спросить, в какой чат
function openGiven() {
  if (!navigation.isReady()) return
  const given = takeGiven()
  if (given === null) return
  if (given.text === '' && given.tickets.length === 0) toast(t('В том, чем вы поделились, нет ни текста, ни файлов'))
  else navigation.navigate('Give', { given })
}

const openWanted = () => {
  void openAsked()
  openGiven()
}

function Messenger() {
  const c = useColors()

  useEffect(() => {
    // Личность есть — Kot остаётся на связи и с закрытым окном, пока это не выключили в настройках
    if (isOnline() !== false) setOnline(true)
    void askNotices()
    return onCoreEvent(({ event }) => {
      if ((event as string) === 'open' && navigation.isReady()) openWanted()
    })
  }, [])

  return (
    <MessengerProvider>
      <CallProvider>
        <View style={{ flex: 1, backgroundColor: c.bg }}>
          <Sides>
            <CallTop>
              <NavigationContainer
                ref={navigation}
                onReady={openWanted}
                theme={{ ...DefaultTheme, dark: c.dark, colors: { ...DefaultTheme.colors, background: c.bg, card: c.bg, text: c.text, border: c.border, primary: c.accent } }}
              >
                <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
                  <Stack.Screen name="Chats" component={ChatsPage} />
                  <Stack.Screen name="Chat" component={ChatPage} getId={({ params }) => params.id} />
                  <Stack.Screen name="Give" component={GivePage} />
                  <Stack.Screen name="Tabs" component={TabsPage} />
                  <Stack.Screen name="Tab" component={TabPage} />
                  <Stack.Screen name="ChatInfo" component={ChatInfoPage} />
                  <Stack.Screen name="GroupInvite" component={GroupInvitePage} />
                  <Stack.Screen name="NewChat" component={NewChatPage} />
                  <Stack.Screen name="NewGroup" component={NewGroupPage} />
                  <Stack.Screen name="JoinChat" component={JoinChatPage} />
                  <Stack.Screen name="InviteToKot" component={InviteToKotPage} />
                  <Stack.Screen name="Settings" component={SettingsPage} />
                  <Stack.Screen name="Profile" component={ProfilePage} />
                  <Stack.Screen name="Devices" component={DevicesPage} />
                  <Stack.Screen name="Passcode" component={PasscodePage} />
                  <Stack.Screen name="Look" component={LookPage} />
                  <Stack.Screen name="Background" component={BackgroundPage} />
                  <Stack.Screen name="Sounds" component={SoundsPage} />
                  <Stack.Screen name="Update" component={UpdatePage} />
                  <Stack.Screen name="News" component={NewsPage} />
                </Stack.Navigator>
              </NavigationContainer>
            </CallTop>
          </Sides>
          <CallScreen />
        </View>
      </CallProvider>
    </MessengerProvider>
  )
}
