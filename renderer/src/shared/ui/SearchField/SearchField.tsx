import { type ComponentProps } from 'react'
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

// Поле поиска: значок, текст и кнопка очистки, пока в поле что-то есть. Esc очищает поле
export function SearchField({ value, onChange, placeholder, clearLabel = t('Очистить'), inputProps, clearProps }: Props) {
  return (
    <label className={s.root}>
      <SearchIcon size={18} />
      <Input
        variant="plain"
        type="text"
        className={s.input}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(evt) => onChange(evt.target.value)}
        onKeyDown={(evt) => evt.key === 'Escape' && onChange('')}
        {...inputProps}
      />
      {value !== '' && (
        <IconButton label={clearLabel} size="s" onClick={() => onChange('')} {...clearProps}>
          <CloseIcon size={16} />
        </IconButton>
      )}
    </label>
  )
}
