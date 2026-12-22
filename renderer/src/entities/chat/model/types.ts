import { type AvatarRef, type GroupEvent, type PresenceState } from '@/shared/api'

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
  // Аватарка и на связи ли он (core/profiles.js). Есть у участников группы; у приглашений — нет
  avatar?: AvatarRef | null
  online?: boolean
  presence?: PresenceState | null
  // Строка о себе и когда был на связи — как в PeerProfile
  about?: string
  seen?: number | null
  seenBucket?: PeerProfile['seenBucket']
}

// Что известно о собеседнике сверх имени (core/profiles.js)
export interface PeerProfile {
  avatar: AvatarRef | null
  // На связи ли он сейчас с этим устройством
  online: boolean
  // Состояние, которое он выбрал; null, пока он не на связи
  state: PresenceState | null
  // Строка о себе; пустая — нет
  about: string
  // Когда последний раз были на связи; null — не встречались или он скрыл время
  seen: number | null
  // Если время скрыто: насколько давно, грубо
  seenBucket: 'recent' | 'week' | 'month' | 'long' | null
}

// О чём уведомлять в чате (core/levels.js): обо всём, только когда зовут по имени, ни о чём
export type NotifyLevel = 'all' | 'mentions' | 'none'

// Сообщение коротко. image: в нём картинка; file — имя файла в нём; voice — это голосовое. text тогда — подпись,
// он может быть пустым. author и event — только в группе: адрес автора и событие, если это не сообщение
export interface Glance {
  text: string
  image: boolean
  file: string | null
  voice: boolean
  ts: number
  at: number
  history: boolean
  mine: boolean
  author: string | null
  event: GroupEvent | null
}

export interface GroupPerson extends Person {
  // Как его упомянуть: «@Имя» (core/mentions.js). null — в группе его уже нет
  tag: string | null
  // Это мы сами
  me: boolean
  // Состоит ли сейчас. Ушедшие тоже в списке: их сообщения в ленте остались
  member: boolean
  admin: boolean
  // Помощник того, кто ведёт группу: зовёт, исключает участников и меняет название
  helper: boolean
  // Знает ли его Kot о помощниках (с 0.22.0). false — не знает, или мы с ним с тех пор не встречались
  ready: boolean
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
  // Помогаем ли мы её вести
  helping: boolean
  // Того, кто ведёт группу, давно не видно, и мы, помощник, можем вести её сами
  vacant: boolean
  // Адрес того, кому группу уже передали, а ключ он ещё не сменил
  heir: string | null
  // Мы ведём группу и вышли бы, но ждём, когда на связи появится кто-нибудь из участников: ему её и передадим
  leaving: boolean
  // Кому перейдёт группа, если выйти сейчас: адрес помощника или участника на связи. null — некому
  successor: string | null
  // Группу ведут в более новой версии Kot: здесь её не продолжить
  outdated: boolean
  // Это чат «Сохранённые» (core/saved.js): для ядра он группа из одного человека, для окна — свой отдельный вид
  saved: boolean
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
  // Аватарка, строка о себе, на связи ли. null у группы и пока собеседник неизвестен
  peerProfile: PeerProfile | null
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
  // Какие из них зовут этого человека (@Имя, @all, @here): сколько их и места в ленте, от раннего к позднему
  called: number
  calls: number[]
  // О чём здесь уведомлять. При таком выборе waits — сколько непрочитанных зовут человека (приглашение в группу
  // зовёт всегда), news — последнее сообщение, о котором стоит сказать звуком; null — такого нет
  notify: NotifyLevel
  waits: number
  news: Glance | null
  // Когда чат закрепили сверху списка (core/pins.js); null — не закреплён. Закреплённые ядро ставит первыми
  pinned: number | null
  // Имя чата, одно на всех своих устройствах: g<имя группы> или p<личность собеседника>. Им чат назван в своих
  // вкладках (core/tabs.js). null — собеседник ещё неизвестен, и во вкладку чат пока не добавить
  key: string | null
  // Последнее сообщение
  last: Glance | null
}
