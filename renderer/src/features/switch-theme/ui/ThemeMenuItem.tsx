import { useState } from 'react'
import { t } from '@/shared/lang'
import { CheckIcon, MenuItem, PaletteIcon, Text, ThemeSwatch, type ThemeChoice } from '@/shared/ui'
import { CHOICES, titleOf } from '../config/titles'
import s from './ThemeMenuItem.module.css'

interface Props {
  choice: ThemeChoice
  onChange: (choice: ThemeChoice) => void
}

// Пункт меню «Тема»: справа название нынешней, по нажатию под ним раскрывается список тем с образцами.
// Тема меняется сразу, меню остаётся открытым: так видно, как окно выглядит в каждой
export function ThemeMenuItem({ choice, onChange }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <MenuItem
        icon={<PaletteIcon />}
        label={t('Тема')}
        aria-expanded={open}
        data-testid="theme-button"
        data-choice={choice}
        trailing={
          <Text as="span" tone="muted" data-testid="theme-current">
            {titleOf(choice)}
          </Text>
        }
        onClick={() => setOpen(!open)}
      />
      {open && (
        <div role="radiogroup" aria-label={t('Тема')} className={s.list} data-testid="theme-list">
          {CHOICES.map((item) => (
            <MenuItem
              key={item.id}
              role="radio"
              aria-checked={item.id === choice}
              className={s.option}
              icon={<ThemeSwatch theme={item.id} />}
              label={item.title}
              trailing={item.id === choice && <CheckIcon size={18} />}
              data-testid="theme-option"
              data-choice={item.id}
              onClick={() => onChange(item.id)}
            />
          ))}
        </div>
      )}
    </>
  )
}
