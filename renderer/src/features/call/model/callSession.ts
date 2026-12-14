import { acceptCall, endCall, fetchCall, sendSignal, startCall, type CallInfo, type CallReason, type CallSignal } from '@/entities/call'
import { onCoreEvent } from '@/shared/api'
import { CallCamera, type CameraView } from '../lib/callCamera'
import { CallMicrophone, type MicrophoneView } from '../lib/callMicrophone'
import { MediaLine } from '../lib/mediaLine'
import { playRingtone, type Ringtone } from '../lib/ringtone'

// Что окно знает о звонке
export interface CallSessionState {
  // Чат, в котором звонят; null — звонка нет и показывать нечего
  chatId: string | null
  // Звонок, как его ведёт ядро. null, пока он не начат: включается микрофон или начать не получилось
  call: CallInfo | null
  // Включается микрофон, а за ним, если звонят с видео, камера
  opening: boolean
  // Звук: none — ещё рано; connecting — окна ищут путь; talking — идёт; lost — пропал, путь ищется заново
  line: 'none' | 'connecting' | 'talking' | 'lost'
  // Когда пошёл звук
  since: number | null
  // Сколько длился оконченный разговор, мс
  lasted: number | null
  muted: boolean
  error: string | null
  // Какой микрофон включён и из каких выбирать
  mic: MicrophoneView
  // То же о камере, и картинка с неё
  camera: CameraView
  // Картинка собеседника; null — его камера выключена
  picture: MediaStream | null
  // Умеет ли собеседник видео; null — ещё не известно
  canVideo: boolean | null
  // Показывать видео крупно, на месте переписки. Нет — маленьким, на плашке
  wide: boolean
}

// Есть ли что показать
export const hasVideo = ({ camera, picture }: CallSessionState) => camera.on || picture !== null

// Всё, кроме микрофона и камеры: списки устройств от звонка к звонку остаются
const IDLE: Omit<CallSessionState, 'mic' | 'camera'> = {
  chatId: null,
  call: null,
  opening: false,
  line: 'none',
  since: null,
  lasted: null,
  muted: false,
  error: null,
  picture: null,
  canVideo: null,
  wide: false
}

// Сколько ждать звука после ответа. Прямой путь либо находится за секунды, либо не находится вовсе
const CONNECT_TIME = 30000
const LOST_MIC = 'Микрофон отключился: собеседник вас не слышит'
const LOST_CAMERA = 'Камера отключилась: собеседник вас не видит'
// Сколько показывать итог звонка
const RESULT_TIME = 4000
// Человек сам так решил, здесь или на другом своём устройстве: показывать нечего
const SILENT: CallReason[] = ['cancelled', 'elsewhere']
// Итог, который человек мог не увидеть или должен прочесть: остаётся, пока его не закроют
const KEPT: CallReason[] = ['missed', 'failed', 'lost']

// Звонок в окне. Кто кому звонит, решает ядро; здесь микрофон, камера, звук и видео, мелодия и то, что показать.
//
// Микрофон включается до звонка и до ответа: если его нет, человек узнаёт об этом раньше собеседника.
// Когда звонок окончен, микрофон выключается.
//
// Камеру включает только сам человек: позвонил с видео, ответил с видео или нажал на кнопку посреди разговора.
// Видео крупно тоже открывается от его действия. Камера собеседника посреди голосового звонка появляется на плашке:
// переписку, которую сейчас читают, она не закрывает
export class CallSession {
  private state: CallSessionState = {
    ...IDLE,
    mic: { devices: [], current: '', on: false, silent: false },
    camera: { devices: [], current: '', on: false, opening: false, failed: false, stream: null }
  }
  private readonly listeners = new Set<() => void>()
  private readonly mic = new CallMicrophone({
    onView: (mic) => this.set({ mic }),
    onReplace: async (track) => {
      if (this.line !== null) await this.line.setMicrophone(track)
    },
    onLost: (lost) => {
      if (lost) this.set({ error: LOST_MIC })
      else if (this.state.error === LOST_MIC) this.set({ error: null })
    }
  })
  private readonly camera = new CallCamera({
    onView: (camera) => this.set({ camera }),
    onTrack: (track) => {
      if (this.line !== null) this.line.setCamera(track)
    },
    onLost: () => this.set({ error: LOST_CAMERA })
  })
  private line: MediaLine | null = null
  private tune: { kind: Ringtone; stop: () => void } | null = null
  private timer: number | undefined
  // Номер попытки включить микрофон. Если за время ожидания всё отменилось, номер уже другой
  private attempt = 0

  // Для useSyncExternalStore: состояние и подписка на него
  readonly snapshot = () => this.state
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  // Слушать ядро. Возвращает отписку
  readonly attach = () => {
    const offMicrophones = this.mic.attach()
    const offCameras = this.camera.attach()
    const offCore = onCoreEvent((message) => {
      if (message.event === 'call') this.onCall(message.data as CallInfo)
      else if (message.event === 'signal') this.onSignal(message.data as { call: string; data: CallSignal })
    })
    // Звонить могли начать раньше, чем открылось окно
    fetchCall().then(
      (call) => {
        if (call === null || this.state.call !== null) return
        if (call.stage === 'incoming') this.onCall(call)
        // Звонок пропустили, пока окно было заблокировано: главный процесс сберёг его до этой минуты
        else if (call.stage === 'ended') this.set({ ...IDLE, chatId: call.chatId, call })
        else endCall(call.id).catch(() => {}) // страница перезагрузилась посреди разговора: звука уже нет
      },
      () => {}
    )
    return () => {
      offMicrophones()
      offCameras()
      offCore()
    }
  }

  // Позвонить, голосом или с видео. Не включилась камера — не звоним: человек хотел видео, пусть решит сам
  readonly start = async (chatId: string, video: boolean) => {
    if (this.state.opening || (this.state.call !== null && this.state.call.stage !== 'ended')) return
    this.release()
    const attempt = this.attempt
    this.set({ ...IDLE, chatId, opening: true, wide: video })
    try {
      await this.open(video)
      if (attempt !== this.attempt) return
      const call = await startCall(chatId, video)
      // Передумали, пока ядро отвечало
      if (attempt !== this.attempt) endCall(call.id).catch(() => {})
    } catch (err) {
      if (attempt === this.attempt) this.fail(err as Error)
    }
  }

  // Ответить на входящий, голосом или с видео
  readonly accept = async (video: boolean) => {
    const { call, opening } = this.state
    if (call === null || call.stage !== 'incoming' || opening) return
    const attempt = this.attempt
    this.set({ opening: true, error: null, wide: video || call.video })
    try {
      await this.open(video)
      if (attempt !== this.attempt) return
      await acceptCall(call.id)
    } catch (err) {
      if (attempt === this.attempt) this.fail(err as Error)
    }
  }

  // Отменить, отказаться или положить трубку
  readonly end = () => {
    const { call } = this.state
    if (call === null || call.stage === 'ended') return this.dismiss()
    this.attempt++
    // Остальное сделает весть ядра об окончании. Не ответило ядро — убираем звонок сами
    endCall(call.id).catch(this.dismiss)
  }

  // Убрать с экрана
  readonly dismiss = () => {
    this.release()
    this.set(IDLE)
  }

  // Выключить микрофон или включить обратно
  readonly toggleMute = () => {
    if (!this.state.mic.on) return
    const muted = !this.state.muted
    this.mic.mute(muted)
    this.set({ muted })
  }

  // Выключить камеру или включить: до ответа на свой звонок и в разговоре
  readonly toggleCamera = () => {
    const { call, camera, canVideo } = this.state
    if (camera.on) return this.camera.close()
    if (call === null || call.stage === 'incoming' || call.stage === 'ended' || camera.opening || canVideo === false) return
    this.attemptTo(async () => {
      if (await this.camera.open()) this.set({ wide: true })
    })
  }

  // Видео крупно, на месте переписки, или маленьким, на плашке
  readonly expand = () => this.set({ wide: true })
  readonly collapse = () => this.set({ wide: false })

  // Выбрать микрофон. Во время разговора звук сразу идёт с нового
  readonly chooseMic = (id: string) => this.attemptTo(() => this.mic.choose(id))

  // Выбрать камеру. Во время разговора собеседник сразу видит картинку с новой
  readonly chooseCamera = (id: string) => this.attemptTo(() => this.camera.choose(id))

  // Громкость микрофона сейчас, от 0 до 1
  readonly micLevel = () => this.mic.level()

  // ---------------------------------------------------------------- ядро

  private onCall(call: CallInfo) {
    const { call: before, since } = this.state
    if (call.stage === 'ended') {
      if (before === null || before.id !== call.id) return
      this.release()
      const reason = call.reason as CallReason
      // Отказались мы сами, или отказ пришёл на наш звонок: второе человеку надо показать
      if (SILENT.includes(reason) || (reason === 'declined' && !call.outgoing)) return this.set(IDLE)
      this.set({ ...IDLE, chatId: call.chatId, call, lasted: since === null ? null : Date.now() - since })
      if (!KEPT.includes(reason)) this.timer = window.setTimeout(this.dismiss, RESULT_TIME)
      return
    }

    const fresh = before === null || before.id !== call.id
    // Прежний звонок ещё на экране, а начался новый
    if (fresh) window.clearTimeout(this.timer)
    this.set({ ...(fresh ? { ...IDLE, opening: this.state.opening, wide: this.state.wide } : {}), chatId: call.chatId, call })
    if (call.stage !== 'incoming') this.set({ opening: false })
    this.ring(call.stage === 'incoming' ? 'incoming' : call.stage === 'ringing' ? 'outgoing' : null)
    if (call.stage === 'active' && this.line === null) this.connect(call)
  }

  private onSignal({ call, data }: { call: string; data: CallSignal }) {
    if (this.line !== null && this.state.call !== null && this.state.call.id === call) this.line.take(data)
  }

  // ---------------------------------------------------------------- звук и видео

  private async open(video: boolean) {
    const { attempt } = this
    // Прошлая попытка могла кончиться отказом камеры: при ответе голосом о нём уже не напоминаем
    if (!video) this.camera.close()
    await this.mic.open()
    if (video && attempt === this.attempt) await this.camera.open()
  }

  private connect(call: CallInfo) {
    if (this.mic.stream === null) {
      endCall(call.id, 'failed').catch(this.dismiss)
      return
    }
    const line = new MediaLine(this.mic.stream, this.camera.track, {
      onSignal: (data) => sendSignal(call.id, data).catch(() => {}),
      onState: (state) => {
        if (line === this.line) this.onLine(call, state)
      },
      onVideo: (canVideo) => {
        if (line !== this.line) return
        this.set({ canVideo })
        if (!canVideo) this.camera.close()
      },
      onPicture: (picture) => {
        if (line === this.line) this.set({ picture })
      }
    })
    this.line = line
    this.set({ line: 'connecting' })
    this.timer = window.setTimeout(() => this.onLine(call, 'failed'), CONNECT_TIME)
    if (call.outgoing) line.offer()
  }

  private onLine(call: CallInfo, state: 'talking' | 'lost' | 'failed') {
    const { since } = this.state
    if (state === 'failed') {
      endCall(call.id, since === null ? 'failed' : 'lost').catch(this.dismiss)
      return
    }
    if (state === 'talking') window.clearTimeout(this.timer)
    this.set({ line: state, since: since ?? Date.now() })
  }

  private ring(kind: Ringtone | null) {
    if ((this.tune === null ? null : this.tune.kind) === kind) return
    if (this.tune !== null) this.tune.stop()
    this.tune = kind === null ? null : { kind, stop: playRingtone(kind) }
  }

  // ---------------------------------------------------------------- состояние

  // Действие посреди звонка: не получилось — объясняем, звонок идёт дальше
  private async attemptTo(step: () => Promise<void>) {
    const { attempt } = this
    this.set({ error: null })
    try {
      await step()
    } catch (err) {
      if (attempt === this.attempt) this.set({ error: (err as Error).message })
    }
  }

  private fail(err: Error) {
    this.mic.close()
    if (this.state.camera.on) this.camera.close()
    this.set({ opening: false, error: err.message })
  }

  // Выключить всё, что работало на звонок
  private release() {
    this.attempt++
    window.clearTimeout(this.timer)
    this.ring(null)
    if (this.line !== null) this.line.close()
    this.line = null
    this.mic.close()
    this.camera.close()
  }

  private set(change: Partial<CallSessionState>) {
    const before = this.state
    this.state = { ...before, ...change }
    // Обе камеры выключились: когда картинка появится снова, место переписки она сама не займёт
    if (hasVideo(before) && !hasVideo(this.state)) this.state.wide = false
    for (const listener of this.listeners) listener()
  }
}
