import { personName, type GroupPerson } from '@/entities/chat'
import { LANG, t } from '@/shared/lang'

// Подсказка имён, пока набирают «@…». Кого в итоге позовёт сообщение, решает ядро по готовому тексту
// (core/mentions.js): отсюда в поле попадает только сам текст упоминания

export interface MentionOption {
  // Что встанет в поле
  tag: string
  // Как человек подписан у себя; у @all и @here — само слово
  title: string
  // Пояснение: что встанет в поле, если подпись своя, или кого зовут @all и @here. Пустая строка — пояснять нечего
  hint: string
  person: GroupPerson | null
}

const EVERYONE = [
  { tag: '@all', hint: t('позвать всех в группе'), words: ['all', 'все', 'всем', 'всех'] },
  { tag: '@here', hint: t('позвать тех, кто сейчас на связи'), words: ['here', 'здесь', 'тут'] }
]

// После чего «@» упоминания не начинает: так пишут почту и адреса страниц. Как GLUED в core/mentions.js
const GLUED = /[\p{L}\p{N}_.+/@=&#]/u
// Длиннее имени с концом адреса упоминаний не бывает
const LONGEST = 80

// Какое упоминание набирают: место «@» и набранное после него. caret — где курсор. null — никакого
export function mentionAt(text: string, caret: number): { at: number; query: string } | null {
  const at = caret === 0 ? -1 : text.lastIndexOf('@', caret - 1)
  if (at < 0 || caret - at > LONGEST || (at > 0 && GLUED.test(text[at - 1]))) return null
  const query = text.slice(at + 1, caret)
  return /^\s|\n/.test(query) ? null : { at, query }
}

// Начинается ли с этого само имя или одно из слов в нём
const starts = (name: string, query: string) => name.startsWith(query) || name.split(/[\s\-_.()]+/).some((word) => word !== '' && word.startsWith(query))

// Кого предложить: участники, кроме самого человека, по имени, затем @all и @here.
// Дописанное до конца упоминание, у которого нет продолжений, не предлагается: Enter тогда отправляет сообщение
export function suggestMentions(people: GroupPerson[], query: string): MentionOption[] {
  const wanted = query.toLowerCase()
  const named = people
    .filter((person): person is GroupPerson & { tag: string } => person.member && !person.me && person.tag !== null)
    .filter((person) => [person.contactName, person.name, person.tag.slice(1)].some((name) => starts(name.toLowerCase(), wanted)))
    .map((person) => ({ tag: person.tag, title: personName(person), hint: '@' + personName(person) === person.tag ? '' : person.tag, person }))
    .sort((a, b) => a.title.localeCompare(b.title, LANG))
  const everyone = EVERYONE.filter(({ words }) => words.some((word) => word.startsWith(wanted))).map(({ tag, hint }) => ({ tag, title: tag, hint, person: null }))
  const found = [...named, ...everyone]
  return found.length === 1 && found[0].tag.toLowerCase() === '@' + wanted ? [] : found
}
