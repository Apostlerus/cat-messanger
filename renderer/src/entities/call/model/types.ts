// Ход звонка, как его ведёт ядро (core/calls.js):
// calling — звоним, у собеседника никто ещё не отозвался; ringing — у него звонит; incoming — звонят нам;
// active — ответили: окна находят путь для звука и видео и разговаривают; ended — окончен
export type CallStage = 'calling' | 'ringing' | 'incoming' | 'active' | 'ended'

// Чем кончился звонок для этого устройства:
// cancelled — звонили мы и передумали; declined — отказались; busy — занято; no-answer — не ответили;
// offline — собеседника не было в сети; missed — звонили нам, мы не ответили; elsewhere — ответили или
// отказались на другом своём устройстве; hangup — поговорили и положили трубку;
// failed — не нашлось прямого пути для звука; lost — связь оборвалась во время разговора.
// Только в групповом: nobody — никто из приглашённых не ответил; removed — организатор убрал человека из звонка;
// full — мест в звонке нет; outdated — у человека старая сборка, групповых звонков она не умеет
export type CallReason =
  | 'cancelled'
  | 'declined'
  | 'busy'
  | 'no-answer'
  | 'offline'
  | 'missed'
  | 'elsewhere'
  | 'hangup'
  | 'failed'
  | 'lost'
  | 'nobody'
  | 'removed'
  | 'full'
  | 'outdated'

// Человек в групповом звонке
export interface CallMember {
  // Номер в этом звонке; организатор — 0
  n: number
  // Это мы сами
  me: boolean
  // Свой чат с этим человеком; null — он нам незнаком
  chatId: string | null
  // Как человек называет себя; пустая строка — никак
  name: string
  // Участник видит только calling (человека ещё зовут) и active, остальное знает организатор
  stage: CallStage
  // Почему человека в звонке нет. Знает только организатор
  reason: CallReason | null
  // В который раз он вошёл: на каждый вход у окна организатора своё соединение
  session: number
}

// Групповой звонок, который идёт без нас, а войти в него можно
export interface GoingCall {
  call: string
  // Чат с организатором
  chatId: string
  // Человек сам вышел или отказался: напоминать ему не надо
  quiet: boolean
}

// Можно ли сейчас позвать собеседника в групповой звонок: outdated — он на связи, но со старой сборкой
export interface Reach {
  chatId: string
  state: 'online' | 'offline' | 'outdated'
}

export interface CallInfo {
  id: string
  // Чат, в котором звонят. null у группового звонка, который собрали мы: там у каждого свой
  chatId: string | null
  // Звоним мы
  outgoing: boolean
  // Позвонили с видео. Камеру при этом каждый включает сам и может включить её в любом звонке
  video: boolean
  stage: CallStage
  // Есть только у оконченного звонка
  reason: CallReason | null
  // Когда звонок начался
  at: number
  // Можно ли сделать из разговора вдвоём групповой звонок: собеседник должен это уметь
  canGroup: boolean
  // Групповой звонок: мы ли его собрали и кто в нём. null — говорят вдвоём
  group: { host: boolean; members: CallMember[] } | null
}

// Чем обмениваются окна собеседников, чтобы найти путь для звука и видео. camera — включена ли камера у того,
// кто пишет; окнам до 0.6.0 этого слать нельзя, они примут незнакомое сообщение за сбой. Ядро всё это
// только пересылает
export type CallSignal =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'ice'; candidate: RTCIceCandidateInit }
  | { type: 'camera'; on: boolean }
  // Только в групповом звонке. Участник организатору: включён ли микрофон
  | { type: 'mic'; on: boolean }
  // Организатор участникам: номера тех, кто сейчас говорит, и тех, у кого микрофон выключен
  | ({ type: 'voices' } & Voices)

export interface Voices {
  speaking: number[]
  muted: number[]
}
