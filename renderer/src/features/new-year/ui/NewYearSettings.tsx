import { t } from '@/shared/lang'
import { saveNewYear, useNewYear } from '@/shared/newyear'
import { SectionHeading, SwitchItem } from '@/shared/ui'

// Выключатели новогоднего оформления. В настройках они только в праздничные дни: в остальные выключать нечего
export function NewYearSettings() {
  const { season, look, snow } = useNewYear()
  if (!season) return null
  return (
    <>
      <SectionHeading>{t('Новый год')}</SectionHeading>
      <SwitchItem
        label={t('Новогоднее оформление')}
        hint={t('С 23 декабря по 9 января. Потом Kot сам станет обычным')}
        checked={look}
        data-testid="new-year-switch"
        onChange={(on) => saveNewYear('look', on)}
      />
      <SwitchItem
        label={t('Падающий снег')}
        hint={t('Идёт, пока вы в окне Kot')}
        checked={look && snow}
        disabled={!look}
        data-testid="new-year-snow"
        onChange={(on) => saveNewYear('snow', on)}
      />
    </>
  )
}
