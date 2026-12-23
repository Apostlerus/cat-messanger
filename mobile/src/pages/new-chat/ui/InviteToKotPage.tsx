import { t } from '@/shared/lang'
import { InviteToKot } from '~/features/welcome-guests'
import { type ScreenProps } from '~/shared/nav'
import { Page } from '~/shared/ui'

export const InviteToKotPage = ({ navigation }: ScreenProps<'InviteToKot'>) => (
  <Page title={t('Пригласить в Kot')} onBack={navigation.goBack} testID="invite-to-kot">
    <InviteToKot />
  </Page>
)
