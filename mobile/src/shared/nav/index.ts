// Экраны приложения и что каждому нужно. Переходят между ними через useNav: страницы друг о друге не знают
import { useCallback, useRef } from 'react'
import { BackHandler } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { type NativeStackNavigationProp, type NativeStackScreenProps } from '@react-navigation/native-stack'
import { type Given } from '~/shared/native'

export type Screens = {
  // tab — вкладка, которую открыть: её только что завели
  Chats: { tab?: string } | undefined
  // pos — место в ленте, к которому сразу перейти (сообщение нашли поиском, нажали на напоминание). asked — когда
  // просили: чат может быть уже открыт, и к тому же сообщению просят перейти ещё раз. given — что отдала сюда другая
  // программа
  Chat: { id: string; pos?: number; asked?: number; given?: Given }
  // Другая программа отдала что-то через «Поделиться»: в какой чат
  Give: { given: Given }
  ChatInfo: { id: string }
  // Все вкладки по порядку и правка одной: id — null, если это новая, chat — ключ чата, для которого её заводят
  Tabs: undefined
  Tab: { id: string | null; chat?: string }
  // Позвать людей в группу
  GroupInvite: { id: string }
  NewChat: undefined
  NewGroup: undefined
  JoinChat: undefined
  InviteToKot: undefined
  Settings: undefined
  Profile: undefined
  Devices: undefined
  Passcode: undefined
  Look: undefined
  Background: undefined
  Sounds: undefined
  Update: undefined
  // Что нового было в прежних версиях
  News: undefined
}

export type ScreenProps<Name extends keyof Screens> = NativeStackScreenProps<Screens, Name>
export const useNav = () => useNavigation<NativeStackNavigationProp<Screens>>()

// Системная кнопка «Назад», пока на экране открыто что-то своё (поиск, панель стикеров): закрывает его, а не экран.
// Слушает, только когда экран сверху: те, что под ним, тоже живы
export function useBack(open: boolean, close: () => void) {
  const act = useRef(close)
  act.current = close
  useFocusEffect(
    useCallback(() => {
      if (!open) return undefined
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        act.current()
        return true
      })
      return () => sub.remove()
    }, [open])
  )
}
