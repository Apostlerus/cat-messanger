import { type UpdateInfo } from '@/features/apply-update'
import { AvatarButton, PresenceButton } from '@/features/edit-profile'
import { ThemeMenuItem } from '@/features/switch-theme'
import { ViewerCard, type Profile } from '@/entities/viewer'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { ShowQrButton } from '@/shared/qr'
import { AddPersonIcon, Code, Drawer, GroupIcon, InviteIcon, Label, MenuItem, MenuMark, NewChatIcon, PhoneIcon, Row, SettingsIcon, Text, type ThemeChoice } from '@/shared/ui'
import s from './MainMenu.module.css'

interface Props {
  // Имя экземпляра (--name) и версия приложения
  instance: string
  version: string
  // Что известно о версии новее этой
  update: UpdateInfo
  profile: Profile | null
  // Сколько устройств сейчас на связи: собеседников и своих
  peers: number
  // Есть ли свои устройства, которые давно молчат: у пункта «Настройки» стоит отметка
  attention: boolean
  // Это устройство отозвано: новых чатов с него не создают
  revoked: boolean
  // Выбранная тема: одна из четырёх или «как в системе»
  theme: ThemeChoice
  onTheme: (choice: ThemeChoice) => void
  onClose: () => void
  onNew: () => void
  onNewGroup: () => void
  onJoin: () => void
  // «Пригласить в Kot»: одно приглашение на всех
  onInvite: () => void
  // Собрать групповой звонок; null — сейчас нельзя
  onGather: (() => void) | null
  onSettings: () => void
  // Щелчок по своему кружку: выбрана картинка для новой аватарки
  onAvatar: (file: File) => void
}

// Меню слева: кто я, мой адрес и всё, что не относится к одному чату.
// Закрывается нажатием мимо него и клавишей Esc
export function MainMenu({
  instance,
  version,
  update,
  profile,
  peers,
  attention,
  revoked,
  theme,
  onTheme,
  onClose,
  onNew,
  onNewGroup,
  onJoin,
  onInvite,
  onGather,
  onSettings,
  onAvatar
}: Props) {
  return (
    <Drawer label={t('Меню')} onClose={onClose} data-testid="menu">
      <ViewerCard profile={profile} avatar={profile === null ? undefined : <AvatarButton profile={profile} size={56} onFile={onAvatar} />}>
        {profile !== null && <PresenceButton state={profile.state} />}
      </ViewerCard>

      <div className={s.address}>
        <Label>{t('Мой адрес')}</Label>
        <Code data-testid="my-address">{profile === null ? '…' : profile.address}</Code>
        {profile !== null && (
          <Row>
            <CopyButton text={profile.address} label={t('Скопировать')} testId="my-address-copy" />
            <ShowQrButton
              text={profile.address}
              title={t('Мой адрес')}
              hint={t('На другом устройстве: «Новый чат» → «Сканировать QR». Адрес не секрет: по нему вам только напишут.')}
              testId="my-address-qr"
            />
          </Row>
        )}
        <Text tone="muted" className={s.hint}>
          {t('Чтобы вам написали, передайте адрес собеседнику.')}
        </Text>
      </div>

      <nav className={s.items}>
        <MenuItem icon={<NewChatIcon />} label={t('Новый чат')} data-testid="new-chat-button" disabled={revoked} onClick={onNew} />
        <MenuItem icon={<GroupIcon />} label={t('Новая группа')} data-testid="new-group-button" disabled={revoked} onClick={onNewGroup} />
        <MenuItem icon={<InviteIcon />} label={t('Войти по приглашению')} data-testid="join-button" disabled={revoked} onClick={onJoin} />
        <MenuItem icon={<AddPersonIcon />} label={t('Пригласить в Kot')} data-testid="invite-button" disabled={revoked} onClick={onInvite} />
        <MenuItem icon={<PhoneIcon />} label={t('Групповой звонок')} data-testid="gather-button" disabled={onGather === null} onClick={onGather ?? undefined} />
        <MenuItem
          icon={<SettingsIcon />}
          label={t('Настройки')}
          data-testid="settings-button"
          trailing={attention && <MenuMark title={t('Есть давно молчащие устройства')} />}
          onClick={onSettings}
        />
        <ThemeMenuItem choice={theme} onChange={onTheme} />
      </nav>

      <div className={s.foot}>
        <Text as="span" tone="muted" size="xs" data-testid="peers" title={t('Сколько устройств сейчас на связи: собеседников и ваших')}>
          {peers > 0 ? t('на связи: {peers}', { peers }) : t('никого на связи')}
        </Text>
        <Text as="span" tone="muted" size="xs" data-testid="version">
          {t('экземпляр {instance} · версия {version}', { instance, version })}
          {update.state === 'loading' && t(' · скачивается {version}', { version: update.version })}
          {update.state === 'ready' && t(' · готова {version}', { version: update.version })}
        </Text>
      </div>
    </Drawer>
  )
}
