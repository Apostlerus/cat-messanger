// Тема оформления: светлая, тёмная («ночной режим»), «Манул» (светлая, песочная) и «Буся» (тёмная, сине-серая).
// Пока человек не выбрал сам, тема идёт за настройкой Windows: светлая или тёмная. Выбор запоминается на этом
// устройстве, в хранилище страницы; в ядро и на другие устройства он не попадает

export type Theme = 'light' | 'dark' | 'manul' | 'busya'
// Что выбрал человек: одну из тем или «как в Windows»
export type ThemeChoice = Theme | 'system'

export const THEMES: Theme[] = ['light', 'dark', 'manul', 'busya']

// Имя ключа осталось от первых версий: под ним уже лежит выбор «светлая» или «тёмная»
const KEY = 'messenger.theme'

const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme)

function stored(): Theme | null {
  try {
    const value = localStorage.getItem(KEY)
    return isTheme(value) ? value : null
  } catch {
    return null
  }
}

const system = (): Theme => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

export const currentChoice = (): ThemeChoice => stored() ?? 'system'

// Какая тема получится из выбора
export const themeOf = (choice: ThemeChoice): Theme => (choice === 'system' ? system() : choice)

export const currentTheme = (): Theme => themeOf(currentChoice())

// Тему читают токены (tokens.css): по признаку data-theme у корня страницы
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
}

export function saveTheme(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {
    // Хранилище недоступно: тема продержится до закрытия окна
  }
  applyTheme(themeOf(choice))
}

// Сообщает о смене темы в Windows, пока человек не выбрал свою. Возвращает отписку
export function watchSystem(listener: (theme: Theme) => void): () => void {
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if (stored() === null) listener(system())
  }
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
