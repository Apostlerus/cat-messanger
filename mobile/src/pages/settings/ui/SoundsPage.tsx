import { t } from '@/shared/lang'
import { SoundRows } from '~/features/tune-sounds'
import { type ScreenProps } from '~/shared/nav'
import { Page, Text } from '~/shared/ui'

// Звуки сообщений и звонков. Громкость у них та, что выставлена на телефоне: Android держит её в своих руках
export function SoundsPage({ navigation }: ScreenProps<'Sounds'>) {
  return (
    <Page title={t('Звуки')} onBack={navigation.goBack} testID="sounds">
      <SoundRows />
      <Text size="s" tone="muted" style={{ marginTop: 12 }}>
        {t('Громкость меняют кнопками телефона: у сообщений она как у других уведомлений, у звонков — как у обычного звонка.')}
      </Text>
    </Page>
  )
}
