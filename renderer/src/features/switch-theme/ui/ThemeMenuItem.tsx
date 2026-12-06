import { MenuItem, MoonIcon, Switch, type Theme } from '@/shared/ui'

interface Props {
  theme: Theme
  onChange: (theme: Theme) => void
}

// Пункт меню «Ночной режим» с переключателем
export function ThemeMenuItem({ theme, onChange }: Props) {
  const dark = theme === 'dark'
  return (
    <MenuItem
      icon={<MoonIcon />}
      label="Ночной режим"
      role="switch"
      aria-checked={dark}
      data-testid="theme-toggle"
      data-theme={theme}
      trailing={<Switch checked={dark} />}
      onClick={() => onChange(dark ? 'light' : 'dark')}
    />
  )
}
