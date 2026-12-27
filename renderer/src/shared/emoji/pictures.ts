// Где лежат рисунки смайликов. Отдельными файлами: картинка — фон у невидимого знака, data:-адрес в стиле ни к чему
const FLUENT = import.meta.glob<string>('./fluent/*.webp', { eager: true, query: '?no-inline', import: 'default' })
const ICQ = import.meta.glob<string>('./icq/*.svg', { eager: true, query: '?no-inline', import: 'default' })

// name — коды знаков смайлика через дефис. undefined — такого в наборе нет
export const fluentPicture = (name: string): string | undefined => FLUENT['./fluent/' + name + '.webp']
export const icqPicture = (id: string): string => ICQ['./icq/' + id + '.svg']
