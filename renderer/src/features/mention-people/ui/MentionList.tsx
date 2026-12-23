import { useEffect, useRef } from 'react'
import { PersonAvatar } from '@/entities/chat'
import { t } from '@/shared/lang'
import { Clickable, cx, Popover, Text } from '@/shared/ui'
import { type MentionOption } from '../lib/suggest'
import s from './MentionList.module.css'

interface Props {
  options: MentionOption[]
  // Выбранная строка: её поставит Enter
  index: number
  onPick: (option: MentionOption) => void
}

// Кого позвать: список над полем ввода, пока набирают «@…»
export function MentionList({ options, index, onPick }: Props) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index, options])
  if (options.length === 0) return null
  return (
    <div className={s.anchor}>
      {/* Нажатие мышью не забирает курсор из поля */}
      <Popover className={s.root} data-testid="mention-list" onMouseDown={(evt) => evt.preventDefault()}>
        <div ref={list} role="listbox" aria-label={t('Кого позвать', { context: 'упоминание' })}>
          {options.map((option, i) => (
            <Clickable
              key={option.tag}
              role="option"
              aria-selected={i === index}
              tabIndex={-1}
              className={cx(s.option, i === index && s.chosen)}
              data-testid="mention-option"
              data-tag={option.tag}
              onClick={() => onPick(option)}
            >
              {option.person === null ? <span className={s.sign}>@</span> : <PersonAvatar person={option.person} size={32} />}
              <span className={s.words}>
                <Text as="div" weight="medium" truncate>
                  {option.title}
                </Text>
                {option.hint !== '' && (
                  <Text as="div" tone="muted" size="s" truncate>
                    {option.hint}
                  </Text>
                )}
              </span>
            </Clickable>
          ))}
        </div>
      </Popover>
    </div>
  )
}
