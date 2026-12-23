import { useCallback, useEffect, useState } from 'react'
import { onCoreEvent } from '@/shared/api'
import { LANG } from '@/shared/lang'
import { allowUpdate, checkUpdate, downloadUpdate, fetchUpdate, restartToUpdate, skipUpdate, unskipUpdate } from '../api/updateApi'
import { type UpdateInfo } from './types'

const NOTHING: UpdateInfo = { state: 'none', version: null, notes: '', shell: false, done: 0, total: 0 }

// «Позже»: о какой версии и до какого времени не напоминать. Хранится на этом устройстве и переживает перезапуск
const LATER_KEY = 'kot.update.later'
export const LATER_MS = 24 * 60 * 60 * 1000

interface Later {
  version: string
  until: number
}

function readLater(): Later | null {
  try {
    const value = JSON.parse(localStorage.getItem(LATER_KEY) || 'null')
    return value !== null && typeof value.version === 'string' && typeof value.until === 'number' ? value : null
  } catch {
    return null
  }
}

// Слова о версии — на языке окна. Перевод к выпуску приложить могли забыть, тогда русские
const inMyWords = (info: UpdateInfo): UpdateInfo => (LANG === 'en' && info.notesEn ? { ...info, notes: info.notesEn } : info)

// Новая версия приложения для страницы: что о ней известно, отложена ли она и что с ней сделать
export function useUpdate() {
  const [info, setInfo] = useState<UpdateInfo>(NOTHING)
  const [later, setLater] = useState<Later | null>(readLater)
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Когда последний раз проверяли по кнопке: null — по кнопке не проверяли
  const [checked, setChecked] = useState<number | null>(null)

  useEffect(() => {
    const off = onCoreEvent((message) => {
      if (message.event === 'update') setInfo(message.data)
    })
    fetchUpdate().then(setInfo, () => {})
    return off
  }, [])

  // День прошёл, а Kot всё это время работал: плашка возвращается сама
  useEffect(() => {
    if (later === null || later.until <= now) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(later.until - now + 1000, 6 * 60 * 60 * 1000))
    return () => clearTimeout(timer)
  }, [later, now])

  const act = useCallback(async (action: () => Promise<unknown>) => {
    setError(null)
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }, [])

  const restart = useCallback(() => act(restartToUpdate), [act])

  // Напомнить через день. Готовая версия при этом встанет при следующем запуске Kot, как и раньше
  const postpone = useCallback(() => {
    if (info.version === null) return
    const value = { version: info.version, until: Date.now() + LATER_MS }
    try {
      localStorage.setItem(LATER_KEY, JSON.stringify(value))
    } catch {}
    setError(null)
    setLater(value)
    setNow(Date.now())
  }, [info.version])

  const skip = useCallback(() => act(async () => setInfo(await skipUpdate())), [act])
  const download = useCallback(() => act(async () => setInfo(await downloadUpdate())), [act])
  const allow = useCallback(() => act(allowUpdate), [act])
  const unskip = useCallback(() => act(async () => setInfo(await unskipUpdate())), [act])
  const check = useCallback(
    () =>
      act(async () => {
        setInfo(await checkUpdate())
        setChecked(Date.now())
      }),
    [act]
  )

  // Плашку прячем, пока версия отложена «на потом» или пропущена совсем
  const hidden = info.state === 'skipped' || (later !== null && later.version === info.version && later.until > now)

  return { info: inMyWords(info), hidden, error, busy, checked, restart, postpone, skip, unskip, check, download, allow }
}

export type Update = ReturnType<typeof useUpdate>
