import { useRef, type ComponentProps } from 'react'
import { t } from '@/shared/lang'
import { CloseIcon, SearchIcon } from '../icons'
import { IconButton } from '../IconButton/IconButton'
import { Input } from '../Input/Input'
import s from './SearchField.module.css'

interface Props {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  clearLabel?: string
  // Признаки для самого поля и для кнопки очистки, например data-testid
  inputProps?: ComponentProps<'input'> & { [data: `data-${string}`]: string }
  clearProps?: { [data: `data-${string}`]: string }
}

// Поле поиска: значок, текст и кнопка очистки, пока в поле что-то есть. Крестик и Esc очищают поле, и курсор остаётся
// в нём. Esc в пустом поле идёт дальше: закрывает окно, в котором это поле стоит
export function SearchField({ value, onChange, placeholder, clearLabel = t('Очистить'), inputProps, clearProps }: Props) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <label className={s.root}>
      <SearchIcon size={18} />
      <Input
        ref={input}
        variant="plain"
        type="text"
        className={s.input}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(evt) => onChange(evt.target.value)}
        onKeyDown={(evt) => {
          if (evt.key !== 'Escape' || value === '') return
          evt.stopPropagation()
          onChange('')
        }}
        {...inputProps}
      />
      {value !== '' && (
        <IconButton
          label={clearLabel}
          size="s"
          onClick={() => {
            onChange('')
            input.current?.focus()
          }}
          {...clearProps}
        >
          <CloseIcon size={16} />
        </IconButton>
      )}
    </label>
  )
}
