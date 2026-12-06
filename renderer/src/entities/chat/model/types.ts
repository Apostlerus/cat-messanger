// ready — чат работает; joining — устройство входит; waiting — ждёт данные чата от того, у кого он уже есть;
// revoked — это устройство в чате отозвано
export type ChatState = 'ready' | 'joining' | 'waiting' | 'revoked'

export interface ChatInfo {
  id: string
  // Адрес собеседника. null, пока данные чата не получены
  peer: string | null
  // Как собеседник называет себя сам; пустая строка — никак. Имя ничего не доказывает
  peerName: string
  // Как собеседника подписал владелец устройства; пустая строка — подписи нет. Подпись главнее
  contactName: string
  // Вошло ли в чат хотя бы одно устройство собеседника
  peerJoined: boolean
  state: ChatState
  createdAt: number
  size: number
  // Сколько чужих сообщений человек на этом устройстве ещё не видел; не больше 1000
  unread: number
  // image: в последнем сообщении картинка; text тогда — подпись к ней, он может быть пустым
  last: { text: string; image: boolean; ts: number; at: number; history: boolean; mine: boolean } | null
}
