import { useEffect, useState } from 'react'
import { type GroupPerson } from '@/entities/chat'
import { fetchReaders, type MessageReader } from '@/entities/message'

// Кто прочитал своё сообщение в группе и когда, последние — первыми; null — ещё читаем. Список не полный по своей
// природе: Kot узнаёт о прочтении, только когда оба в сети. everyone — прочитали все, кто в группе
export function useReaders(chatId: string, pos: number, people: GroupPerson[]) {
  const [readers, setReaders] = useState<MessageReader[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let gone = false
    fetchReaders(chatId, pos).then(
      (list) => !gone && setReaders(list),
      (err: Error) => !gone && setError(err.message)
    )
    return () => {
      gone = true
    }
  }, [chatId, pos])

  const everyone = readers !== null && people.every((person) => person.me || !person.member || readers.some((one) => one.address === person.address))
  return { readers, error, everyone }
}
