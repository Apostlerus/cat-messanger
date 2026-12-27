import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent, type RefObject } from 'react'

// Увеличенная картинка: во сколько раз и на сколько её середина сдвинута от середины окна. У целой — 1 и 0
interface View {
  zoom: number
  x: number
  y: number
  // Что приближали последним: место окна (x, y) и место картинки под ним, оба от середины. Картинку сдвинули — его нет
  aim?: { x: number; y: number; onX: number; onY: number }
}
const WHOLE: View = { zoom: 1, x: 0, y: 0 }

// Щелчок колёсика (100 точек) и «+» приближают в STEP раз. Щипок на тачпаде приходит колёсиком с Ctrl, мелкими шагами:
// точек в нём меньше, а весят они больше. Стрелка двигает увеличенную картинку на долю окна WALK
const STEP = 1.25
const PINCH = 0.01
const SMALL = 50
const WALK = 0.15
const ARROWS: Partial<Record<string, [x: number, y: number]>> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
// Ближе этого рука дрогнула, а не повела картинку
const SLOP = 4

const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value))

// Увеличение картинки во всё окно: колёсиком или щипком, двигают её мышью, с клавиатуры — «+», «−», «0» и стрелками.
// Правила те же, что у телефона (ZoomView.kt): место под указателем под ним и остаётся, а края картинки внутрь окна
// не заходят. held — поверх открыто меню, картинка ждёт
export function useZoom(box: RefObject<HTMLElement | null>, picture: RefObject<HTMLImageElement | null>, held: boolean) {
  const [view, setView] = useState(WHOLE)
  const [moving, setMoving] = useState(false)
  // Где держат картинку. led — её повели: щелчок, которым это кончится, ничего не нажимает
  const grip = useRef<{ x: number; y: number } | null>(null)
  const led = useRef(false)
  const enlarged = view.zoom > 1

  // Ставит картинку не дальше, чем пускает её край. most — крупнее уже незачем
  const put = useCallback(
    (next: (now: View, most: number) => View) => {
      const [img, room] = [picture.current, box.current]
      if (img === null || room === null || img.offsetWidth === 0) return
      // Размеры картинки, вписанной в окно: увеличение их не меняет
      const [wide, tall, across, down] = [img.offsetWidth, img.offsetHeight, room.clientWidth, room.clientHeight]
      const full = Math.max(across / wide, down / tall)
      const most = full >= 2 ? full * 2 : 5
      setView((now) => {
        const { zoom, x, y, aim } = next(now, most)
        if (zoom < 1.01) return WHOLE
        return { zoom, x: clamp(x, Math.max(0, (wide * zoom - across) / 2)), y: clamp(y, Math.max(0, (tall * zoom - down) / 2)), aim }
      })
    },
    [box, picture]
  )
  // Приблизить в times раз к месту (x, y): оно отсчитано от середины окна. Пока картинка не шире окна, она стоит
  // посередине, и место из-под указателя уходит. Поэтому помним, к чему шли, пока указатель не сдвинут: картинка наверстает
  const grow = useCallback(
    (times: number, x = 0, y = 0) =>
      put((now, most) => {
        const zoom = Math.min(most, now.zoom * times)
        const last = now.aim
        const aim = last !== undefined && Math.hypot(last.x - x, last.y - y) < SLOP ? last : { x, y, onX: (x - now.x) / now.zoom, onY: (y - now.y) / now.zoom }
        return { zoom, x: x - aim.onX * zoom, y: y - aim.onY * zoom, aim }
      }),
    [put]
  )

  useEffect(() => {
    const el = box.current
    if (el === null || held) return
    const onWheel = (evt: WheelEvent) => {
      evt.preventDefault()
      const at = el.getBoundingClientRect()
      const pinched = evt.ctrlKey && Math.abs(evt.deltaY) < SMALL
      const times = pinched ? Math.exp(-evt.deltaY * PINCH) : STEP ** (-evt.deltaY / 100)
      grow(times, evt.clientX - at.left - at.width / 2, evt.clientY - at.top - at.height / 2)
    }
    // Другое окно — другие размеры: начинаем с целой картинки
    const onResize = () => setView(WHOLE)
    // React слушает колёсико, не умея его отменить, поэтому сами
    el.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('resize', onResize)
    return () => {
      el.removeEventListener('wheel', onWheel)
      window.removeEventListener('resize', onResize)
    }
  }, [box, held, grow])

  const drop = () => {
    grip.current = null
    setMoving(false)
  }

  return {
    enlarged,
    moving,
    style: enlarged ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` } : undefined,
    // Клавиши слоя (useLayer): true — разобрались
    onKey: (evt: KeyboardEvent): boolean => {
      if (evt.ctrlKey || evt.altKey || evt.metaKey) return false
      const arrow = ARROWS[evt.key]
      if (evt.key === '+' || evt.key === '=') grow(STEP)
      else if (evt.key === '-') grow(1 / STEP)
      else if (evt.key === '0') setView(WHOLE)
      else if (arrow !== undefined && enlarged) {
        const { clientWidth, clientHeight } = box.current!
        put((now) => ({ zoom: now.zoom, x: now.x + arrow[0] * clientWidth * WALK, y: now.y + arrow[1] * clientHeight * WALK }))
      } else return false
      return true
    },
    // Щелчок по картинке. true — он потрачен: картинку вели или вернули целиком, закрывать её рано
    onPress: (): boolean => {
      if (!led.current && !enlarged) return false
      if (!led.current) setView(WHOLE)
      led.current = false
      return true
    },
    hold: {
      onPointerDown: (evt: PointerEvent<HTMLElement>) => {
        led.current = false
        if (!enlarged || held || evt.button !== 0) return
        try {
          evt.currentTarget.setPointerCapture(evt.pointerId)
        } catch {
          // Указатель уже ушёл: картинку поведут, пока он над окном
        }
        grip.current = { x: evt.clientX, y: evt.clientY }
      },
      onPointerMove: (evt: PointerEvent<HTMLElement>) => {
        if (grip.current === null) return
        const [dx, dy] = [evt.clientX - grip.current.x, evt.clientY - grip.current.y]
        if (!led.current && Math.hypot(dx, dy) < SLOP) return
        led.current = true
        setMoving(true)
        grip.current = { x: evt.clientX, y: evt.clientY }
        put((now) => ({ zoom: now.zoom, x: now.x + dx, y: now.y + dy }))
      },
      onPointerUp: drop,
      onPointerCancel: drop,
      // Целую картинку браузер даёт утащить в папку, увеличенную ведут внутри окна
      onDragStart: (evt: DragEvent<HTMLElement>) => {
        if (enlarged) evt.preventDefault()
      }
    }
  }
}
