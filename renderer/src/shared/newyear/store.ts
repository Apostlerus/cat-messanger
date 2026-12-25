// Где оформление помнит своё: хранилище страницы, на телефоне — настройки программы. Его может и не быть
export const HOUR = 60 * 60 * 1000

export function recall(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Останется как было
  }
}

// Выключатель: пока человек его не трогал, он включён
export const isOn = (key: string) => recall(key) !== 'off'
