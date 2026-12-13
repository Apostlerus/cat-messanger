import { useCallback, useEffect, useState } from 'react'
import { onCoreEvent } from '@/shared/api'
import { fetchUpdate, restartToUpdate } from '../api/updateApi'
import { type UpdateInfo } from './types'

const NOTHING: UpdateInfo = { state: 'none', version: null, notes: '' }

// Новая версия приложения для страницы: что о ней известно, отложена ли она и как в неё перезапуститься
export function useUpdate() {
  const [info, setInfo] = useState<UpdateInfo>(NOTHING)
  // Версия, о которой человек сказал «Позже»: до следующего запуска о ней не напоминаем
  const [postponed, setPostponed] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const off = onCoreEvent((message) => {
      if (message.event === 'update') setInfo(message.data)
    })
    fetchUpdate().then(setInfo, () => {})
    return off
  }, [])

  const restart = useCallback(() => {
    setError(null)
    restartToUpdate().catch((err: Error) => setError(err.message))
  }, [])

  const postpone = useCallback(() => {
    setError(null)
    setPostponed(info.version)
  }, [info.version])

  return { info, hidden: info.version === postponed, error, restart, postpone }
}

export type Update = ReturnType<typeof useUpdate>
