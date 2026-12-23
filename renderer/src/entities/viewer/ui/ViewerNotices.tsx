import { t } from '@/shared/lang'
import { Notice, Text } from '@/shared/ui'
import { type Profile } from '../model/types'
import s from './ViewerNotices.module.css'

// Подключённое устройство ещё не получило личную базу: ни чатов, ни списка устройств у него нет.
// Получить их оно может только от другого своего устройства, поэтому пустой список надо объяснить
export function WaitingAccountNotice() {
  return (
    <Notice as="section" tone="accent" className={s.waiting} data-testid="waiting-account">
      <p>
        {t('Это устройство подключено, но ваших чатов на нём пока нет. Список чатов оно получит от другого вашего устройства, когда оба окажутся в сети.')}
      </p>
      <Text tone="muted">
        {t('Откройте приложение на устройстве, с которого подключали это, и не закрывайте его, пока чаты здесь не появятся.')}
      </Text>
    </Notice>
  )
}

// Это устройство отозвано: писать с него нельзя, и окно говорит об этом прямо
export function RevokedNotice({ profile }: { profile: Profile }) {
  if (profile.revoked === null) return null
  return (
    <Notice tone="danger" data-testid="revoked-banner" data-state={profile.revoked}>
      <b>{t('Это устройство отозвано.')}</b>{t(' Его отозвали с другого вашего устройства: писать, создавать чаты и подключать устройства отсюда больше нельзя. Переписка, которую оно уже получило, остаётся на нём.')}
      {profile.revoked === 'pending' && t(' Отзыв ещё подтверждают остальные устройства.')}
    </Notice>
  )
}
