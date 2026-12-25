import { onWatching } from '@/shared/lib'
import { checkNewYear, driftTile, followNewYear, garlandTile, glowTile, LOOKS, newYear, patternTile, svgAddress, TILE, TURNS, watchNewYear } from '@/shared/newyear'

const STYLE = 'new-year'
const picture = (svg: string) => 'url("' + svgAddress(svg) + '")'

// Зимние цвета четырёх тем и рисунки в этих цветах. Как и обычные (shared/ui/theme/tokens.css), они объявлены и для окна,
// и для образцов в настройках
function css(): string {
  const themes = Object.entries(LOOKS).map(([name, look]) => {
    const { angle, stops } = look.sky
    const values = {
      '--winter-sky': `linear-gradient(${angle}deg, ${stops.map(([color, at]) => color + ' ' + at * 100 + '%').join(', ')})`,
      '--winter-edge': look.edge,
      '--winter-pattern': picture(patternTile(look.ink)),
      '--winter-drift': picture(driftTile(look.drift)),
      '--winter-snow': look.snow,
      '--winter-garland': picture(garlandTile(look.wire, look.bulbs)),
      ...Object.fromEntries(TURNS.map((turn) => ['--winter-glow-' + turn, picture(glowTile(turn, look.glow, look.bulbs))]))
    }
    const lines = Object.entries(values).map(([key, value]) => key + ': ' + value + ';')
    return `[data-season][data-theme='${name}'], [data-season] [data-theme='${name}'] { ${lines.join(' ')} }`
  })
  return [
    ...themes,
    // Зимним становится только фон «Как у темы»: другой человек выбрал сам, и он остаётся каким был
    `[data-season]:not([data-wallpaper]), [data-season] [data-wallpaper='theme'] {
      --wallpaper: var(--winter-sky); --wallpaper-edge: var(--winter-edge);
      --wallpaper-pattern: var(--winter-pattern); --wallpaper-pattern-size: ${TILE.map((side) => side + 'px').join(' ')};
    }`,
    // Кружки тем в настройках
    `[data-season] [data-theme] { --wallpaper-theme: var(--winter-sky); }`
  ].join('\n')
}

// Стили делаются, только когда они понадобились: остальные одиннадцать месяцев окно о них не знает
function show() {
  const root = document.documentElement
  if (!newYear().look) return void delete root.dataset.season
  if (document.getElementById(STYLE) === null) {
    const style = document.createElement('style')
    style.id = STYLE
    style.textContent = css()
    document.head.append(style)
  }
  root.dataset.season = 'new-year'
}

// Зовётся один раз, до первой отрисовки: иначе окно мигнуло бы обычным фоном
export function startNewYear() {
  watchNewYear(show)
  show()
  followNewYear()
  // Компьютер мог проспать полночь, а человек — перевести часы: вернувшись в окно, он видит уже то, что надо
  onWatching(checkNewYear)
}
