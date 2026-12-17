import { useEffect, useRef } from 'react'
import { type ChatInfo } from '@/entities/chat'
import { playSound } from '@/shared/sound'

// Чаще этого звук сообщения не повторяется: пачка пришедших разом сообщений звучит один раз, в миллисекундах
const GAP = 1500

// Звук нового сообщения. Звучит, когда чат не перед глазами: окно свёрнуто, спрятано, не в фокусе,
// открыт другой чат или переписку закрыл звонок. Свои сообщения (в том числе с других своих устройств),
// события групп и подгруженная история не звучат. Первое чтение списка — тоже: это не новые сообщения.
// muted — своё состояние «Не беспокоить»: сообщения приходят молча
export function useMessageSound(chats: ChatInfo[], activeId: string | null, covered: boolean, muted: boolean) {
  // Последнее известное сообщение каждого чата: по нему видно, что пришло новое
  const seen = useRef<Map<string, number> | null>(null)
  const playedAt = useRef(0)
  // Что открыто сейчас: эффект ниже не должен срабатывать от смены чата, только от новых сообщений
  const view = useRef({ activeId, covered, muted })
  view.current = { activeId, covered, muted }

  useEffect(() => {
    // Пустой список — ещё не прочитанный: с него не начинаем, иначе первое настоящее чтение прозвучало бы
    if (seen.current === null && chats.length === 0) return
    const previous = seen.current
    const known = (map: Map<string, number>, chat: ChatInfo) => map.get(chat.id) ?? chat.formerly.reduce((max, id) => Math.max(max, map.get(id) ?? 0), 0)
    // Время не убывает, и пропавший из списка чат не забывается: если чат на миг исчез или у него на миг не стало
    // последнего сообщения, то, вернувшись, прежнее сообщение не прозвучит снова
    const next = new Map<string, number>(previous ?? [])
    for (const chat of chats) next.set(chat.id, Math.max(known(next, chat), chat.last === null ? 0 : chat.last.at))
    seen.current = next
    if (previous === null) return

    const fresh = chats.filter((chat) => {
      const last = chat.last
      if (last === null || last.mine || last.history || last.event !== null) return false
      return last.at > known(previous, chat)
    })
    if (fresh.length === 0 || view.current.muted) return
    const front = document.visibilityState === 'visible' && document.hasFocus()
    const inView = (chat: ChatInfo) => front && !view.current.covered && (chat.id === view.current.activeId || chat.formerly.includes(view.current.activeId ?? ''))
    if (fresh.every(inView)) return
    if (Date.now() - playedAt.current < GAP) return
    playedAt.current = Date.now()
    playSound('message')
  }, [chats])
}
