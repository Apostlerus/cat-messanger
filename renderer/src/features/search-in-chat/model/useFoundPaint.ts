import { useEffect, useMemo, type RefObject } from 'react'
import { clearFound, paintFound } from '../lib/paint'
import { termsOf } from '../lib/terms'

// Подсветка найденного в ленте. version меняется, когда лента перерисована (новые записи, подгрузка раньше):
// подсветка ставится заново на то, что сейчас на экране
export function useFoundPaint(
  root: RefObject<HTMLElement | null>,
  found: { query: string; positions: number[] } | null,
  current: number | null,
  version: unknown
) {
  const terms = useMemo(() => (found === null ? [] : termsOf(found.query)), [found])
  const positions = useMemo(() => new Set(found === null ? [] : found.positions), [found])
  useEffect(() => {
    paintFound(root.current, terms, positions, current)
  }, [root, terms, positions, current, version])
  // Закрыли поиск или чат — подсветки нет
  useEffect(() => clearFound, [])
}
