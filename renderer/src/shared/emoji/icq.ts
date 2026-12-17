// Смайлики в духе старой аськи: свои рисованные круглые рожицы. По сети они ходят текстом — «:)», «;)», «:D»,
// поэтому старая сборка Kot покажет сам этот текст. Kot с 0.20.0 рисует картинку, в том числе если «:)» набрали руками.
// Код узнаётся, только если стоит отдельно: перед ним начало строки, пробел или скобка, после — конец, пробел или знак
// препинания. Так «http://» и «10:30» остаются текстом

export interface IcqSmiley {
  id: string
  // Что вставляет панель
  code: string
  title: string
  url: string
}

// Отдельными файлами, как и Fluent: картинка — фон у невидимого кода, data:-адрес в стиле ни к чему
const FILES = import.meta.glob<string>('./icq/*.svg', { eager: true, query: '?no-inline', import: 'default' })

// Как его можно набрать: регулярное выражение без своих скобок-групп
const PATTERNS: [id: string, code: string, title: string, pattern: string][] = [
  ['smile', ':)', 'Улыбка', '[:=]-?\\)+'],
  ['laugh', ':D', 'Смех', '[:=]-?D+'],
  ['wink', ';)', 'Подмигиваю', ';-?\\)+'],
  ['sad', ':(', 'Грустно', '[:=]-?\\(+'],
  ['cry', ":'(", 'Плачу', ":'-?\\(+"],
  ['tongue', ':P', 'Дразнюсь', '[:=]-?P'],
  ['wow', ':O', 'Ого', '[:=]-?[O0]'],
  ['cool', '8-)', 'Круто', '[8B]-\\)'],
  ['kiss', ':*', 'Целую', ':-?\\*'],
  ['angry', '>:(', 'Злюсь', '>:-?\\('],
  ['neutral', ':|', 'Без слов', ':-?\\|'],
  ['skeptic', ':/', 'Сомневаюсь', ':-?[/\\\\]'],
  ['worried', ':S', 'Растерянно', ':-?S'],
  ['angel', 'O:)', 'Ангел', '[O0]:-?\\)'],
  ['devil', ']:)', 'Чертёнок', '[\\]>]:-?[)>]'],
  ['blush', ':[', 'Смущаюсь', ':-?\\['],
  ['lol', 'xD', 'Ухахатываюсь', 'xD+'],
  ['silent', ':X', 'Молчу', ':-?X'],
  ['sleep', '|-)', 'Сплю', '\\|-\\)'],
  ['cat', ':3', 'Мур', ':-?3'],
  ['love', '*IN LOVE*', 'Влюблённо', '\\*IN LOVE\\*'],
  ['thumbs', '*THUMBS UP*', 'Класс', '\\*THUMBS UP\\*'],
  ['drink', '*DRINK*', 'За встречу', '\\*DRINK\\*'],
  ['rose', '@}->--', 'Роза', '@\\}->--|@\\}-;-+']
]

export const ICQ_SMILEYS: IcqSmiley[] = PATTERNS.map(([id, code, title]) => ({ id, code, title, url: FILES['./icq/' + id + '.svg'] }))

// Все коды сразу. Регистр не важен: «:p», «xd», «*drink*» тоже узнаются. Группа совпадения говорит, какой смайлик
const BEFORE = '(?<=^|[\\s(«"„])'
const AFTER = '(?=$|[\\s.,!?;:)»"…])'
const source = BEFORE + '(?:' + PATTERNS.map(([, , , pattern]) => '(' + pattern + ')').join('|') + ')' + AFTER
export const icqCodes = () => new RegExp(source, 'giu')

// Какой смайлик нашло выражение icqCodes
export function icqOf(found: RegExpExecArray | RegExpMatchArray): IcqSmiley {
  const index = found.slice(1).findIndex((group) => group !== undefined)
  return ICQ_SMILEYS[index]
}
