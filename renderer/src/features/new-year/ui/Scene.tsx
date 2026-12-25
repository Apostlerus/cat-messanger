import { type CSSProperties, type ReactNode } from 'react'
import { SNOW, snowTile, svgAddress, SWAY, TURNS, useNewYear, type SnowLayer } from '@/shared/newyear'
import { cx } from '@/shared/ui'
import { useShow } from '../model/useShow'
import { useWatching } from '../model/useWatching'
import { Fireworks } from './Fireworks'
import s from './Scene.module.css'

interface Props {
  // Просторное место: сугроб внизу повыше
  tall?: boolean
  // Гирлянда наверху и салют в полночь. Под замком и при первом запуске их нет
  lights?: boolean
  // Сейчас всё это закрыто видео звонка
  covered?: boolean
  children: ReactNode
}

// Место с обоями, где в новогодние дни зима. Она лежит позади содержимого и нажатий не ловит, а в остальные дни её нет
export function Scene({ tall = false, lights = true, covered = false, children }: Props) {
  const { look } = useNewYear()
  return (
    <div className={s.scene}>
      {look && <Winter tall={tall} lights={lights} covered={covered} />}
      {children}
    </div>
  )
}

function Winter({ tall, lights, covered }: { tall: boolean; lights: boolean; covered: boolean }) {
  const { snow, come } = useNewYear()
  // Снег идёт и лампочки мерцают, только пока человек смотрит в окно: иначе Kot грел бы видеокарту под чужой игрой
  const watching = useWatching()
  const show = useShow(lights && !covered, come)
  return (
    <div className={cx(s.winter, tall && s.tall, (!watching || covered) && s.still)} aria-hidden="true" data-testid="winter">
      {snow && SNOW.map((layer) => <Snow key={layer.size} layer={layer} />)}
      {show !== null && <Fireworks since={show} />}
      <span className={s.drift} />
      {lights && (
        <>
          <span className={s.garland} />
          {TURNS.map((turn) => (
            <span key={turn} className={cx(s.glow, s['glow-' + turn])} />
          ))}
        </>
      )}
    </div>
  )
}

const tiles = new Map<SnowLayer, string>()
function tileOf(layer: SnowLayer): string {
  const known = tiles.get(layer) ?? 'url("' + svgAddress(snowTile(layer)) + '")'
  tiles.set(layer, known)
  return known
}

// Слой снега выше места на одну плитку и опускается ровно на неё: где кончилось, там и началось
function Snow({ layer }: { layer: SnowLayer }) {
  return (
    <span className={s.snow} style={{ '--tile': layer.size + 'px', '--sway': SWAY + 'px', animationDuration: layer.sway + 's' } as CSSProperties}>
      <span className={s.flakes} style={{ backgroundImage: tileOf(layer), animationDuration: layer.fall + 's' }} />
    </span>
  )
}
