import { isSaved, personName, personOf, type ChatInfo } from '@/entities/chat'
import { type FoundMessage } from '@/entities/message'
import { t } from '@/shared/lang'

// Кто написал найденное: «Вы», а в группе — имя. В «Сохранённых» и у собеседника в чате на двоих это ясно и так — null
export function foundAuthor(found: FoundMessage, chat: ChatInfo): string | null {
  if (isSaved(chat)) return null
  if (found.mine) return t('Вы')
  const person = chat.group === null || found.author === null ? null : personOf(chat.group.people, found.author)
  return person === null ? null : personName(person)
}

// Заголовок над найденными сообщениями: их может быть больше, чем показано
export const foundTitle = (shown: number, total: number) => (total > shown ? t('Сообщения: последние {count} из {total}', { count: shown, total }) : t('Сообщения'))
