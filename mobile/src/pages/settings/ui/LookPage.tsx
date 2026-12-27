import { useState } from 'react'
import { LANGUAGES, LANGUAGE_HINT } from '@/features/choose-language'
import { PREVIEW_HINT, PREVIEW_LABEL, previewsOn, savePreviews } from '@/features/send-message'
import { LANGUAGE_CHOICE, chooseLanguage, t } from '@/shared/lang'
import { WallpaperChooser } from '~/features/choose-wallpaper'
import { NewYearSwitches } from '~/features/new-year'
import { type ScreenProps } from '~/shared/nav'
import { ErrorText, Heading, OptionRow, Page, SwitchRow, Text, THEME_TITLES, useTheme, type ThemeChoice } from '~/shared/ui'

export function LookPage({ navigation }: ScreenProps<'Look'>) {
  const { choice, choose } = useTheme()
  const [previews, setPreviews] = useState(previewsOn)
  const [language, setLanguage] = useState(LANGUAGE_CHOICE)
  const [error, setError] = useState<string | null>(null)
  return (
    <Page title={t('Оформление')} onBack={navigation.goBack} testID="look">
      <NewYearSwitches />
      <Heading>{t('Тема')}</Heading>
      {(Object.keys(THEME_TITLES) as ThemeChoice[]).map((id) => (
        <OptionRow key={id} label={THEME_TITLES[id]} selected={id === choice} testID={'theme-' + id} onPress={() => choose(id)} />
      ))}
      <Heading>{t('Фон чата')}</Heading>
      <WallpaperChooser />
      <Heading>{t('Язык')}</Heading>
      {LANGUAGES.map(({ id, title }) => (
        <OptionRow
          key={id}
          label={title}
          selected={id === language}
          testID={'language-' + id}
          onPress={() => {
            setError(null)
            chooseLanguage(id).then(
              () => setLanguage(id),
              (err: Error) => setError(err.message)
            )
          }}
        />
      ))}
      <Text size="s" tone="muted">
        {LANGUAGE_HINT}
      </Text>
      {error !== null && <ErrorText>{error}</ErrorText>}
      <Heading>{t('Ссылки')}</Heading>
      <SwitchRow
        label={PREVIEW_LABEL}
        note={PREVIEW_HINT}
        value={previews}
        testID="link-previews-switch"
        onChange={(on) => {
          savePreviews(on)
          setPreviews(on)
        }}
      />
    </Page>
  )
}
