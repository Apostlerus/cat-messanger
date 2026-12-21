import { useState } from 'react'
import { PREVIEW_HINT, PREVIEW_LABEL, previewsOn, savePreviews } from '@/features/send-message'
import { type ScreenProps } from '~/shared/nav'
import { Heading, OptionRow, Page, SwitchRow, THEME_TITLES, useTheme, type ThemeChoice } from '~/shared/ui'

export function LookPage({ navigation }: ScreenProps<'Look'>) {
  const { choice, choose } = useTheme()
  const [previews, setPreviews] = useState(previewsOn)
  return (
    <Page title="Оформление" onBack={navigation.goBack} testID="look">
      {(Object.keys(THEME_TITLES) as ThemeChoice[]).map((id) => (
        <OptionRow key={id} label={THEME_TITLES[id]} selected={id === choice} testID={'theme-' + id} onPress={() => choose(id)} />
      ))}
      <Heading>Ссылки</Heading>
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
