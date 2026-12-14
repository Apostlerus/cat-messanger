import { type ReactNode } from 'react'
import { PersonAvatar, personName, type Person } from '@/entities/chat'
import { Clickable, Text } from '@/shared/ui'
import s from './PersonLine.module.css'

interface Props {
  person: Person
  hint: string
  // Справа: пометка
  trailing?: ReactNode
  // Нажали на строку: раскрыть или свернуть. Не задано — строка не нажимается
  onToggle?: () => void
  // Что стоит под строкой
  children?: ReactNode
  'data-testid': string
  'data-state'?: string
}

// Строка о человеке: кружок, имя, пояснение, а под ней — подробности и действия
export function PersonLine({ person, hint, trailing, onToggle, children, ...rest }: Props) {
  const line = (
    <>
      <PersonAvatar person={person} size={36} />
      <span className={s.text}>
        <Text as="span" truncate data-testid="person-name">
          {personName(person)}
        </Text>
        <Text as="span" tone="muted" truncate data-testid="person-hint">
          {hint}
        </Text>
      </span>
      {trailing}
    </>
  )
  return (
    <div className={s.root} data-address={person.address} {...rest}>
      {onToggle === undefined ? (
        <div className={s.line}>{line}</div>
      ) : (
        <Clickable className={s.line} data-testid="person-open" onClick={onToggle}>
          {line}
        </Clickable>
      )}
      {children !== undefined && children !== false && <div className={s.more}>{children}</div>}
    </div>
  )
}
