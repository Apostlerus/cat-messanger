import { type GroupEvent } from '@/shared/api'
import { t } from '@/shared/lang'
import { shortAddress } from '@/shared/lib'
import { type ChatInfo, type GroupPerson, type Person } from '../model/types'

// Имя человека: подпись, которую дал владелец устройства, а без неё — как он называет себя, а без него — адрес
export const personName = (person: Person) => person.contactName || person.name || shortAddress(person.address)

// Человек группы по адресу. null — группа его не знает
export const personOf = (people: GroupPerson[], address: string | null) => people.find((person) => person.address === address) ?? null

// Участники группы: сначала тот, кто её ведёт, потом помощники, остальные по имени
export const membersOf = (chat: ChatInfo): GroupPerson[] =>
  chat.group === null
    ? []
    : chat.group.people.filter((person) => person.member).sort((a, b) => Number(b.admin) - Number(a.admin) || Number(b.helper) - Number(a.helper) || personName(a).localeCompare(personName(b)))

// Событие группы словами. О других — в настоящем времени: прошедшему нужен род, а по имени его не узнать.
// По той же причине имя стоит после двоеточия: склонять его нечем
export function eventText(event: GroupEvent, author: string | null, people: GroupPerson[]): string {
  const actor = personOf(people, author)
  const target = personOf(people, event.who)
  const mine = actor !== null && actor.me
  const toMe = target !== null && target.me
  const who = actor === null ? t('Участник') : personName(actor)
  const whom = target === null ? t('участник') : personName(target)
  const title = t('«{title}»', { title: event.title ?? '' })
  if (event.kind === 'created') return (mine ? t('Вы создали группу ') : t('{who} создаёт группу ', { who })) + title
  if (event.kind === 'renamed') return (mine ? t('Вы назвали группу ') : t('{who} меняет название группы: ', { who })) + title
  if (event.kind === 'left') return mine ? t('Вы вышли из группы') : t('{who} выходит из группы', { who })
  if (event.kind === 'heir') return (mine ? t('Вы передали группу: ') : t('{who} передаёт группу: ', { who })) + (toMe ? t('теперь её ведёте вы') : t('теперь её ведёт {whom}', { whom }))
  if (event.kind === 'helper') return toMe ? t('{who} назначает вас помощником', { who }) : (mine ? t('Вы назначили помощника: ') : t('{who} назначает помощника: ', { who })) + whom
  if (event.kind === 'unhelper') return toMe ? t('{who} снимает вас с помощников', { who }) : (mine ? t('Вы сняли помощника: ') : t('{who} снимает помощника: ', { who })) + whom
  if (event.kind === 'took') {
    if (toMe) return t('Вас долго не было в сети: теперь группу ведёт {who}', { who })
    return t('{lead}Давно не в сети: {whom}', { lead: mine ? t('Теперь группу ведёте вы. ') : t('Теперь группу ведёт {who}. ', { who }), whom })
  }
  if (event.kind === 'added') return toMe ? t('{who} добавляет вас в группу', { who }) : (mine ? t('Вы добавили в группу: ') : t('{who} добавляет в группу: ', { who })) + whom
  return toMe ? t('{who} исключает вас из группы', { who }) : (mine ? t('Вы исключили из группы: ') : t('{who} исключает из группы: ', { who })) + whom
}
