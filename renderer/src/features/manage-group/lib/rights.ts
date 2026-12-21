import { personName, type GroupInfo, type GroupPerson } from '@/entities/chat'
import { shortAddress } from '@/shared/lib'
import { NO_KEY_YET } from '../config/texts'

// Что можно с группой с этого устройства. canWrite — можно ли в неё писать: кто не может писать, тот её и не ведёт.
// Что из этого можно помощнику, решает ядро (core/groupbase.js), здесь — только какие кнопки показать
export function groupRights(group: GroupInfo, canWrite: boolean) {
  const leading = group.leading && canWrite
  const managing = leading || (group.helping && canWrite)
  return {
    // Ведём группу сами
    leading,
    // Ведём или помогаем: зовём, исключаем, меняем название
    managing,
    // Можно ли передать ему группу, назначить его помощником или снять: это решает тот, кто ведёт группу
    canLead: (person: GroupPerson) => leading && !person.me,
    // Можно ли исключить: это могут и помощники, но не того, кто ведёт, и не другого помощника
    canRemove: (person: GroupPerson) => managing && !person.me && !person.admin && (leading || !person.helper)
  }
}

// Пояснение под именем участника
export function memberHint(person: GroupPerson) {
  // У человека без имени адрес уже стоит вместо имени
  const named = person.contactName !== '' || person.name !== ''
  return [person.me ? 'это вы' : '', named ? shortAddress(person.address) : '', person.joined ? '' : NO_KEY_YET].filter((part) => part !== '').join(' · ')
}

interface Leave {
  // Ведём ли группу мы: тогда, выходя, её передают
  leading: boolean
  // Кроме нас в группе никого
  alone: boolean
  // Кому перейдёт группа, если выйти сейчас: помощник, а без него — участник на связи. null — некому
  successor: GroupPerson | null
}

// Выйти из группы. Кто ведёт группу, выходя, передаёт её помощнику, а без него — участнику на связи; если и таких
// нет — первому, кто появится. question — вопрос «точно?» целиком; heir — кому передать (leaveGroup); waits — выйти
// сразу не выйдет: ждём, кому передать
export function leavePlan({ leading, alone, successor }: Leave) {
  const handing = leading && !alone
  const first = !handing
    ? 'Выйти из группы?'
    : successor !== null
      ? `Выйти из группы? Вести её дальше будет ${personName(successor)}: ${successor.helper ? 'это ваш помощник' : 'сейчас в сети'}.`
      : 'Выйти из группы? Сейчас никого из участников нет в сети. Группу примет тот, кто появится первым, и тогда вы выйдете.'
  const after = alone ? 'Вернуться в эту группу будет нельзя: звать в неё больше некому.' : 'Вернуться можно, если вас позовут снова.'
  return {
    question: first + ' Новых сообщений вы больше не увидите, прежняя переписка останется у вас. ' + after,
    heir: handing && successor !== null ? successor.address : null,
    waits: handing && successor === null
  }
}
