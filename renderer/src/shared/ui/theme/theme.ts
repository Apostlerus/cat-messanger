// Тема оформления: светлая или тёмная («ночной режим»).
// Пока человек не выбрал сам, тема берётся из настроек системы. Выбор запоминается на этом устройстве,
// в хранилище страницы; в ядро и на другие устройства он не попадает

export type Theme = 'light' | 'dark'

const KEY = 'messenger.theme'

function stored(): Theme | null {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

const system = (): Theme => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

export const currentTheme = (): Theme => stored() ?? system()

// Тему читают токены (tokens.css): по признаку data-theme у корня страницы
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // Хранилище недоступно: тема продержится до закрытия окна
  }
  applyTheme(theme)
}

// Сообщает о смене темы в системе, пока человек не выбрал свою. Возвращает отписку
export function watchSystem(listener: (theme: Theme) => void): () => void {
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if (stored() === null) listener(system())
  }
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
