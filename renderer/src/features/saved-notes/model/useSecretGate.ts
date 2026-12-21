import { useCallback, useState } from 'react'
import { fetchSecretState } from '@/entities/message'

// Пароли в «Сохранённых» открывает код-пароль Kot: один раз на 5 минут (electron/secrets.js).
// ensure('open') — пароли должны быть открыты; ensure('passcode') — код-пароль должен быть хотя бы задан (завести новый
// пароль). Если чего-то не хватает, SecretGateDialog спрашивает код. Ответ false — человек передумал
export interface SecretGate {
  ensure: (need: 'open' | 'passcode') => Promise<boolean>
  // Что сейчас спрашивают: enabled — код задан, его надо ввести; иначе его надо придумать. null — ничего.
  // length — сколько в коде знаков, null — неизвестно
  asking: { enabled: boolean; length: number | null } | null
  answer: (ok: boolean) => void
}

export function useSecretGate(): SecretGate {
  const [asking, setAsking] = useState<{ enabled: boolean; length: number | null; resolve: (ok: boolean) => void } | null>(null)
  const ensure = useCallback(async (need: 'open' | 'passcode') => {
    const state = await fetchSecretState()
    if (state.enabled && (need === 'passcode' || state.until !== null)) return true
    return new Promise<boolean>((resolve) => setAsking({ enabled: state.enabled, length: state.length ?? null, resolve }))
  }, [])
  const answer = (ok: boolean) => {
    asking?.resolve(ok)
    setAsking(null)
  }
  return { ensure, asking, answer }
}
