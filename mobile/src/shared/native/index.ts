// То, что умеет только телефон: связь с ядром, служба в фоне, буфер обмена
import './bridge'
import { PermissionsAndroid, Platform } from 'react-native'
import KotCore from '../../../modules/kot-core'

export const pasteText = () => KotCore.paste()

// Какой чат просит открыть уведомление, которым запустили Kot. Отвечает один раз
export const openedChat = () => KotCore.opened()

// Держать ли Kot на связи с закрытым окном. null — человек ещё не решал
export const isOnline = () => KotCore.online()
export const setOnline = (on: boolean) => KotCore.setOnline(on)

// Разрешено ли Kot работать, когда телефон лежит без дела
export const isUnrestricted = () => KotCore.unrestricted()
export const askUnrestricted = () => KotCore.askUnrestricted()

// Уведомления: с Android 13 система спрашивает человека
export async function askNotices(): Promise<boolean> {
  if (Number(Platform.Version) < 33) return true
  const name = 'android.permission.POST_NOTIFICATIONS'
  if (await PermissionsAndroid.check(name)) return true
  return (await PermissionsAndroid.request(name)) === PermissionsAndroid.RESULTS.GRANTED
}
