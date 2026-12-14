import { type GroupEvent } from '@/shared/api'

// ready — чат работает; joining — устройство входит; waiting — ждёт данные чата от того, у кого он уже есть;
// revoked — это устройство в чате отозвано.
// Только у группы: invited — в неё зовут, ответа ещё нет; left — человек вышел; removed — его исключили
export type ChatState = 'ready' | 'joining' | 'waiting' | 'revoked' | 'invited' | 'left' | 'removed'

// Можно ли сейчас позвать человека: outdated — он на связи, но со сборкой, которая этого не умеет
export type ReachState = 'online' | 'offline' | 'outdated'

export interface Person {
  address: string
  // Как человек называет себя сам; пустая строка — никак
  name: string
  // Как его подписал владелец устройства; пустая строка — подписи нет
  contactName: string
}

export interface GroupPerson extends Person {
  // Это мы сами
  me: boolean
  // Состоит ли сейчас. Ушедшие тоже в списке: их сообщения в ленте остались
  member: boolean
  admin: boolean
  // Получило ли ключ группы хотя бы одно его устройство
  joined: boolean
}

export interface GroupInvite extends Person {
  // asked — ещё не ответил; no — отказался
  state: 'asked' | 'no'
  reach: ReachState
}

export interface GroupInfo {
  // Имя группы для компьютеров, одно у всех участников
  key: string
  title: string
  // Кто зовёт или звал. null — группу создали мы
  by: Person | null
  // Когда позвали; null — вопроса нет
  askedAt: number | null
  // Мы согласились, но ключа группы ещё нет
  agreed: boolean
  people: GroupPerson[]
  // Кого зовём мы
  invites: GroupInvite[]
  // Ведём ли группу мы
  leading: boolean
  // Адрес того, кому группу уже передали, а ключ он ещё не сменил
  heir: string | null
  // Группу ведут в более новой версии Kot: здесь её не продолжить
  outdated: boolean
}

export interface ChatInfo {
  id: string
  // Сведения о группе. null — это чат на двоих
  group: GroupInfo | null
  // Под какими id чат был виден раньше: два чата оказались одним
  formerly: string[]
  // Адрес собеседника. null, пока данные чата не получены, и у группы
  peer: string | null
  // Как собеседник называет себя сам; пустая строка — никак. Имя ничего не доказывает
  peerName: string
  // Как собеседника подписал владелец устройства; пустая строка — подписи нет. Подпись главнее
  contactName: string
  // Вошло ли в чат хотя бы одно устройство собеседника
  peerJoined: boolean
  state: ChatState
  // Когда сменили ключ чата; null — ещё ни разу
  changedAt: number | null
  // Ключ сменился, а новая переписка сюда ещё не пришла: писать пока нельзя
  moving: boolean
  // Собеседник в чат вошёл, но нового ключа ещё не получил: новых сообщений он пока не видит
  peerBehind: boolean
  createdAt: number
  size: number
  // Сколько чужих сообщений человек на этом устройстве ещё не видел; не больше 1000
  unread: number
  // image: в последнем сообщении картинка; text тогда — подпись к ней, он может быть пустым
  // author и event — только в группе: адрес автора и событие, если это не сообщение
  last: {
    text: string
    image: boolean
    ts: number
    at: number
    history: boolean
    mine: boolean
    author: string | null
    event: GroupEvent | null
  } | null
}
