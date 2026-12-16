import { type CallMember, type CallSignal, type Voices } from '@/entities/call'
import { MediaLine, type LineOptions } from './mediaLine'
import { VoiceMixer } from './voiceMixer'

// Звук с одним участником: connecting — окна ищут путь; talking — идёт; lost — пропал, путь ищется заново
export type MemberLine = 'connecting' | 'talking' | 'lost'

interface Options {
  // Сообщение окну участника n. latest — важно только последнее такое
  onSignal: (n: number, data: CallSignal, latest: boolean) => void
  onLines: (lines: Record<number, MemberLine>) => void
  onVoices: (voices: Voices) => void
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
}

// Звук группового звонка у того, кто его собрал. С каждым участником своё соединение (MediaLine), голоса
// сводит VoiceMixer, а кто говорит и у кого выключен микрофон, рассылается всем: сами участники слышат
// один общий звук и отличить голоса не могут.
// Кто сейчас в звонке, решает ядро; здесь соединения подгоняются под его список
export class GroupHub {
  private readonly spokes = new Map<number, Spoke>()
  private readonly mixer: VoiceMixer
  private speaking: number[] = []
  private muted = false
  private told = ''

  // connectTime — сколько ждать звука после ответа, мс
  constructor(
    mic: MediaStream,
    private readonly connectTime: number,
    private readonly options: Options
  ) {
    this.mixer = new VoiceMixer(mic, (speaking) => {
      this.speaking = speaking
      this.tellVoices()
    })
  }

  // Разговор вдвоём стал групповым: соединение с собеседником остаётся, только слышит он теперь всех
  adopt(n: number, session: number, line: MediaLine, state: MemberLine) {
    line.handTo(this.handlers(n, session))
    line.setMicrophone(this.mixer.out(n).getAudioTracks()[0])
    this.place(n, session, line, state)
    if (line.voice !== null) this.mixer.setVoice(n, line.voice)
  }

  // Список людей изменился: с новыми соединяемся, ушедших отключаем
  sync(members: CallMember[]) {
    const here = new Map(members.filter(({ me, stage }) => !me && stage === 'active').map((member) => [member.n, member.session]))
    for (const [n, { session }] of this.spokes) if (here.get(n) !== session) this.drop(n)
    for (const [n, session] of here) {
      if (this.spokes.has(n)) continue
      const line = new MediaLine(this.mixer.out(n), null, false, this.handlers(n, session))
      this.place(n, session, line, 'connecting')
      line.offer()
    }
    this.tellLines()
    this.tellVoices()
  }

  // Сообщение окна участника n
  take(n: number, data: CallSignal) {
    const spoke = this.spokes.get(n)
    if (spoke === undefined) return
    if (data.type !== 'mic') return spoke.line.take(data)
    spoke.muted = data.on === false
    this.tellVoices()
  }

  setMicrophone(mic: MediaStream) {
    this.mixer.setMicrophone(mic)
  }

  // Организатор выключил свой микрофон или включил
  mute(muted: boolean) {
    this.muted = muted
    this.tellVoices()
  }

  close() {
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
      // В групповом звонке пока только голос
      onVideo: () => {},
      onPicture: () => {}
    }
  }

  private place(n: number, session: number, line: MediaLine, state: MemberLine) {
    const timer = state === 'talking' ? 0 : window.setTimeout(() => this.options.onLost(n, 'failed'), this.connectTime)
    this.spokes.set(n, { session, line, state, talked: state !== 'connecting', muted: false, timer })
  }

  private drop(n: number) {
    const spoke = this.spokes.get(n)!
    window.clearTimeout(spoke.timer)
    spoke.line.close()
    this.spokes.delete(n)
    this.mixer.remove(n)
    this.speaking = this.speaking.filter((one) => one !== n)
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
    for (const n of this.spokes.keys()) this.options.onSignal(n, { type: 'voices', ...voices }, true)
  }
}
