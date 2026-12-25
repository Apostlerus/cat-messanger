import { t } from '@/shared/lang'
import { saveNewYear, useNewYear } from '@/shared/newyear'
import { Heading, SwitchRow } from '~/shared/ui'

// Выключатели новогоднего оформления. В настройках они только в праздничные дни: в остальные выключать нечего
export function NewYearSwitches() {
  const { season, look, snow } = useNewYear()
  if (!season) return null
  return (
    <>
      <Heading>{t('Новый год')}</Heading>
      <SwitchRow label={t('Новогоднее оформление')} note={t('С 23 декабря по 9 января. Потом Kot сам станет обычным')} value={look} testID="new-year-switch" onChange={(on) => saveNewYear('look', on)} />
      {look && <SwitchRow label={t('Падающий снег')} note={t('Первые секунды после открытия чата, чтобы не тратить батарею')} value={snow} testID="new-year-snow" onChange={(on) => saveNewYear('snow', on)} />}
    </>
  )
}
