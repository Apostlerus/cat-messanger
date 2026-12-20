import { useRef, useState } from 'react'
import { type CardDraft, type TodoCard } from '@/entities/message'
import { MAX_ITEM, MAX_ITEMS } from '../config/texts'

export interface TodoLine {
  // Номер строки в этом окошке: по нему React узнаёт её после вставок
  n: number
  // Имя дела; undefined — дело новое
  id?: string
  text: string
}

const partsOf = (text: string) =>
  text
    .split(/\r?\n/)
    .map((part) => part.trim().slice(0, MAX_ITEM))
    .filter((part) => part !== '')

// Список дел строками, какими их правят. Последняя строка всегда пустая: набрали в ней — появилась следующая.
// Отметки ставят на самой карточке
export function useTodoLines(card: TodoCard | null) {
  const counter = useRef(0)
  const line = (text: string, id?: string): TodoLine => ({ n: counter.current++, id, text })
  const [title, setTitle] = useState(card === null ? '' : card.title)
  const [lines, setLines] = useState<TodoLine[]>(() => [...(card === null ? [] : card.items.map((item) => line(item.text, item.id))), line('')])
  // Номер строки, в которую теперь поставить курсор. Окно делает это, когда строки сменились, и стирает номер
  const focusAt = useRef<number | null>(null)

  // В конце — ровно одна пустая строка, пока есть место
  const put = (list: TodoLine[], focus: number | null = null) => {
    const last = list[list.length - 1]
    focusAt.current = focus
    setLines((last === undefined || last.text !== '') && list.length < MAX_ITEMS ? [...list, line('')] : list)
  }

  // Ввод в конце дела: к пустой строке под ним, а если её нет — к новой. false — переходить некуда или незачем
  const enter = (index: number, text = lines[index].text) => {
    const after = lines[index + 1]
    if (text === '' || after === undefined) return false
    const next = after.text === '' ? after : line('')
    const rest = lines.slice(after.text === '' ? index + 2 : index + 1)
    put([...lines.slice(0, index), { ...lines[index], text }, next, ...rest].slice(0, MAX_ITEMS), next.n)
    return true
  }
  const change = (n: number, text: string) => put(lines.map((one) => (one.n === n ? { ...one, text } : one)))

  return {
    title,
    setTitle,
    lines,
    focusAt,
    empty: lines.every(({ text }) => text.trim() === ''),
    change,
    remove: (n: number) => put(lines.filter((one) => one.n !== n)),
    enter,
    // Стирание в пустой строке убирает её: курсор встаёт на строку выше. false — убирать нечего
    erase(index: number) {
      if (lines[index].text !== '' || index === 0 || index + 1 >= lines.length) return false
      put(
        lines.filter((_one, at) => at !== index),
        lines[index - 1].n
      )
      return true
    },
    // Вставили текст из нескольких строк: каждая — своё дело. Пустая строка окошка достаётся первому из них
    insert(index: number, text: string) {
      const parts = partsOf(text)
      if (parts.length < 2) return false
      const here = lines[index]
      const first = here.text === '' ? [{ ...here, text: parts[0] }] : [here, line(parts[0])]
      const added = [...first, ...parts.slice(1).map((part) => line(part))]
      put([...lines.slice(0, index), ...added, ...lines.slice(index + 1)].slice(0, MAX_ITEMS), added[added.length - 1].n)
      return true
    },
    // То же для поля, где ввод и вставка приходят уже вместе с текстом строки (телефон): первая часть остаётся в ней
    split(index: number, text: string) {
      const parts = partsOf(text)
      if (parts.length < 2) {
        const typed = text.replace(/\r?\n/g, '')
        if (!enter(index, typed)) change(lines[index].n, typed)
        return
      }
      const added = parts.slice(1).map((part) => line(part))
      put([...lines.slice(0, index), { ...lines[index], text: parts[0] }, ...added, ...lines.slice(index + 1)].slice(0, MAX_ITEMS), added[added.length - 1].n)
    },
    draft(): CardDraft {
      const items = lines.filter(({ text }) => text.trim() !== '').map(({ id, text }) => (id === undefined ? { text } : { id, text }))
      return { kind: 'todo', title, items, seen: card === null ? [] : card.items.map(({ id }) => id) }
    }
  }
}
