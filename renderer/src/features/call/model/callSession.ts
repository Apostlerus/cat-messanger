import {
  acceptCall,
  callRoom,
  endCall,
  fetchCall,
  fetchGoing,
  gatherCall,
  joinCall,
  releaseMember,
  sendSignal,
  startCall,
  type CallInfo,
  type CallMember,
  type CallReason,
  type CallSignal,
  type GoingCall,
  type Voices
} from '@/entities/call'
import { onCoreEvent } from '@/shared/api'
import { t } from '@/shared/lang'
import { playSound, type SoundKind } from '@/shared/sound'
import { CallCamera, type CameraView } from '../lib/callCamera'
import { CallScreen, type ScreenView } from '../lib/callScreen'
import { CallMicrophone, type MicrophoneView } from '../lib/callMicrophone'
import { GROUP_RATES, GroupHub, type MemberLine } from '../lib/groupHub'
import { MediaLine } from '../lib/mediaLine'

// Что окно знает о звонке
export interface CallSessionState {
  // Чат, в котором звонят; null — звонка нет и показывать нечего или это групповой, который собрали мы
  chatId: string | null
  // Групповой звонок собираем мы
  hosting: boolean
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
  // Свой показ экрана. Камера и экран по очереди: пока показываем экран, камера выключена
  screen: ScreenView
  // Картинка собеседника; null — его камера выключена
  picture: MediaStream | null
  // На картинке собеседника его экран, а не камера
  pictureScreen: boolean
  // Групповой звонок: чья это картинка, номер в звонке; null — ничья или звонок вдвоём
  pictureFrom: number | null
  // Умеет ли собеседник видео; null — ещё не известно. В групповом звонке — умеет ли его держащий видео в группе
  canVideo: boolean | null
  // Показывать видео крупно, на месте переписки. Нет — маленьким, на плашке
  wide: boolean
  // Групповой звонок: кто сейчас говорит и у кого выключен микрофон
  voices: Voices
  // То же у организатора: как идёт звук с каждым участником
  lines: Record<number, MemberLine>
  // Разговор с видео стал групповым, а держащий звонок видео в группе не умеет: камеры выключились
  videoDropped: boolean
  // Групповые звонки, которые идут без нас
  going: GoingCall[]
  // Тот из них, в который стоит предложить войти; null — такого нет или уже предлагали
  offer: GoingCall | null
}

// Есть ли что показать
export const hasVideo = ({ camera, screen, picture }: CallSessionState) => camera.on || screen.on || picture !== null

// Всё, что кончается вместе со звонком. Списки микрофонов и камер остаются, а чужие звонки от нашего не зависят
const IDLE: Omit<CallSessionState, 'mic' | 'camera' | 'screen' | 'going' | 'offer'> = {
  chatId: null,
  hosting: false,
  call: null,
  opening: false,
  line: 'none',
  since: null,
  lasted: null,
  muted: false,
  error: null,
  picture: null,
  pictureScreen: false,
  pictureFrom: null,
  canVideo: null,
  wide: false,
  voices: { speaking: [], muted: [] },
  lines: {},
  videoDropped: false
}

// Сколько ждать звука после ответа. Прямой путь либо находится за секунды, либо не находится вовсе
const CONNECT_TIME = 30000
const LOST_MIC = t('Микрофон отключился: вас не слышно')
const LOST_CAMERA = t('Камера отключилась: собеседник вас не видит')
const SCREEN_ENDED = t('Показ экрана закончился: этого окна или экрана больше нет')
// Звук с держащим звонка из группы пропал: браузер замечает это секунд через пять тишины и потом долго ищет путь
// заново. Держащий мог пропасть совсем, и тогда звонок возьмёт на себя другой; ждём ещё немного и спрашиваем ядро
const ADRIFT_TIME = 3000
// Сколько показывать итог звонка
const RESULT_TIME = 4000
// Список номеров из сообщения чужого окна: там может оказаться что угодно
const numbers = (list: unknown) => (Array.isArray(list) ? list.filter((one) => Number.isInteger(one)) : [])
// Человек сам так решил, здесь или на другом своём устройстве: показывать нечего
const SILENT: CallReason[] = ['cancelled', 'elsewhere']
// Итог, который человек мог не увидеть или должен прочесть: остаётся, пока его не закроют
const KEPT: CallReason[] = ['missed', 'failed', 'lost', 'nobody', 'removed', 'full']
// Звонок из группы: тот, кто его держит, может смениться
const isRoom = (call: CallInfo | null) => call !== null && call.group !== null && call.group.room

// Звонок в окне. Кто кому звонит, решает ядро; здесь микрофон, камера, звук и видео, мелодия и то, что показать.
//
// Микрофон включается до звонка и до ответа: если его нет, человек узнаёт об этом раньше собеседника.
// Когда звонок окончен, микрофон выключается.
//
// Камеру включает только сам человек: позвонил с видео, ответил с видео или нажал на кнопку посреди разговора.
// Видео крупно тоже открывается от его действия. Камера собеседника посреди голосового звонка появляется на плашке:
// переписку, которую сейчас читают, она не закрывает.
//
// Групповой звонок для участника устроен так же, как разговор вдвоём: одно соединение, с тем, кто держит звонок.
// У держащего соединений много, и голоса он сводит сам (GroupHub).
//
// В звонке из группы держащий может смениться: ушёл и передал звонок, пропал, или два звонка слились в один.
// Тогда прежние соединения закрываются, а микрофон и время разговора остаются: для человека это тот же звонок
export class CallSession {
  private state: CallSessionState = {
    ...IDLE,
    going: [],
    offer: null,
    mic: { devices: [], current: '', on: false, silent: false },
    camera: { devices: [], current: '', on: false, opening: false, failed: false, stream: null },
    screen: { on: false, opening: false, name: '', stream: null }
  }
  private readonly listeners = new Set<() => void>()
  private readonly mic = new CallMicrophone({
    onView: (mic) => this.set({ mic }),
    onReplace: async (track) => {
      if (this.hub !== null) this.hub.setMicrophone(new MediaStream([track]))
      if (this.line !== null) await this.line.setMicrophone(track)
    },
    onLost: (lost) => {
      if (lost) this.set({ error: LOST_MIC })
      else if (this.state.error === LOST_MIC) this.set({ error: null })
    }
  })
  private readonly camera = new CallCamera({
    onView: (camera) => this.set({ camera }),
    onTrack: () => this.sendVideo(),
    onLost: () => this.set({ error: LOST_CAMERA })
  })
  private readonly screen = new CallScreen({
    onView: (screen) => this.set({ screen }),
    onTrack: () => this.sendVideo(),
    onEnded: () => this.set({ error: SCREEN_ENDED })
  })
  private line: MediaLine | null = null
  private hub: GroupHub | null = null
  // В какие звонки больше не звать: человек их уже видел на экране и закрыл
  private readonly hushed = new Set<string>()
  private tune: { kind: SoundKind; stop: () => void } | null = null
  private timer: number | undefined
  private adrift: number | undefined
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
      else if (message.event === 'signal') this.onSignal(message.data as { call: string; member: number; data: CallSignal })
      else if (message.event === 'going') this.set({ going: message.data as GoingCall[] })
    })
    fetchGoing().then(
      (going) => this.set({ going }),
      () => {}
    )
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
    await this.begin({ chatId, wide: video }, () => startCall(chatId, video), video)
  }

  // Собрать групповой звонок, а если разговор уже идёт — позвать в него ещё людей. Отказ показывает тот, кто зовёт:
  // звонок, который идёт, от него не меняется
  readonly gather = async (chatIds: string[]) => {
    const { call, opening } = this.state
    if (call !== null && call.stage !== 'ended') {
      await gatherCall(chatIds)
      return
    }
    if (opening) return
    await this.begin({ hosting: true }, () => gatherCall(chatIds))
  }

  // Позвонить из группы этим её участникам (адреса). Если звонок из группы держим мы, зовём их в него.
  // Если в группе звонок уже идёт, ядро впустит в него, а не начнёт второй
  readonly startRoom = async (roomId: string, people: string[]) => {
    const { call, opening } = this.state
    if (call !== null && call.stage !== 'ended') {
      await callRoom(roomId, people)
      return
    }
    if (opening) return
    await this.begin({ chatId: roomId }, () => callRoom(roomId, people))
  }

  // Войти в групповой звонок, который идёт без нас
  readonly join = async ({ call, chatId }: GoingCall) => {
    if (this.state.opening || (this.state.call !== null && this.state.call.stage !== 'ended')) return
    await this.begin({ chatId }, () => joinCall(call))
  }

  // Убрать человека из группового звонка или перестать его звать
  readonly remove = (member: number) => {
    const { call } = this.state
    if (call !== null) this.attemptTo(() => releaseMember(call.id, member, 'removed').then(() => {}))
  }

  // Позвать ещё раз того, кто не ответил или вышел. В звонок из меню зовут по чату, в звонок из группы — по адресу
  readonly callAgain = ({ chatId, address }: CallMember) => {
    const { call } = this.state
    if (isRoom(call) && call!.chatId !== null && address !== null) this.attemptTo(() => this.startRoom(call!.chatId!, [address]))
    else if (chatId !== null) this.attemptTo(() => this.gather([chatId]))
  }

  // Больше не предлагать войти в этот звонок. Войти всё равно можно: из чата с организатором
  readonly declineOffer = () => {
    if (this.state.offer !== null) this.hushed.add(this.state.offer.call)
    this.set({})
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
    if (this.state.call !== null) this.hushed.add(this.state.call.id)
    this.release()
    this.set(IDLE)
  }

  // Выключить микрофон или включить обратно
  readonly toggleMute = () => {
    if (!this.state.mic.on) return
    const muted = !this.state.muted
    this.mic.mute(muted)
    this.set({ muted })
    if (this.hub !== null) this.hub.mute(muted)
    else this.tellMic()
  }

  // Выключить камеру или включить: до ответа на свой звонок и в разговоре
  readonly toggleCamera = () => {
    const { call, camera, canVideo } = this.state
    if (camera.on) return this.camera.close()
    if (call === null || call.stage === 'incoming' || call.stage === 'ended' || camera.opening || canVideo === false) return
    // В групповом звонке камера нужна, только если держащий умеет видео в группе: это известно не сразу
    if (call.group !== null && (call.stage !== 'active' || canVideo !== true)) return
    this.attemptTo(async () => {
      if (!(await this.camera.open())) return
      // Камера и экран по очереди: включили камеру — показ экрана кончился
      this.screen.close()
      this.set({ wide: true })
    })
  }

  // Можно ли сейчас показать экран: в идущем разговоре, если собеседник (в группе — держащий) умеет видео
  readonly canShowScreen = () => {
    const { call, canVideo } = this.state
    return call !== null && call.stage === 'active' && canVideo === true
  }

  // Показать экран или окно, которое человек выбрал, или показывать теперь другое. Камера при этом выключается.
  // Где человек был, там и остаётся: показывающему смотреть на свой экран незачем
  readonly showScreen = (id: string) =>
    this.attemptTo(async () => {
      if (!this.canShowScreen()) return
      if (await this.screen.open(id)) this.camera.close()
    })

  readonly stopScreen = () => this.screen.close()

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

    // Звонок из группы сменил держащего или слился с другим в той же группе: разговор для человека тот же
    const moved =
      before !== null &&
      before.stage !== 'ended' &&
      isRoom(before) &&
      isRoom(call) &&
      before.chatId === call.chatId &&
      (before.id !== call.id || before.group!.term !== call.group!.term || before.group!.host !== call.group!.host)
    // В групповой звонок могут позвать снова, и номер у него тот же
    const fresh = !moved && (before === null || before.id !== call.id || before.stage === 'ended')
    // Прежний звонок ещё на экране, а начался новый
    if (fresh) window.clearTimeout(this.timer)
    this.set({ ...(fresh ? { ...IDLE, opening: this.state.opening, wide: this.state.wide } : {}), chatId: call.chatId, hosting: call.group !== null && call.group.host, call })
    if (call.stage !== 'incoming') this.set({ opening: false })
    this.ring(call.stage === 'incoming' ? (call.video ? 'video' : 'call') : call.stage === 'ringing' ? 'outgoing' : null)
    if (moved && call.stage === 'active') this.rewire()
    const grouped = call.group !== null && call.stage === 'active' && (fresh || before.group === null)
    if (call.group !== null && call.group.host) this.host(call)
    else if (call.stage === 'active' && this.line === null) this.connect(call)
    // Разговор вдвоём стал групповым, и держим его не мы: соединение то же, картинка теперь пойдёт всем через держащего
    else if (grouped && this.line !== null) {
      this.line.limit(GROUP_RATES)
      this.tellAble()
    }
    // Держащий про наш выключенный микрофон ещё не знает
    if ((grouped || moved) && this.state.muted) this.tellMic()
  }

  private onSignal({ call, member, data }: { call: string; member: number; data: CallSignal }) {
    if (this.state.call === null || this.state.call.id !== call) return
    if (this.hub !== null) this.hub.take(member, data)
    else if (data.type === 'voices') this.onVoices(data)
    else if (data.type === 'stage') this.set({ pictureFrom: Number.isInteger(data.n) ? data.n : null })
    else if (this.line !== null) this.line.take(data)
  }

  // Держащий звонок говорит, кто говорит и у кого выключен микрофон, а заодно — умеет ли он видео в группе.
  // Сборка до 0.11.0 об этом молчит: свои камера и экран тогда выключаются, и окно это объясняет
  private onVoices(data: { speaking: unknown; muted: unknown; video?: unknown }) {
    this.set({ voices: { speaking: numbers(data.speaking), muted: numbers(data.muted) } })
    if (data.video === true) {
      if (this.state.canVideo === true) return
      // Держащий мог не знать о нас, когда мы сказали в первый раз: скажем ещё
      this.set({ canVideo: true, videoDropped: false })
      this.tellAble()
      return
    }
    if (this.state.canVideo === false) return
    this.set({ canVideo: false })
    this.dropVideo()
  }

  // ---------------------------------------------------------------- звук и видео

  // Включить, что нужно для звонка, и начать его. Передумали, пока ядро отвечало, — отменяем
  private async begin(show: Partial<CallSessionState>, start: () => Promise<CallInfo>, video = false) {
    this.release()
    const attempt = this.attempt
    this.set({ ...IDLE, ...show, opening: true })
    try {
      await this.open(video)
      if (attempt !== this.attempt) return
      const call = await start()
      if (attempt !== this.attempt) endCall(call.id).catch(() => {})
    } catch (err) {
      if (attempt === this.attempt) this.fail(err as Error)
    }
  }

  // Звук группового звонка, который собрали мы. Разговор вдвоём, из которого он вырос, не прерывается
  private host(call: CallInfo) {
    const { group } = call
    if (group === null) return
    if (this.mic.stream === null) {
      endCall(call.id, 'failed').catch(this.dismiss)
      return
    }
    if (this.hub === null) {
      this.hub = new GroupHub(this.mic.stream, CONNECT_TIME, {
        onSignal: (n, data, latest) => sendSignal(call.id, data, { member: n, latest }).catch(() => {}),
        onLines: (lines) => this.onLines(lines),
        onVoices: (voices) => this.set({ voices }),
        onStage: ({ picture, n, screen }) => this.set({ picture, pictureScreen: screen, pictureFrom: n }),
        onLost: (n, reason) => releaseMember(call.id, n, reason).catch(() => {})
      })
      this.hub.mute(this.state.muted)
      // Своя камера или экран остаются: теперь их увидят все
      this.set({ canVideo: true, videoDropped: false })
      const own = this.outgoing()
      this.hub.setVideo(own.track, own.screen)
      const peer = group.members.find(({ me }) => !me)
      if (this.line !== null && peer !== undefined) {
        window.clearTimeout(this.timer)
        const { line } = this.state
        this.hub.adopt(peer.n, peer.session, this.line, line === 'none' ? 'connecting' : line)
        this.line = null
      }
    }
    this.hub.sync(group.members)
  }

  // Звонок из группы держит теперь другой, или его держим мы: прежние соединения больше не нужны.
  // Микрофон и время разговора остаются
  private rewire() {
    window.clearTimeout(this.timer)
    window.clearTimeout(this.adrift)
    if (this.line !== null) this.line.close()
    this.line = null
    if (this.hub !== null) this.hub.close()
    this.hub = null
    this.set({ line: 'connecting', lines: {}, voices: { speaking: [], muted: [] }, picture: null, pictureScreen: false, pictureFrom: null })
  }

  // Звук с держащим звонка из группы пропал совсем. Звонок от этого не кончается: ядро входит к держащему снова
  // или ищет, кто возьмёт звонок на себя, а окно готовит новое соединение и ждёт
  private reconnect() {
    window.clearTimeout(this.adrift)
    const { call } = this.state
    if (this.line !== null) this.line.close()
    this.line = null
    if (call === null || call.stage !== 'active' || call.group === null || call.group.host) return
    this.connect(call)
    this.set({ line: 'lost', picture: null, pictureScreen: false, pictureFrom: null })
  }

  // Звонок у организатора держится, пока на связи хоть кто-то
  private onLines(lines: Record<number, MemberLine>) {
    const states = Object.values(lines)
    const line = states.includes('talking') ? 'talking' : states.includes('lost') ? 'lost' : states.length > 0 ? 'connecting' : 'none'
    this.set({ lines, line, since: this.state.since ?? (line === 'talking' ? Date.now() : null) })
  }

  // Держащий групповой звонок видео в группе не умеет: если разговор шёл с видео, камеры выключаются, и окно это объясняет
  private dropVideo() {
    const seen = hasVideo(this.state) || this.state.camera.opening || this.state.screen.opening
    this.camera.close()
    this.screen.close()
    this.set({ picture: null, pictureScreen: false, pictureFrom: null, wide: false, videoDropped: seen })
  }

  // Своя картинка собеседнику: показ экрана, если он идёт, иначе камера
  private outgoing() {
    const screen = this.screen.track
    return { track: screen ?? this.camera.track, screen: screen !== null }
  }

  private sendVideo() {
    const { track, screen } = this.outgoing()
    if (this.hub !== null) this.hub.setVideo(track, screen)
    else if (this.line !== null) void this.line.setVideo(track, screen)
  }

  // Участник говорит держащему, что видео в группе умеет: только тогда тот шлёт ему картинку
  private tellAble() {
    const { call } = this.state
    if (call === null || call.group === null || call.group.host || call.stage !== 'active') return
    sendSignal(call.id, { type: 'able', video: true }, { latest: true }).catch(() => {})
  }

  // Участник говорит организатору, включён ли у него микрофон: по звуку это от тишины не отличить
  private tellMic() {
    const { call, muted } = this.state
    if (call === null || call.group === null || call.group.host || call.stage !== 'active') return
    sendSignal(call.id, { type: 'mic', on: !muted }, { latest: true }).catch(() => {})
  }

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
    const video = this.outgoing()
    const line = new MediaLine(this.mic.stream, video.track, video.screen, {
      onSignal: (data) => sendSignal(call.id, data).catch(() => {}),
      onState: (state) => {
        if (line === this.line) this.onLine(call, state)
      },
      onVideo: (canVideo) => {
        if (line !== this.line || this.grouped()) return
        this.set({ canVideo })
        if (canVideo) return
        this.camera.close()
        this.screen.close()
      },
      onPicture: (picture, pictureScreen) => {
        if (line === this.line) this.set({ picture, pictureScreen })
      },
      onVoice: () => {}
    })
    if (call.group !== null) line.limit(GROUP_RATES)
    this.line = line
    this.set({ line: 'connecting' })
    this.timer = window.setTimeout(() => this.onLine(call, 'failed'), CONNECT_TIME)
    if (call.outgoing) line.offer()
  }

  private grouped() {
    const { call } = this.state
    return call !== null && call.group !== null
  }

  private onLine(call: CallInfo, state: 'talking' | 'lost' | 'failed') {
    const { since } = this.state
    if (state === 'failed') {
      endCall(call.id, since === null ? 'failed' : 'lost').catch(this.dismiss)
      if (isRoom(this.state.call)) this.reconnect()
      return
    }
    if (state === 'talking') {
      window.clearTimeout(this.timer)
      // Держащий звонка из группы мог смениться: новому тоже надо сказать
      this.tellAble()
    }
    window.clearTimeout(this.adrift)
    if (state === 'lost' && isRoom(this.state.call) && !this.state.call!.group!.host) this.adrift = window.setTimeout(() => this.onLine(call, 'failed'), ADRIFT_TIME)
    this.set({ line: state, since: since ?? Date.now() })
  }

  // Звонок (у видеозвонка свой), гудки или тишина. Какие именно и как громко, человек выбирает в настройках
  private ring(kind: SoundKind | null) {
    if ((this.tune === null ? null : this.tune.kind) === kind) return
    if (this.tune !== null) this.tune.stop()
    this.tune = kind === null ? null : { kind, stop: playSound(kind) }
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
    this.screen.close()
    this.set({ opening: false, error: err.message })
  }

  // Выключить всё, что работало на звонок
  private release() {
    this.attempt++
    window.clearTimeout(this.timer)
    window.clearTimeout(this.adrift)
    this.ring(null)
    if (this.line !== null) this.line.close()
    this.line = null
    if (this.hub !== null) this.hub.close()
    this.hub = null
    this.mic.close()
    this.camera.close()
    this.screen.close()
  }

  private set(change: Partial<CallSessionState>) {
    const before = this.state
    this.state = { ...before, ...change }
    // Обе камеры выключились: когда картинка появится снова, место переписки она сама не займёт
    if (hasVideo(before) && !hasVideo(this.state)) this.state.wide = false
    // Пока на экране свой звонок, в чужой не зовём
    const { call, opening, going, error } = this.state
    const free = call === null && !opening && error === null
    this.state.offer = free ? (going.find((one) => !one.quiet && !this.hushed.has(one.call)) ?? null) : null
    for (const listener of this.listeners) listener()
  }
}
