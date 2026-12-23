import { useState } from 'react'
import { LANGUAGE_CHOICE, chooseLanguage, t } from '@/shared/lang'
import { CheckIcon, ErrorText, GlobeIcon, MenuItem, Text } from '@/shared/ui'
import { LANGUAGES, LANGUAGE_HINT } from '../config/titles'

// Язык Kot на этом устройстве. Если выбран другой, окно загрузится заново уже на нём
export function LanguageChooser() {
  const [choice, setChoice] = useState(LANGUAGE_CHOICE)
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <div role="radiogroup" aria-label={t('Язык')} data-testid="settings-languages">
        {LANGUAGES.map(({ id, title }) => (
          <MenuItem
            key={id}
            role="radio"
            aria-checked={id === choice}
            icon={<GlobeIcon />}
            label={title}
            trailing={id === choice && <CheckIcon size={18} />}
            data-testid="settings-language"
            data-choice={id}
            onClick={() => {
              setError(null)
              chooseLanguage(id).then(
                () => setChoice(id),
                (err: Error) => setError(err.message)
              )
            }}
          />
        ))}
      </div>
      <Text tone="muted" size="s">
        {LANGUAGE_HINT}
      </Text>
      {error !== null && <ErrorText>{error}</ErrorText>}
    </>
  )
}
