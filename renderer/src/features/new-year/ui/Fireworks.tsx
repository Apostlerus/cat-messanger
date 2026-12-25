import { useMemo, type CSSProperties } from 'react'
import { BURST_MS, burstPicture, BURSTS, LOOKS, RISE_MS, rocketPicture, SHOTS, svgAddress } from '@/shared/newyear'
import { currentTheme } from '@/shared/ui'
import s from './Fireworks.module.css'

const picture = (svg: string) => 'url("' + svgAddress(svg) + '")'

// Салют: ракеты взлетают одна за другой, каждая вспыхивает своим цветом — из лампочек гирлянды.
// since — сколько миллисекунд он уже идёт: перешли в другой чат, и он продолжается с того же места
export function Fireworks({ since }: { since: number }) {
  // Цвета — той темы, с которой салют начался
  const pictures = useMemo(() => Array.from({ length: BURSTS }, (_, kind) => picture(burstPicture(kind, LOOKS[currentTheme()].bulbs))), [])
  const rocket = useMemo(() => picture(rocketPicture()), [])
  return SHOTS.map(({ x, y, size, rise, burst }, i) => (
    <span key={i} className={s.shot} style={{ '--x': x, '--y': y, '--size': size + 'px' } as CSSProperties}>
      <span className={s.rocket} style={{ backgroundImage: rocket, animationDuration: RISE_MS + 'ms', animationDelay: rise - since + 'ms' }} />
      <span className={s.burst} style={{ backgroundImage: pictures[i % BURSTS], animationDuration: BURST_MS + 'ms', animationDelay: burst - since + 'ms' }} />
    </span>
  ))
}
