import { type GroupEvent } from '@/shared/api'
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
  const who = actor === null ? 'Участник' : personName(actor)
  const whom = target === null ? 'участник' : personName(target)
  const title = '«' + (event.title ?? '') + '»'
  if (event.kind === 'created') return (mine ? 'Вы создали группу ' : who + ' создаёт группу ') + title
  if (event.kind === 'renamed') return (mine ? 'Вы назвали группу ' : who + ' меняет название группы: ') + title
  if (event.kind === 'left') return mine ? 'Вы вышли из группы' : who + ' выходит из группы'
  if (event.kind === 'heir') return (mine ? 'Вы передали группу: ' : who + ' передаёт группу: ') + (toMe ? 'теперь её ведёте вы' : 'теперь её ведёт ' + whom)
  if (event.kind === 'helper') return toMe ? who + ' назначает вас помощником' : (mine ? 'Вы назначили помощника: ' : who + ' назначает помощника: ') + whom
  if (event.kind === 'unhelper') return toMe ? who + ' снимает вас с помощников' : (mine ? 'Вы сняли помощника: ' : who + ' снимает помощника: ') + whom
  if (event.kind === 'took') {
    if (toMe) return 'Вас долго не было в сети: теперь группу ведёт ' + who
    return (mine ? 'Теперь группу ведёте вы. ' : 'Теперь группу ведёт ' + who + '. ') + 'Давно не в сети: ' + whom
  }
  if (event.kind === 'added') return toMe ? who + ' добавляет вас в группу' : (mine ? 'Вы добавили в группу: ' : who + ' добавляет в группу: ') + whom
  return toMe ? who + ' исключает вас из группы' : (mine ? 'Вы исключили из группы: ' : who + ' исключает из группы: ') + whom
}
