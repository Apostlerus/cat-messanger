import { useEffect, useRef } from 'react'
import { type ChatInfo } from '@/entities/chat'
import { playSound } from '@/shared/sound'

// Чаще этого звук сообщения не повторяется: пачка пришедших разом сообщений звучит один раз, в миллисекундах
const GAP = 1500

// Звук нового сообщения. Звучит, когда чат не перед глазами: окно свёрнуто, спрятано, не в фокусе,
// открыт другой чат или переписку закрыл звонок. Свои сообщения (в том числе с других своих устройств),
// события групп и подгруженная история не звучат. Первое чтение списка — тоже: это не новые сообщения
export function useMessageSound(chats: ChatInfo[], activeId: string | null, covered: boolean) {
  // Последнее известное сообщение каждого чата: по нему видно, что пришло новое
  const seen = useRef<Map<string, number> | null>(null)
  const playedAt = useRef(0)
  // Что открыто сейчас: эффект ниже не должен срабатывать от смены чата, только от новых сообщений
  const view = useRef({ activeId, covered })
  view.current = { activeId, covered }

  useEffect(() => {
    const previous = seen.current
    const next = new Map<string, number>()
    for (const chat of chats) next.set(chat.id, chat.last === null ? 0 : chat.last.at)
    seen.current = next
    if (previous === null) return

    const fresh = chats.filter((chat) => {
      const last = chat.last
      if (last === null || last.mine || last.history || last.event !== null) return false
      const before = previous.get(chat.id) ?? chat.formerly.reduce((max, id) => Math.max(max, previous.get(id) ?? 0), 0)
      return last.at > before
    })
    if (fresh.length === 0) return
    const front = document.visibilityState === 'visible' && document.hasFocus()
    const inView = (chat: ChatInfo) => front && !view.current.covered && (chat.id === view.current.activeId || chat.formerly.includes(view.current.activeId ?? ''))
    if (fresh.every(inView)) return
    if (Date.now() - playedAt.current < GAP) return
    playedAt.current = Date.now()
    playSound('message')
  }, [chats])
}
