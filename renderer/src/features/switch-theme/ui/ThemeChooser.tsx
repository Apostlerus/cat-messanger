import { t } from '@/shared/lang'
import { CheckIcon, MenuItem, ThemeSwatch, type ThemeChoice } from '@/shared/ui'
import { CHOICES } from '../config/titles'

interface Props {
  choice: ThemeChoice
  onChange: (choice: ThemeChoice) => void
}

// Список тем с образцами: раздел «Оформление» в настройках. Тема меняется сразу
export function ThemeChooser({ choice, onChange }: Props) {
  return (
    <div role="radiogroup" aria-label={t('Тема')} data-testid="settings-themes">
      {CHOICES.map((item) => (
        <MenuItem
          key={item.id}
          role="radio"
          aria-checked={item.id === choice}
          icon={<ThemeSwatch theme={item.id} />}
          label={item.title}
          trailing={item.id === choice && <CheckIcon size={18} />}
          data-testid="settings-theme"
          data-choice={item.id}
          onClick={() => onChange(item.id)}
        />
      ))}
    </div>
  )
}
