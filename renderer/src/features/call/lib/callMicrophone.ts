import { t } from '@/shared/lang'
import { Loudness } from './loudness'
import { closeMicrophone, listMicrophones, openMicrophone, saveMicrophone, savedMicrophone, SYSTEM, type MicrophoneInfo } from '@/shared/lib'

// Что показать о микрофоне
export interface MicrophoneView {
  // Из чего выбирать. Пусто, пока микрофон не понадобился или если его нет
  devices: MicrophoneInfo[]
  // Какой выбран
  current: string
  on: boolean
  // Включён, но не передаёт ничего, даже шума
  silent: boolean
}

interface Options {
  onView: (view: MicrophoneView) => void
  // Посреди звонка включился другой микрофон: звук надо брать с него. Прежний выключится после этого
  onReplace: (track: MediaStreamTrack) => Promise<void>
  // Микрофон пропал, и заменить его нечем (true) или снова нашёлся (false)
  onLost: (lost: boolean) => void
}

// Windows сообщает о подключённом устройстве несколькими вестями подряд, а микрофоном по умолчанию делает его
// чуть позже. Ждём, пока вести кончатся
const SETTLE_TIME = 500

// Микрофон на время звонка. Включает тот, что выбрал человек; если его сейчас нет — тот, что в системе.
// Следит, чтобы включён был именно он: гарнитуру подключили или вынули, в системе выбрали другой микрофон —
// звонок переходит на новый сам, перезванивать не надо
export class CallMicrophone {
  stream: MediaStream | null = null
  private view: MicrophoneView = { devices: [], current: SYSTEM, on: false, silent: false }
  private opened: MicrophoneInfo | null = null
  private loudness: Loudness | null = null
  private muted = false
  private lost = false
  private timer: number | undefined
  // Номер звонка. close() его меняет, и то, что не успело кончиться, бросает начатое
  private turn = 0
  // Включения идут по одному: выбор человека не должен перебить сам себя
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly options: Options) {}

  // Следить за подключением устройств. Возвращает отписку
  attach() {
    const { mediaDevices } = navigator
    mediaDevices.addEventListener('devicechange', this.onDevices)
    return () => mediaDevices.removeEventListener('devicechange', this.onDevices)
  }

  // Включить. Не получилось — ошибка с объяснением для человека
  open() {
    const { turn } = this
    return this.inTurn(async () => {
      const device = this.wanted(await this.list())
      // Списка нет или в нём пусто: пробуем всё равно, отказ объяснит, чего не хватает
      const stream = await openMicrophone(device === null ? SYSTEM : device.id)
      if (turn !== this.turn) return closeMicrophone(stream)
      await this.use(stream, device)
    })
  }

  close() {
    this.turn++
    window.clearTimeout(this.timer)
    if (this.loudness !== null) this.loudness.stop()
    this.loudness = null
    if (this.stream !== null) this.drop(this.stream)
    this.stream = null
    this.opened = null
    this.muted = false
    this.lost = false
    this.show({ on: false, silent: false })
  }

  // Выбрать другой. Запоминается на этом устройстве. Если новый не включился, остаётся прежний
  choose(id: string) {
    const { turn } = this
    return this.inTurn(async () => {
      if (this.stream === null) {
        saveMicrophone(id)
        return this.show({ current: id })
      }
      const before = this.view.current
      this.show({ current: id })
      try {
        const device = (await this.list()).find((one) => one.id === id) ?? null
        const stream = await openMicrophone(id)
        if (turn !== this.turn) return closeMicrophone(stream)
        saveMicrophone(id)
        await this.use(stream, device)
      } catch (err) {
        if (turn !== this.turn) return
        this.show({ current: before })
        // Прежний мог уже пропасть: тогда оставаться не с чем
        throw new Error((this.lost ? '' : t('Остался прежний микрофон. ')) + (err as Error).message)
      }
    })
  }

  mute(muted: boolean) {
    this.muted = muted
    if (this.stream !== null) for (const track of this.stream.getAudioTracks()) track.enabled = !muted
  }

  // Громкость сейчас, от 0 до 1
  readonly level = () => (this.loudness === null ? 0 : this.loudness.value)

  // ---------------------------------------------------------------- слежение

  private readonly onDevices = () => {
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(this.settle, SETTLE_TIME)
  }

  // Тот ли микрофон включён, который должен быть
  private readonly settle = () => {
    const { turn } = this
    this.inTurn(async () => {
      if (turn !== this.turn) return
      const device = this.wanted(await this.list())
      if (this.stream === null || turn !== this.turn) return
      const same = device !== null && this.opened !== null && device.id === this.opened.id && device.source === this.opened.source
      if (same && !this.lost) return
      const stream = device === null ? null : await openMicrophone(device.id).catch(() => null)
      if (turn !== this.turn) return stream === null ? undefined : closeMicrophone(stream)
      if (stream !== null) return this.use(stream, device)
      // Прежний ещё работает — разговор идёт с ним
      if (this.lost) this.options.onLost(true)
    })
  }

  // ---------------------------------------------------------------- внутри

  private async use(stream: MediaStream, device: MicrophoneInfo | null) {
    const before = this.stream
    const [track] = stream.getAudioTracks()
    this.stream = stream
    this.opened = device
    if (this.lost) this.options.onLost(false)
    this.lost = false
    track.enabled = !this.muted
    // Само такое бывает, только когда устройство вынули или отключили
    track.onended = () => {
      this.lost = true
      this.settle()
    }
    if (this.loudness !== null) this.loudness.stop()
    this.loudness = new Loudness(stream, (silent) => this.show({ silent }))
    this.show({ on: true, silent: false, current: device === null ? SYSTEM : device.id })
    if (before === null) return
    await this.options.onReplace(track)
    this.drop(before)
  }

  private drop(stream: MediaStream) {
    for (const track of stream.getAudioTracks()) track.onended = null
    closeMicrophone(stream)
  }

  private async list() {
    const devices = await listMicrophones().catch(() => [])
    this.show({ devices, ...(this.stream === null ? { current: this.wanted(devices)?.id ?? SYSTEM } : {}) })
    return devices
  }

  // Какой из этих должен быть включён
  private wanted(devices: MicrophoneInfo[]): MicrophoneInfo | null {
    const saved = savedMicrophone()
    return devices.find(({ id }) => id === saved) ?? devices.find(({ id }) => id === SYSTEM) ?? devices[0] ?? null
  }

  private inTurn(step: () => Promise<void> | void): Promise<void> {
    const done = this.queue.then(step)
    this.queue = done.catch(() => {})
    return done
  }

  private show(change: Partial<MicrophoneView>) {
    this.view = { ...this.view, ...change }
    this.options.onView(this.view)
  }
}
