// Ход звонка, как его ведёт ядро (core/calls.js):
// calling — звоним, у собеседника никто ещё не отозвался; ringing — у него звонит; incoming — звонят нам;
// active — ответили: окна находят путь для звука и видео и разговаривают; ended — окончен
export type CallStage = 'calling' | 'ringing' | 'incoming' | 'active' | 'ended'

// Чем кончился звонок для этого устройства:
// cancelled — звонили мы и передумали; declined — отказались; busy — занято; no-answer — не ответили;
// offline — собеседника не было в сети; missed — звонили нам, мы не ответили; elsewhere — ответили или
// отказались на другом своём устройстве; hangup — поговорили и положили трубку;
// failed — не нашлось прямого пути для звука; lost — связь оборвалась во время разговора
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

export interface CallInfo {
  id: string
  chatId: string
  // Звоним мы
  outgoing: boolean
  // Позвонили с видео. Камеру при этом каждый включает сам и может включить её в любом звонке
  video: boolean
  stage: CallStage
  // Есть только у оконченного звонка
  reason: CallReason | null
  // Когда звонок начался
  at: number
}

// Чем обмениваются окна собеседников, чтобы найти путь для звука и видео. camera — включена ли камера у того,
// кто пишет; окнам до 0.6.0 этого слать нельзя, они примут незнакомое сообщение за сбой. Ядро всё это
// только пересылает
export type CallSignal =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'ice'; candidate: RTCIceCandidateInit }
  | { type: 'camera'; on: boolean }
