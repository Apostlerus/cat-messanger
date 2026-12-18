import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { type CardDraft, type TodoCard } from '@/entities/message'
import { useAction } from '@/shared/lib'
import { CloseIcon, Field, IconButton, Input } from '@/shared/ui'
import { MAX_ITEM, MAX_ITEMS, MAX_TITLE } from '../config/texts'
import { FormActions } from './FormActions'
import s from './TodoForm.module.css'

interface Line {
  // Номер строки в этом окошке: по нему React узнаёт её после вставок
  n: number
  // Имя дела; undefined — дело новое
  id?: string
  text: string
}

interface Props {
  card: TodoCard | null
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

// Список дел строками. Последняя строка всегда пустая: набрали в ней — появилась следующая. Enter переходит к
// следующей, вставленный текст из нескольких строк раскладывается по делам. Отметки ставят на самой карточке
export function TodoForm({ card, onSave, onClose }: Props) {
  const next = useRef(0)
  const line = (text: string, id?: string): Line => ({ n: next.current++, id, text })
  const [title, setTitle] = useState(card === null ? '' : card.title)
  const [lines, setLines] = useState<Line[]>(() => [...(card === null ? [] : card.items.map((item) => line(item.text, item.id))), line('')])
  const box = useRef<HTMLDivElement>(null)
  const focusAt = useRef<number | null>(null)
  const { busy, error, run } = useAction()

  useEffect(() => {
    if (focusAt.current === null) return
    const field = box.current?.querySelector<HTMLInputElement>('[data-line="' + focusAt.current + '"]')
    focusAt.current = null
    field?.focus()
  }, [lines])

  // В конце — ровно одна пустая строка, пока есть место
  const put = (list: Line[], focus: number | null = null) => {
    const last = list[list.length - 1]
    focusAt.current = focus
    setLines((last === undefined || last.text !== '') && list.length < MAX_ITEMS ? [...list, line('')] : list)
  }
  const change = (n: number, text: string) => put(lines.map((one) => (one.n === n ? { ...one, text } : one)))
  const remove = (n: number) => put(lines.filter((one) => one.n !== n))

  const onKeyDown = (evt: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (evt.key === 'Enter' && !evt.ctrlKey && lines[index].text !== '' && index + 1 < lines.length) {
      evt.preventDefault()
      const after = lines[index + 1]
      if (after.text === '') return put([...lines], after.n)
      const added = line('')
      return put([...lines.slice(0, index + 1), added, ...lines.slice(index + 1)].slice(0, MAX_ITEMS), added.n)
    }
    // Пустую строку убирает Backspace: курсор встаёт на строку выше
    if (evt.key === 'Backspace' && lines[index].text === '' && index > 0 && index + 1 < lines.length) {
      evt.preventDefault()
      put(
        lines.filter((_one, at) => at !== index),
        lines[index - 1].n
      )
    }
  }
  const onPaste = (evt: ClipboardEvent<HTMLInputElement>, index: number) => {
    const parts = evt.clipboardData
      .getData('text/plain')
      .split(/\r?\n/)
      .map((part) => part.trim().slice(0, MAX_ITEM))
      .filter((part) => part !== '')
    if (parts.length < 2) return
    evt.preventDefault()
    const here = lines[index]
    const first = here.text === '' ? [{ ...here, text: parts[0] }] : [here, line(parts[0])]
    const added = [...first, ...parts.slice(1).map((part) => line(part))]
    put([...lines.slice(0, index), ...added, ...lines.slice(index + 1)].slice(0, MAX_ITEMS), added[added.length - 1].n)
  }

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    const items = lines.filter(({ text }) => text.trim() !== '').map(({ id, text }) => (id === undefined ? { text } : { id, text }))
    run(() => onSave({ kind: 'todo', title, items, seen: card === null ? [] : card.items.map(({ id }) => id) }), onClose)
  }

  return (
    <form onSubmit={submit} data-testid="card-form" data-kind="todo">
      <Field label="Название" htmlFor="todo-title">
        <Input
          block
          autoFocus={card === null}
          id="todo-title"
          data-testid="todo-title"
          value={title}
          maxLength={MAX_TITLE}
          placeholder="Например, Покупки"
          autoComplete="off"
          onChange={(evt) => setTitle(evt.target.value)}
        />
      </Field>
      <Field label="Дела" hint="Enter — следующее дело. Список из нескольких строк можно вставить целиком.">
        <div ref={box} className={s.lines}>
          {lines.map((one, index) => (
            <div key={one.n} className={s.line}>
              <Input
                block
                data-testid="todo-line"
                data-line={one.n}
                aria-label={'Дело ' + (index + 1)}
                value={one.text}
                maxLength={MAX_ITEM}
                placeholder={index + 1 === lines.length ? 'Новое дело' : ''}
                autoComplete="off"
                onChange={(evt) => change(one.n, evt.target.value)}
                onKeyDown={(evt) => onKeyDown(evt, index)}
                onPaste={(evt) => onPaste(evt, index)}
              />
              <IconButton size="s" label="Убрать дело" data-testid="todo-line-remove" disabled={one.text === '' && index + 1 === lines.length} onClick={() => remove(one.n)}>
                <CloseIcon size={18} />
              </IconButton>
            </div>
          ))}
        </div>
      </Field>
      <FormActions busy={busy} error={error} empty={lines.every(({ text }) => text.trim() === '')} onClose={onClose} />
    </form>
  )
}
