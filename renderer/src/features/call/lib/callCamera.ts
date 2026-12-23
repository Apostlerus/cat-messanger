import { t } from '@/shared/lang'
import { closeCamera, listCameras, openCamera, saveCamera, savedCamera, type CameraInfo } from '@/shared/lib'

// Что показать о камере
export interface CameraView {
  // Из чего выбирать. Пусто, пока камера не понадобилась или если её нет
  devices: CameraInfo[]
  // Какая выбрана
  current: string
  on: boolean
  // Включается
  opening: boolean
  // Не включилась: человеку, возможно, нужна другая
  failed: boolean
  // Картинка с неё; null — выключена
  stream: MediaStream | null
}

interface Options {
  onView: (view: CameraView) => void
  // Картинку надо брать отсюда; null — камера выключена
  onTrack: (track: MediaStreamTrack | null) => void
  // Камеру вынули или отключили
  onLost: () => void
}

// Камера на время звонка. Включается, только когда человек сам нажал на кнопку, и выключается по-настоящему:
// её огонёк гаснет. Если она пропала, другая вместо неё сама не включается, в отличие от микрофона:
// человек не ждёт, что его вдруг покажет камера, о которой он забыл
export class CallCamera {
  private view: CameraView = { devices: [], current: '', on: false, opening: false, failed: false, stream: null }
  // Номер включения. Новое включение и close() его меняют, и то, что не успело кончиться, бросает начатое
  private turn = 0

  constructor(private readonly options: Options) {}

  // Следить за подключением устройств: список для выбора меняется сам. Возвращает отписку
  attach() {
    const { mediaDevices } = navigator
    const onDevices = () => {
      if (this.view.devices.length > 0 || this.view.on) this.list().catch(() => {})
    }
    mediaDevices.addEventListener('devicechange', onDevices)
    return () => mediaDevices.removeEventListener('devicechange', onDevices)
  }

  get track(): MediaStreamTrack | null {
    const { stream } = this.view
    return stream === null ? null : stream.getVideoTracks()[0]
  }

  // Включить ту, что выбрал человек; если её сейчас нет — первую из подключённых. Не получилось — ошибка
  // с объяснением для человека. Отвечает, включилась ли: пока она включалась, могли передумать
  open(): Promise<boolean> {
    return this.turnOn(savedCamera())
  }

  // Выбрать другую. Запоминается на этом устройстве. Если новая не включилась, остаётся прежняя
  async choose(id: string) {
    if (!this.view.on) {
      saveCamera(id)
      return this.show({ current: id })
    }
    const before = this.view.current
    this.show({ current: id })
    try {
      if (await this.turnOn(id)) saveCamera(id)
    } catch (err) {
      this.show({ current: before })
      throw new Error(t('Осталась прежняя камера. {message}', { message: (err as Error).message }))
    }
  }

  close() {
    this.turn++
    const { stream } = this.view
    this.show({ on: false, opening: false, failed: false, stream: null })
    if (stream === null) return
    this.drop(stream)
    this.options.onTrack(null)
  }

  // ---------------------------------------------------------------- внутри

  private async turnOn(id: string | null): Promise<boolean> {
    const turn = ++this.turn
    this.show({ opening: true, failed: false })
    try {
      const devices = await this.list()
      const device = devices.find((one) => one.id === id) ?? devices[0] ?? null
      // Списка нет или в нём пусто: пробуем всё равно, отказ объяснит, чего не хватает
      const stream = await openCamera(device === null ? null : device.id)
      if (turn !== this.turn) {
        closeCamera(stream)
        return false
      }
      const before = this.view.stream
      const [track] = stream.getVideoTracks()
      // Само такое бывает, только когда устройство вынули или отключили
      track.onended = () => {
        this.close()
        this.options.onLost()
      }
      this.show({ on: true, opening: false, stream, current: device === null ? '' : device.id })
      this.options.onTrack(track)
      if (before !== null) this.drop(before)
      return true
    } catch (err) {
      if (turn !== this.turn) return false
      this.show({ opening: false, failed: !this.view.on })
      throw err
    }
  }

  private drop(stream: MediaStream) {
    for (const track of stream.getTracks()) track.onended = null
    closeCamera(stream)
  }

  private async list() {
    const devices = await listCameras().catch(() => [])
    const { current, on } = this.view
    const known = on ? current : (savedCamera() ?? '')
    this.show({ devices, current: devices.some(({ id }) => id === known) || devices.length === 0 ? known : devices[0].id })
    return devices
  }

  private show(change: Partial<CameraView>) {
    this.view = { ...this.view, ...change }
    this.options.onView(this.view)
  }
}
