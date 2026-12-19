import { type ScreenProps } from '~/shared/nav'
import { OptionRow, Page, THEME_TITLES, useTheme, type ThemeChoice } from '~/shared/ui'

export function LookPage({ navigation }: ScreenProps<'Look'>) {
  const { choice, choose } = useTheme()
  return (
    <Page title="Оформление" onBack={navigation.goBack} testID="look">
      {(Object.keys(THEME_TITLES) as ThemeChoice[]).map((id) => (
        <OptionRow key={id} label={THEME_TITLES[id]} selected={id === choice} testID={'theme-' + id} onPress={() => choose(id)} />
      ))}
    </Page>
  )
}
