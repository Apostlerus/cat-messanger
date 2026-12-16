import { type CallMember, type CallSignal, type Voices } from '@/entities/call'
import { MediaLine, type LineOptions, type VideoRates } from './mediaLine'
import { VoiceMixer } from './voiceMixer'

// Звук с одним участником: connecting — окна ищут путь; talking — идёт; lost — пропал, путь ищется заново
export type MemberLine = 'connecting' | 'talking' | 'lost'

// Чья картинка стоит крупно: номер в звонке и экран ли это. picture — сама картинка; null — ничья
export interface StageView {
  picture: MediaStream | null
  n: number | null
  screen: boolean
}

interface Options {
  // Сообщение окну участника n. latest — важно только последнее такое
  onSignal: (n: number, data: CallSignal, latest: boolean) => void
  onLines: (lines: Record<number, MemberLine>) => void
  onVoices: (voices: Voices) => void
  // Чью картинку видит сам организатор
  onStage: (stage: StageView) => void
  // Звук с участником не пошёл или пропал насовсем
  onLost: (n: number, reason: 'failed' | 'lost') => void
}

interface Spoke {
  session: number
  line: MediaLine
  state: MemberLine
  talked: boolean
  muted: boolean
  timer: number
  // Окно участника умеет видео в группе (с 0.11.0): только таким картинку и шлём
  able: boolean
  // Что участник показывает сам
  picture: MediaStream | null
  screen: boolean
  // Чью картинку ему сейчас шлём: «n:экран»; пустая строка — ничью
  shown: string
}

// Номер организатора, он же свой
const OWN = 0
// Пределы скорости картинки в групповом звонке. Организатор шлёт её каждому участнику: девятерым камера — около
// 5,4 Мбит/с наверх, экран — 9. Экран почти неподвижен, и мелкий текст читается и так
export const GROUP_RATES: VideoRates = { camera: 600_000, screen: 1_000_000 }
// Сколько говорить, чтобы картинка перешла к тебе: короткое «ага» картинку не перебивает
const TAKE_STAGE = 1000
// Как часто проверять, не пора ли сменить картинку
const STAGE_STEP = 200

// Звук и картинка группового звонка у того, кто его собрал. С каждым участником своё соединение (MediaLine),
// голоса сводит VoiceMixer, а кто говорит и у кого выключен микрофон, рассылается всем: сами участники слышат
// один общий звук и отличить голоса не могут.
// Картинку крупно получает каждый одну: чей-то показ экрана, а если его нет — камеру того, кто говорил последним.
// Свою картинку человеку не шлём: ему идёт предыдущий говоривший. Кто сейчас в звонке, решает ядро;
// здесь соединения подгоняются под его список
export class GroupHub {
  private readonly spokes = new Map<number, Spoke>()
  private readonly mixer: VoiceMixer
  private speaking: number[] = []
  private muted = false
  private told = ''
  // Своя картинка организатора
  private own: { track: MediaStreamTrack | null; screen: boolean } = { track: null, screen: false }
  // Кто показывает экран, последний начавший первым
  private screens: number[] = []
  // Чья камера стоит крупно: последний говоривший первым. Кто ещё не говорил, стоит в конце
  private recent: number[] = []
  // С какого времени человек говорит без перерыва
  private readonly talkingSince = new Map<number, number>()
  private shownOwn = ''
  private readonly timer: number

  // connectTime — сколько ждать звука после ответа, мс
  constructor(
    mic: MediaStream,
    private readonly connectTime: number,
    private readonly options: Options
  ) {
    this.mixer = new VoiceMixer(mic, (speaking) => {
      const now = Date.now()
      for (const n of speaking) if (!this.talkingSince.has(n)) this.talkingSince.set(n, now)
      for (const n of [...this.talkingSince.keys()]) if (!speaking.includes(n)) this.talkingSince.delete(n)
      this.speaking = speaking
      this.tellVoices()
    })
    this.timer = window.setInterval(() => this.watchTalk(), STAGE_STEP)
  }

  // Разговор вдвоём стал групповым: соединение с собеседником остаётся, только слышит он теперь всех
  adopt(n: number, session: number, line: MediaLine, state: MemberLine) {
    line.handTo(this.handlers(n, session))
    line.setMicrophone(this.mixer.out(n).getAudioTracks()[0])
    line.limit(GROUP_RATES)
    this.place(n, session, line, state)
    // Ему шла своя картинка: пока он не скажет, что видео в группе умеет, не шлём ничего
    this.spokes.get(n)!.shown = 'before'
    if (line.voice !== null) this.mixer.setVoice(n, line.voice)
    const { picture, screen } = line.remote
    this.setPicture(n, picture, screen)
  }

  // Список людей изменился: с новыми соединяемся, ушедших отключаем
  sync(members: CallMember[]) {
    const here = new Map(members.filter(({ me, stage }) => !me && stage === 'active').map((member) => [member.n, member.session]))
    for (const [n, { session }] of this.spokes) if (here.get(n) !== session) this.drop(n)
    for (const [n, session] of here) {
      if (this.spokes.has(n)) continue
      const line = new MediaLine(this.mixer.out(n), null, false, this.handlers(n, session))
      line.limit(GROUP_RATES)
      this.place(n, session, line, 'connecting')
      line.offer()
    }
    this.tellLines()
    this.tellVoices()
    this.restage()
  }

  // Сообщение окна участника n
  take(n: number, data: CallSignal) {
    const spoke = this.spokes.get(n)
    if (spoke === undefined) return
    if (data.type === 'able') {
      spoke.able = data.video === true
      spoke.shown = ''
      return this.restage()
    }
    if (data.type !== 'mic') return spoke.line.take(data)
    spoke.muted = data.on === false
    this.tellVoices()
  }

  setMicrophone(mic: MediaStream) {
    this.mixer.setMicrophone(mic)
  }

  // Своя картинка организатора: камера, показ экрана или ничего
  setVideo(track: MediaStreamTrack | null, screen: boolean) {
    this.own = { track, screen: track !== null && screen }
    this.note(OWN, track !== null, this.own.screen)
    this.restage()
  }

  // Организатор выключил свой микрофон или включил
  mute(muted: boolean) {
    this.muted = muted
    this.tellVoices()
  }

  close() {
    window.clearInterval(this.timer)
    for (const { line, timer } of this.spokes.values()) {
      window.clearTimeout(timer)
      line.close()
    }
    this.spokes.clear()
    this.mixer.close()
  }

  // ---------------------------------------------------------------- внутри

  // Что делать с вестями соединения. session — чей это вход: от прежнего вестей уже не ждём
  private handlers(n: number, session: number): LineOptions {
    const now = () => {
      const spoke = this.spokes.get(n)
      return spoke !== undefined && spoke.session === session ? spoke : null
    }
    return {
      onSignal: (data) => this.options.onSignal(n, data, false),
      onState: (state) => {
        const spoke = now()
        if (spoke === null) return
        if (state === 'failed') return this.options.onLost(n, spoke.talked ? 'lost' : 'failed')
        if (state === 'talking') window.clearTimeout(spoke.timer)
        Object.assign(spoke, { state, talked: true })
        this.tellLines()
      },
      onVoice: (stream) => {
        if (now() !== null) this.mixer.setVoice(n, stream)
      },
      // Умеет ли окно участника видео, скажет оно само (able): видео бывает и у сборок, которые в группе его не покажут
      onVideo: () => {},
      onPicture: (picture, screen) => {
        if (now() !== null) this.setPicture(n, picture, screen)
      }
    }
  }

  private place(n: number, session: number, line: MediaLine, state: MemberLine) {
    const timer = state === 'talking' ? 0 : window.setTimeout(() => this.options.onLost(n, 'failed'), this.connectTime)
    this.spokes.set(n, { session, line, state, talked: state !== 'connecting', muted: false, timer, able: false, picture: null, screen: false, shown: '' })
  }

  private drop(n: number) {
    const spoke = this.spokes.get(n)!
    window.clearTimeout(spoke.timer)
    spoke.line.close()
    this.spokes.delete(n)
    this.mixer.remove(n)
    this.speaking = this.speaking.filter((one) => one !== n)
    this.talkingSince.delete(n)
    this.note(n, false, false)
  }

  private setPicture(n: number, picture: MediaStream | null, screen: boolean) {
    const spoke = this.spokes.get(n)
    if (spoke === undefined) return
    Object.assign(spoke, { picture, screen: picture !== null && screen })
    this.note(n, picture !== null, spoke.screen)
    this.restage()
  }

  // Учесть, что у человека n теперь есть или нет картинки и экран ли это
  private note(n: number, on: boolean, screen: boolean) {
    const without = (list: number[]) => list.filter((one) => one !== n)
    this.screens = on && screen ? (this.screens.includes(n) ? this.screens : [n, ...this.screens]) : without(this.screens)
    // Включивший камеру встаёт в конец: крупно он окажется, когда заговорит или когда больше показать некого
    this.recent = on && !screen ? (this.recent.includes(n) ? this.recent : [...this.recent, n]) : without(this.recent)
  }

  // Кто говорит дольше TAKE_STAGE и с камерой, того и показываем. Пока показанный говорит, картинку не перебивают;
  // говорят несколько — крупно тот, кто начал раньше
  private watchTalk() {
    const now = Date.now()
    const first = this.recent[0]
    if (first !== undefined && this.talkingSince.has(first) && !this.quiet(first)) return
    const next = [...this.talkingSince].filter(([n, since]) => now - since >= TAKE_STAGE && this.recent.includes(n) && !this.quiet(n)).sort((x, y) => x[1] - y[1])[0]
    if (next === undefined || next[0] === first) return
    this.recent = [next[0], ...this.recent.filter((one) => one !== next[0])]
    this.restage()
  }

  // Выключенный микрофон — не говорит, даже если в нём что-то слышно
  private quiet(n: number) {
    return n === OWN ? this.muted : this.spokes.get(n)?.muted === true
  }

  // Картинка человека n и экран ли это; null — её нет
  private pictureOf(n: number): { track: MediaStreamTrack; stream: MediaStream; screen: boolean } | null {
    if (n === OWN) return this.own.track === null ? null : { track: this.own.track, stream: new MediaStream([this.own.track]), screen: this.own.screen }
    const spoke = this.spokes.get(n)
    const track = spoke === undefined || spoke.picture === null ? undefined : spoke.picture.getVideoTracks()[0]
    return track === undefined ? null : { track, stream: spoke!.picture!, screen: spoke!.screen }
  }

  // Чью картинку показать тому, у кого номер viewer
  private stageFor(viewer: number) {
    for (const n of [...this.screens, ...this.recent]) {
      if (n === viewer) continue
      const picture = this.pictureOf(n)
      if (picture !== null) return { n, ...picture }
    }
    return null
  }

  // Разослать каждому его картинку, если она сменилась
  private restage() {
    for (const [n, spoke] of this.spokes) {
      const stage = spoke.able ? this.stageFor(n) : null
      const key = stage === null ? '' : stage.n + ':' + stage.screen + ':' + stage.track.id
      if (key === spoke.shown) continue
      spoke.shown = key
      void spoke.line.setVideo(stage === null ? null : stage.track, stage !== null && stage.screen)
      if (spoke.able) this.options.onSignal(n, { type: 'stage', n: stage === null ? null : stage.n, screen: stage !== null && stage.screen }, true)
    }
    const mine = this.stageFor(OWN)
    const key = mine === null ? '' : mine.n + ':' + mine.screen + ':' + mine.track.id
    if (key === this.shownOwn) return
    this.shownOwn = key
    this.options.onStage(mine === null ? { picture: null, n: null, screen: false } : { picture: mine.stream, n: mine.n, screen: mine.screen })
  }

  private tellLines() {
    this.options.onLines(Object.fromEntries([...this.spokes].map(([n, { state }]) => [n, state])))
  }

  // Рассылает, только если что-то изменилось: новый участник — тоже изменение, ему ещё ничего не говорили
  private tellVoices() {
    const quiet = [...this.spokes].filter(([, { muted }]) => muted).map(([n]) => n)
    const voices: Voices = { speaking: this.speaking, muted: this.muted ? [0, ...quiet] : quiet }
    const text = JSON.stringify([voices, [...this.spokes].map(([n, { session }]) => [n, session])])
    if (text === this.told) return
    this.told = text
    this.options.onVoices(voices)
    for (const n of this.spokes.keys()) this.options.onSignal(n, { type: 'voices', ...voices, video: true }, true)
  }
}
