import { useEffect, useState } from 'react'
import { copySecret, readSecret } from '@/entities/message'
import { copyToClipboard, onCoreEvent } from '@/shared/api'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { type SecretGate } from './useSecretGate'

// Сколько стоит подпись «Скопирован»
const NOTE_TIME = 6000

// Пароль на карточке: показать и скопировать после код-пароля. Показанный прячется, когда время вышло.
// Скопированный стирает из буфера обмена тот, кто его туда положил (electron/secrets.js)
export function useSecretNote(chatId: string, pos: number, login: string, ensure: SecretGate['ensure']) {
  const { busy, error, run } = useAction()
  const [shown, setShown] = useState<{ password: string; note: string } | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(
    () =>
      onCoreEvent((message) => {
        if (message.event === 'secrets' && message.data.until === null) setShown(null)
      }),
    []
  )
  useEffect(() => {
    if (note === null) return
    const timer = window.setTimeout(() => setNote(null), NOTE_TIME)
    return () => window.clearTimeout(timer)
  }, [note])

  return {
    busy,
    error,
    // Открытый пароль и заметка к нему; null — спрятаны
    shown,
    // Что сейчас скопировали
    note,
    toggle: () =>
      shown !== null
        ? setShown(null)
        : run(async () => {
            if (await ensure('open')) setShown(await readSecret(chatId, pos))
          }),
    copy: () =>
      run(async () => {
        if (!(await ensure('open'))) return
        const { wipe } = await copySecret(chatId, pos)
        setNote(t('Пароль скопирован. Через {wipe} секунд сотрётся из буфера обмена', { wipe: Math.round(wipe / 1000) }))
      }),
    copyLogin: () =>
      run(async () => {
        await copyToClipboard(login)
        setNote(t('Логин скопирован'))
      })
  }
}
