import { useCallback, useState } from 'react'

// Действие, которое может не получиться: запрос к ядру из формы или по кнопке.
// Пока оно идёт, busy — true (кнопку держат выключенной); отказ попадает в error текстом для человека
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // done вызывается с результатом, только если действие удалось
  const run = useCallback(async <T>(action: () => Promise<T>, done?: (value: T) => void) => {
    setBusy(true)
    setError(null)
    try {
      const value = await action()
      if (done !== undefined) done(value)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }, [])

  return { busy, error, run }
}

// run отдельно, чтобы его можно было передать вниз, не передавая весь набор
export type RunAction = ReturnType<typeof useAction>['run']
