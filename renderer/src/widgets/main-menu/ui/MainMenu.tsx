import { type UpdateInfo } from '@/features/apply-update'
import { ThemeMenuItem } from '@/features/switch-theme'
import { ViewerCard, type Profile } from '@/entities/viewer'
import { CopyButton } from '@/shared/clipboard'
import { Code, DevicesIcon, Drawer, GroupIcon, InviteIcon, Label, LockIcon, MenuItem, MenuMark, NewChatIcon, PersonIcon, PhoneIcon, Text, type ThemeChoice } from '@/shared/ui'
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
  // Есть ли свои устройства, которые давно молчат: у пункта «Мои устройства» стоит отметка
  attention: boolean
  // Это устройство отозвано: новых чатов с него не создают
  revoked: boolean
  // Выбранная тема: одна из четырёх или «как в Windows»
  theme: ThemeChoice
  onTheme: (choice: ThemeChoice) => void
  onClose: () => void
  onNew: () => void
  onNewGroup: () => void
  onJoin: () => void
  // Собрать групповой звонок; null — сейчас нельзя
  onGather: (() => void) | null
  onName: () => void
  onDevices: () => void
  onPasscode: () => void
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
  onGather,
  onName,
  onDevices,
  onPasscode
}: Props) {
  return (
    <Drawer label="Меню" onClose={onClose} data-testid="menu">
      <ViewerCard profile={profile} />

      <div className={s.address}>
        <Label>Мой адрес</Label>
        <Code data-testid="my-address">{profile === null ? '…' : profile.address}</Code>
        {profile !== null && <CopyButton text={profile.address} label="Скопировать адрес" testId="my-address-copy" />}
        <Text tone="muted" className={s.hint}>
          Чтобы вам написали, передайте адрес собеседнику.
        </Text>
      </div>

      <nav className={s.items}>
        <MenuItem icon={<NewChatIcon />} label="Новый чат" data-testid="new-chat-button" disabled={revoked} onClick={onNew} />
        <MenuItem icon={<GroupIcon />} label="Новая группа" data-testid="new-group-button" disabled={revoked} onClick={onNewGroup} />
        <MenuItem icon={<InviteIcon />} label="Войти по приглашению" data-testid="join-button" disabled={revoked} onClick={onJoin} />
        <MenuItem icon={<PhoneIcon />} label="Групповой звонок" data-testid="gather-button" disabled={onGather === null} onClick={onGather ?? undefined} />
        <MenuItem icon={<PersonIcon />} label="Моё имя" data-testid="my-name-button" onClick={onName} />
        <MenuItem
          icon={<DevicesIcon />}
          label="Мои устройства"
          data-testid="devices-button"
          trailing={attention && <MenuMark title="Есть давно молчащие устройства" />}
          onClick={onDevices}
        />
        <MenuItem icon={<LockIcon />} label="Код-пароль" data-testid="passcode-button" onClick={onPasscode} />
        <ThemeMenuItem choice={theme} onChange={onTheme} />
      </nav>

      <div className={s.foot}>
        <Text as="span" tone="muted" size="xs" data-testid="peers" title="Сколько устройств сейчас на связи: собеседников и ваших">
          {peers > 0 ? 'на связи: ' + peers : 'никого на связи'}
        </Text>
        <Text as="span" tone="muted" size="xs" data-testid="version">
          экземпляр {instance} · версия {version}
          {update.state === 'loading' && ' · скачивается ' + update.version}
          {update.state === 'ready' && ' · готова ' + update.version}
        </Text>
      </div>
    </Drawer>
  )
}
