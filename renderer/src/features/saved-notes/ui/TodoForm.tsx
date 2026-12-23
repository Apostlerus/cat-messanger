import { useEffect, useRef, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { type CardDraft, type TodoCard } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { CloseIcon, Field, IconButton, Input } from '@/shared/ui'
import { MAX_ITEM, MAX_TITLE } from '../config/texts'
import { useTodoLines } from '../model/useTodoLines'
import { FormActions } from './FormActions'
import s from './TodoForm.module.css'

interface Props {
  card: TodoCard | null
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

// Список дел строками. Enter переходит к следующей, вставленный текст из нескольких строк раскладывается по делам
export function TodoForm({ card, onSave, onClose }: Props) {
  const { title, setTitle, lines, focusAt, empty, change, remove, enter, erase, insert, draft } = useTodoLines(card)
  const box = useRef<HTMLDivElement>(null)
  const { busy, error, run } = useAction()

  useEffect(() => {
    if (focusAt.current === null) return
    const field = box.current?.querySelector<HTMLInputElement>('[data-line="' + focusAt.current + '"]')
    focusAt.current = null
    field?.focus()
  }, [lines, focusAt])

  const onKeyDown = (evt: KeyboardEvent<HTMLInputElement>, index: number) => {
    if ((evt.key === 'Enter' && !evt.ctrlKey && enter(index)) || (evt.key === 'Backspace' && erase(index))) evt.preventDefault()
  }
  const onPaste = (evt: ClipboardEvent<HTMLInputElement>, index: number) => {
    if (insert(index, evt.clipboardData.getData('text/plain'))) evt.preventDefault()
  }

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => onSave(draft()), onClose)
  }

  return (
    <form onSubmit={submit} data-testid="card-form" data-kind="todo">
      <Field label={t('Название')} htmlFor="todo-title">
        <Input
          block
          autoFocus={card === null}
          id="todo-title"
          data-testid="todo-title"
          value={title}
          maxLength={MAX_TITLE}
          placeholder={t('Например, Покупки')}
          autoComplete="off"
          onChange={(evt) => setTitle(evt.target.value)}
        />
      </Field>
      <Field label={t('Дела')} hint={t('Enter — следующее дело. Список из нескольких строк можно вставить целиком.')}>
        <div ref={box} className={s.lines}>
          {lines.map((one, index) => (
            <div key={one.n} className={s.line}>
              <Input
                block
                data-testid="todo-line"
                data-line={one.n}
                aria-label={t('Дело {index}', { index: index + 1 })}
                value={one.text}
                maxLength={MAX_ITEM}
                placeholder={index + 1 === lines.length ? t('Новое дело') : ''}
                autoComplete="off"
                onChange={(evt) => change(one.n, evt.target.value)}
                onKeyDown={(evt) => onKeyDown(evt, index)}
                onPaste={(evt) => onPaste(evt, index)}
              />
              <IconButton size="s" label={t('Убрать дело')} data-testid="todo-line-remove" disabled={one.text === '' && index + 1 === lines.length} onClick={() => remove(one.n)}>
                <CloseIcon size={18} />
              </IconButton>
            </div>
          ))}
        </div>
      </Field>
      <FormActions busy={busy} error={error} empty={empty} onClose={onClose} />
    </form>
  )
}
