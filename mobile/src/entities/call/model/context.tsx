// Звонок на все экраны: что сейчас с ним и открыт ли он во весь экран. Ведёт его ядро, и закрытое окно ему не мешает:
// открывшись, окно спрашивает, что идёт
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { onCoreEvent } from '@/shared/api'
import { player, recorder } from '~/shared/native'
import { fetchTalk } from '../api/callApi'
import { type PhoneCall } from './types'

interface Talk {
  state: PhoneCall | null
  // Есть что показать: звонок, его итог или почему позвонить не вышло
  present: boolean
  // Звонок начинается или идёт: второй не начать
  calling: boolean
  open: boolean
  setOpen: (open: boolean) => void
}

const Context = createContext<Talk | null>(null)

export function CallProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PhoneCall | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    // Ответ на вопрос мог отстать от события
    let told = false
    const stop = onCoreEvent(({ event, data }) => {
      if ((event as string) !== 'talk') return
      told = true
      setState(data)
    })
    fetchTalk().then((now) => told || setState(now), () => {})
    return stop
  }, [])

  const present = state !== null && (state.opening || state.call !== null || state.error !== null)
  const stage = state === null || state.call === null ? null : state.call.stage
  const calling = state !== null && (state.opening || (stage !== null && stage !== 'ended'))

  // Новый звонок сразу во весь экран. Свернул его человек — так и останется, пока не начнётся другой
  const before = useRef({ present: false, stage })
  useEffect(() => {
    const last = before.current
    before.current = { present, stage }
    if (present && (!last.present || (stage === 'incoming' && last.stage !== 'incoming'))) setOpen(true)
  }, [present, stage])

  // Голосовые замолкают, а запись останавливается, но не пропадает: микрофон нужен разговору
  useEffect(() => {
    if (!calling) return
    recorder.hold()
    void player.pause().catch(() => {})
  }, [calling])

  const value = useMemo(() => ({ state, present, calling, open: present && open, setOpen }), [state, present, calling, open])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useCall(): Talk {
  const value = useContext(Context)
  if (value === null) throw new Error('Экран открыт вне CallProvider')
  return value
}
