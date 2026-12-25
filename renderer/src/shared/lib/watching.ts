// Смотрит ли человек в окно: оно выбрано и его видно. Свёрнутое окно и окно, целиком закрытое другим, страница считает
// невидимым. Одного «выбрано» мало: у закрытого другим окном оно может оставаться
export const isWatching = () => document.visibilityState === 'visible' && document.hasFocus()

// Сообщать, когда это могло перемениться. Возвращает отписку
export function onWatching(listener: () => void): () => void {
  window.addEventListener('focus', listener)
  window.addEventListener('blur', listener)
  document.addEventListener('visibilitychange', listener)
  return () => {
    window.removeEventListener('focus', listener)
    window.removeEventListener('blur', listener)
    document.removeEventListener('visibilitychange', listener)
  }
}
