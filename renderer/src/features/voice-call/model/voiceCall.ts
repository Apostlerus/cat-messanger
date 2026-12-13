import { acceptCall, endCall, fetchCall, sendSignal, startCall, type CallInfo, type CallReason, type CallSignal } from '@/entities/call'
import { onCoreEvent } from '@/shared/api'
import { AudioLine } from '../lib/audioLine'
import { CallMicrophone, type MicrophoneView } from '../lib/callMicrophone'
import { playRingtone, type Ringtone } from '../lib/ringtone'

// Что окно знает о звонке
export interface VoiceCallState {
  // Чат, в котором звонят; null — звонка нет и показывать нечего
  chatId: string | null
  // Звонок, как его ведёт ядро. null, пока он не начат: включается микрофон или начать не получилось
  call: CallInfo | null
  // Включается микрофон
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
}

// Всё, кроме микрофона: список устройств от звонка к звонку остаётся
const IDLE: Omit<VoiceCallState, 'mic'> = {
  chatId: null,
  call: null,
  opening: false,
  line: 'none',
  since: null,
  lasted: null,
  muted: false,
  error: null
}

// Сколько ждать звука после ответа. Прямой путь либо находится за секунды, либо не находится вовсе
const CONNECT_TIME = 30000
const LOST_MIC = 'Микрофон отключился: собеседник вас не слышит'
// Сколько показывать итог звонка
const RESULT_TIME = 4000
// Человек сам так решил, здесь или на другом своём устройстве: показывать нечего
const SILENT: CallReason[] = ['cancelled', 'elsewhere']
// Итог, который человек мог не увидеть или должен прочесть: остаётся, пока его не закроют
const KEPT: CallReason[] = ['missed', 'failed', 'lost']

// Звонок в окне. Кто кому звонит, решает ядро; здесь микрофон, звук, мелодия и то, что показать.
//
// Микрофон включается до звонка и до ответа: если его нет, человек узнаёт об этом раньше собеседника.
// Когда звонок окончен, микрофон выключается
export class VoiceCall {
  private state: VoiceCallState = { ...IDLE, mic: { devices: [], current: '', on: false, silent: false } }
  private readonly listeners = new Set<() => void>()
  private readonly mic = new CallMicrophone({
    onView: (mic) => this.set({ mic }),
    onReplace: async (track) => {
      if (this.line !== null) await this.line.replace(track)
    },
    onLost: (lost) => {
      if (lost) this.set({ error: LOST_MIC })
      else if (this.state.error === LOST_MIC) this.set({ error: null })
    }
  })
  private line: AudioLine | null = null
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
    const offDevices = this.mic.attach()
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
      offDevices()
      offCore()
    }
  }

  // Позвонить
  readonly start = async (chatId: string) => {
    if (this.state.opening || (this.state.call !== null && this.state.call.stage !== 'ended')) return
    this.release()
    const attempt = this.attempt
    this.set({ ...IDLE, chatId, opening: true })
    try {
      await this.mic.open()
      if (attempt !== this.attempt) return
      const call = await startCall(chatId)
      // Передумали, пока ядро отвечало
      if (attempt !== this.attempt) endCall(call.id).catch(() => {})
    } catch (err) {
      if (attempt === this.attempt) this.fail(err as Error)
    }
  }

  // Ответить на входящий
  readonly accept = async () => {
    const { call, opening } = this.state
    if (call === null || call.stage !== 'incoming' || opening) return
    const attempt = this.attempt
    this.set({ opening: true, error: null })
    try {
      await this.mic.open()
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

  // Выбрать микрофон. Во время разговора звук сразу идёт с нового
  readonly chooseMic = async (id: string) => {
    const { attempt } = this
    this.set({ error: null })
    try {
      await this.mic.choose(id)
    } catch (err) {
      if (attempt === this.attempt) this.set({ error: (err as Error).message })
    }
  }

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
    this.set({ ...(fresh ? { ...IDLE, opening: this.state.opening } : {}), chatId: call.chatId, call })
    if (call.stage !== 'incoming') this.set({ opening: false })
    this.ring(call.stage === 'incoming' ? 'incoming' : call.stage === 'ringing' ? 'outgoing' : null)
    if (call.stage === 'active' && this.line === null) this.connect(call)
  }

  private onSignal({ call, data }: { call: string; data: CallSignal }) {
    if (this.line !== null && this.state.call !== null && this.state.call.id === call) this.line.take(data)
  }

  // ---------------------------------------------------------------- звук

  private connect(call: CallInfo) {
    if (this.mic.stream === null) {
      endCall(call.id, 'failed').catch(this.dismiss)
      return
    }
    const line = new AudioLine(this.mic.stream, {
      onSignal: (data) => sendSignal(call.id, data).catch(() => {}),
      onState: (state) => {
        if (line === this.line) this.onLine(call, state)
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

  private fail(err: Error) {
    this.mic.close()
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
  }

  private set(change: Partial<VoiceCallState>) {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }
}
