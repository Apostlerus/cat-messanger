import { useEffect, useState } from 'react'
import { PersonAvatar, personName, personOf, type GroupPerson } from '@/entities/chat'
import { fetchReaders, type MessageReader } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatMoment, shortAddress } from '@/shared/lib'
import { Text } from '@/shared/ui'
import s from './ReadersList.module.css'

interface Props {
  chatId: string
  // Место сообщения в ленте
  pos: number
  people: GroupPerson[]
}

// Кто прочитал своё сообщение в группе и когда, последние — сверху. Список не полный по своей природе: Kot узнаёт
// о прочтении, только когда оба в сети, и об этом сказано под ним
export function ReadersList({ chatId, pos, people }: Props) {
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
  return (
    <div className={s.root}>
      <div className={s.list} data-testid="readers">
        {readers === null && error === null && (
          <Text tone="muted" size="s">
            {t('Загружаем…')}
          </Text>
        )}
        {error !== null && (
          <Text tone="danger" size="s">
            {error}
          </Text>
        )}
        {(readers ?? []).map(({ address, at }) => {
          const person = personOf(people, address)
          return (
            <div key={address} className={s.reader} data-testid="reader" data-address={address}>
              {person !== null && <PersonAvatar person={person} size={32} />}
              <span className={s.text}>
                <Text as="span" truncate>
                  {person === null ? shortAddress(address) : personName(person)}
                </Text>
                <Text as="span" tone="muted" size="s">
                  {at === null ? t('время неизвестно') : formatMoment(at)}
                </Text>
              </span>
            </div>
          )
        })}
      </div>
      {readers !== null && !everyone && (
        <Text as="div" tone="muted" size="s" className={s.note} data-testid="readers-note">
          {t('Об остальных Kot узнает, когда вы оба будете в сети.')}
        </Text>
      )}
    </div>
  )
}
