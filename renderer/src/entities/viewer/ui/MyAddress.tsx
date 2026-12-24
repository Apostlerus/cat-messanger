import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { ShowQrButton } from '@/shared/qr'
import { Code, Row, Text } from '@/shared/ui'
import { type Profile } from '../model/types'
import s from './MyAddress.module.css'

// Кнопки «Скопировать» и «QR-код» для своего адреса. В тесной строке меньше, и у кода один значок
function AddressButtons({ address, compact = false }: { address: string; compact?: boolean }) {
  return (
    <>
      <CopyButton text={address} label={t('Скопировать')} size={compact ? 's' : 'm'} testId="my-address-copy" />
      <ShowQrButton
        text={address}
        title={t('Мой адрес')}
        hint={t('На другом устройстве: «Новый чат» → «Сканировать QR». Адрес не секрет: по нему вам только напишут.')}
        compact={compact}
        testId="my-address-qr"
      />
    </>
  )
}

// Мой адрес целиком: в «Настройки» → «Профиль»
export function MyAddress({ profile }: { profile: Profile }) {
  return (
    <div className={s.whole}>
      <Text tone="muted">{t('Чтобы вам написали, передайте адрес собеседнику.')}</Text>
      <Code data-testid="my-address">{profile.address}</Code>
      <Row>
        <AddressButtons address={profile.address} />
      </Row>
    </div>
  )
}

// Мой адрес одной строкой: в меню слева. Самого адреса в ней нет, 52 знака наизусть всё равно не читают
export function MyAddressLine({ profile }: { profile: Profile | null }) {
  return (
    <div className={s.line}>
      <Text as="span" weight="medium" className={s.label}>
        {t('Мой адрес')}
      </Text>
      {profile !== null && <AddressButtons address={profile.address} compact />}
    </div>
  )
}
