import { chooseScreenSource } from '@/entities/call'
import { t } from '@/shared/lang'

// Что показать о показе экрана
export interface ScreenView {
  on: boolean
  // Включается
  opening: boolean
  // Что показывают: «Весь экран», «Экран 2» или название окна
  name: string
  // Картинка, которая уходит собеседнику; null — показа нет
  stream: MediaStream | null
}

interface Options {
  onView: (view: ScreenView) => void
  // Собеседнику надо слать эту картинку; null — показ кончился
  onTrack: (track: MediaStreamTrack | null) => void
  // Показ кончился сам: окно закрыли или монитор отключили
  onEnded: () => void
}

// Какую картинку просить. Экран важно видеть чётко, а не плавно: на нём текст. Больше 1920×1080 не просим,
// крупный монитор Chromium уменьшит сам. Числа выбраны по замерам (docs/decisions.md, «показ экрана»)
const PICTURE = { width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 15 } }

// Почему показ не начался. Ключ — имя ошибки браузера
const REFUSALS: Record<string, string> = {
  NotAllowedError: t('Показать экран не получилось: система не дала его снять'),
  NotReadableError: t('Показать экран не получилось: система не дала его снять'),
  AbortError: t('Это окно показать не получилось: возможно, его уже закрыли')
}

// Показ экрана на время звонка. Что показать, человек выбирает сам, в окне выбора (ScreenPicker). Картинка
// идёт собеседнику на место камеры: камера и экран по очереди. Звук компьютера не передаётся
export class CallScreen {
  private view: ScreenView = { on: false, opening: false, name: '', stream: null }
  // Номер включения. Новое включение и close() его меняют, и то, что не успело кончиться, бросает начатое
  private turn = 0

  constructor(private readonly options: Options) {}

  get track(): MediaStreamTrack | null {
    const { stream } = this.view
    return stream === null ? null : stream.getVideoTracks()[0]
  }

  // Начать показ того, что выбрал человек, или показывать теперь другое. Отвечает, начался ли он:
  // пока он включался, могли передумать. Не получилось — ошибка с объяснением для человека
  async open(id: string): Promise<boolean> {
    const turn = ++this.turn
    this.show({ opening: true })
    try {
      const { name } = await chooseScreenSource(id)
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: PICTURE, audio: false }).catch((err: DOMException) => {
        throw new Error(REFUSALS[err.name] ?? t('Показать экран не получилось: {message}', { message: err.message }))
      })
      const [track] = stream.getVideoTracks()
      if (turn !== this.turn) {
        stop(stream)
        return false
      }
      // Подсказка сжатию: беречь чёткость мелких деталей, а не плавность
      track.contentHint = 'detail'
      track.onended = () => {
        this.close()
        this.options.onEnded()
      }
      const before = this.view.stream
      this.show({ on: true, opening: false, name, stream })
      this.options.onTrack(track)
      if (before !== null) stop(before)
      return true
    } catch (err) {
      if (turn !== this.turn) return false
      this.show({ opening: false })
      throw err
    }
  }

  close() {
    this.turn++
    const { stream } = this.view
    this.show({ on: false, opening: false, name: '', stream: null })
    if (stream === null) return
    stop(stream)
    this.options.onTrack(null)
  }

  private show(change: Partial<ScreenView>) {
    this.view = { ...this.view, ...change }
    this.options.onView(this.view)
  }
}

function stop(stream: MediaStream) {
  for (const track of stream.getTracks()) {
    track.onended = null
    track.stop()
  }
}
