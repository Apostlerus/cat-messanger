import { EmojiField, type EmojiFieldHandle } from '@/shared/emoji'
import type { ClipboardEvent, KeyboardEvent, Ref } from 'react'
import s from './MessageField.module.css'

interface Props {
  value: string
  onChange: (value: string) => void
  // Нажат Enter без Shift
  onSubmit: () => void
  onKeyDown?: (evt: KeyboardEvent<HTMLDivElement>) => void
  onPaste?: (evt: ClipboardEvent<HTMLDivElement>) => void
  // Курсор сдвинулся: значение и место в нём; null — курсора в поле нет
  onCaret?: (value: string, caret: number | null) => void
  disabled?: boolean
  placeholder?: string
  ref?: Ref<EmojiFieldHandle>
}

// Поле, в котором набирают сообщение. Enter отправляет, Shift+Enter переносит строку.
// Смайлики в нём сразу картинками: набрали «:)» — в поле уже смайлик, а уходит по-прежнему текст
export function MessageField(props: Props) {
  return <EmojiField {...props} className={s.root} data-testid="composer-input" />
}
