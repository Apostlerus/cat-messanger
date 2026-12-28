import { useEffect, useRef } from 'react'
import { type ChatInfo, type NotifyLevel } from '@/entities/chat'
import { isWatching } from '@/shared/lib'
import { playSound } from '@/shared/sound'

// Пришло вслед за прежним раньше, чем через столько миллисекунд, — это та же пачка, и звучит она один раз: несколько
// фото, отправленных сразу, приходят отдельными сообщениями
const GAP = 1500

interface Known {
  at: number
  notify: NotifyLevel
}

// Звук нового сообщения. Звучит, когда чат не перед глазами: окно свёрнуто, спрятано, не в фокусе,
// открыт другой чат или переписку закрыл звонок. Свои сообщения (в том числе с других своих устройств),
// события групп и подгруженная история не звучат. Первое чтение списка — тоже: это не новые сообщения.
// Чат без уведомлений молчит, а там, где уведомляют «только когда зовут», звучат только такие сообщения (news чата).
// muted — своё состояние «Не беспокоить»: сообщения приходят молча
export function useMessageSound(chats: ChatInfo[], activeId: string | null, covered: boolean, muted: boolean) {
  // Последнее известное сообщение каждого чата: по нему видно, что пришло новое. И при каком выборе уведомлений
  const seen = useRef<Map<string, Known> | null>(null)
  // По performance.now(): обычные часы могут перевести назад, и звук тогда пропал бы
  const cameAt = useRef(-Infinity)
  // Что открыто сейчас: эффект ниже не должен срабатывать от смены чата, только от новых сообщений
  const view = useRef({ activeId, covered, muted })
  view.current = { activeId, covered, muted }

  useEffect(() => {
    // Пустой список — ещё не прочитанный: с него не начинаем, иначе первое настоящее чтение прозвучало бы
    if (seen.current === null && chats.length === 0) return
    const previous = seen.current
    const known = (map: Map<string, Known>, chat: ChatInfo) => [chat.id, ...chat.formerly].reduce((max, id) => Math.max(max, map.get(id)?.at ?? 0), 0)
    // Время не убывает, и пропавший из списка чат не забывается: если чат на миг исчез или у него на миг не стало
    // последнего сообщения, то, вернувшись, прежнее сообщение не прозвучит снова
    const next = new Map<string, Known>(previous ?? [])
    for (const chat of chats) next.set(chat.id, { at: Math.max(known(next, chat), chat.news === null ? 0 : chat.news.at), notify: chat.notify })
    seen.current = next
    if (previous === null) return

    const fresh = chats.filter((chat) => {
      const { news } = chat
      if (news === null || news.mine || news.history || news.event !== null) return false
      // Чату вернули звук: прежнее непрочитанное — не новость
      if ((previous.get(chat.id)?.notify ?? chat.notify) !== chat.notify) return false
      return news.at > known(previous, chat)
    })
    if (fresh.length === 0 || view.current.muted) return
    const front = isWatching()
    const inView = (chat: ChatInfo) => front && !view.current.covered && (chat.id === view.current.activeId || chat.formerly.includes(view.current.activeId ?? ''))
    if (fresh.every(inView)) return
    const now = performance.now()
    const since = now - cameAt.current
    cameAt.current = now
    if (since >= GAP) playSound('message')
  }, [chats])
}
