import { cx } from '../lib/cx'
import s from './Switch.module.css'

// Переключатель «включено — выключено». Только вид: нажатие ловит тот, кто его держит (пункт меню, подпись)
export function Switch({ checked }: { checked: boolean }) {
  return <span className={cx(s.root, checked && s.on)} />
}
