import { useState, type ReactNode } from 'react'
import { UpdateSettings, type Update } from '@/features/apply-update'
import { CallDevicesSettings } from '@/features/call'
import { WallpaperChooser } from '@/features/choose-wallpaper'
import { AboutForm, AvatarPicker, PresenceChooser, ReadsSwitch, SeenSwitch } from '@/features/edit-profile'
import { PasscodePanel } from '@/features/manage-passcode'
import { RenameSelfForm } from '@/features/rename-self'
import { LinkPreviewSwitch } from '@/features/send-message'
import { ThemeChooser } from '@/features/switch-theme'
import { BannerSwitch, SoundSettings } from '@/features/tune-sounds'
import { type DeviceList } from '@/entities/device'
import { type LockSettings } from '@/entities/identity'
import { type Profile } from '@/entities/viewer'
import {
  CameraIcon,
  DevicesIcon,
  Dialog,
  DownloadIcon,
  LockIcon,
  MenuMark,
  PaletteIcon,
  PersonIcon,
  SectionHeading,
  Sections,
  SectionTab,
  SoundIcon,
  Text,
  type ThemeChoice
} from '@/shared/ui'
import { DevicesSection } from './DevicesSection'

export type SettingsSection = 'profile' | 'devices' | 'passcode' | 'look' | 'calls' | 'sounds' | 'update'

interface Props {
  // Какой раздел открыть сначала
  section: SettingsSection
  profile: Profile | null
  devices: DeviceList | null
  // Есть давно молчащие устройства: у раздела «Устройства» отметка
  attention: boolean
  // null — настройки кода ещё не прочитаны
  lock: LockSettings | null
  onLock: (settings: LockSettings) => void
  theme: ThemeChoice
  onTheme: (choice: ThemeChoice) => void
  // Новая версия приложения и какая работает сейчас
  update: Update
  version: string
  onClose: () => void
}

const SECTIONS: { id: SettingsSection; title: string; icon: ReactNode }[] = [
  { id: 'profile', title: 'Профиль', icon: <PersonIcon size={20} /> },
  { id: 'devices', title: 'Мои устройства', icon: <DevicesIcon size={20} /> },
  { id: 'passcode', title: 'Код-пароль', icon: <LockIcon size={20} /> },
  { id: 'look', title: 'Оформление', icon: <PaletteIcon size={20} /> },
  { id: 'calls', title: 'Камера и микрофон', icon: <CameraIcon size={20} /> },
  { id: 'sounds', title: 'Звуки и уведомления', icon: <SoundIcon size={20} /> },
  { id: 'update', title: 'Обновление', icon: <DownloadIcon size={20} /> }
]

// Настройки: всё о себе и об этом устройстве, по разделам слева.
// Что выбрано здесь (тема, фон, звуки, камера), запоминается на этом устройстве; профиль и устройства — общие для личности
export function SettingsDialog({ section: first, profile, devices, attention, lock, onLock, theme, onTheme, update, version, onClose }: Props) {
  const [section, setSection] = useState<SettingsSection>(first)

  return (
    <Dialog title="Настройки" size="xl" onClose={onClose}>
      <Sections
        label="Разделы настроек"
        nav={SECTIONS.map(({ id, title, icon }) => (
          <SectionTab
            key={id}
            icon={icon}
            label={title}
            selected={section === id}
            trailing={
              (id === 'devices' && attention && <MenuMark title="Есть давно молчащие устройства" />) ||
              (id === 'update' && update.info.state === 'ready' && <MenuMark title="Готова новая версия" />)
            }
            data-testid="settings-tab"
            data-section={id}
            onClick={() => setSection(id)}
          />
        ))}
      >
        <div data-testid="settings" data-section={section}>
          {section === 'profile' &&
            (profile === null ? (
              <Text tone="muted">Загружаем…</Text>
            ) : (
              <>
                <AvatarPicker profile={profile} />
                <RenameSelfForm name={profile.name} />
                <AboutForm about={profile.about} />
                <SectionHeading>Состояние</SectionHeading>
                <PresenceChooser state={profile.state} />
                <SectionHeading>Время в сети</SectionHeading>
                <SeenSwitch showSeen={profile.showSeen} />
                <SectionHeading>Прочитанное</SectionHeading>
                <ReadsSwitch showReads={profile.showReads} />
              </>
            ))}
          {section === 'devices' && <DevicesSection list={devices} />}
          {section === 'passcode' && (lock === null ? <Text tone="muted">Загружаем…</Text> : <PasscodePanel settings={lock} onSettings={onLock} />)}
          {section === 'look' && (
            <>
              <SectionHeading>Тема</SectionHeading>
              <ThemeChooser choice={theme} onChange={onTheme} />
              <SectionHeading>Фон чата</SectionHeading>
              <WallpaperChooser />
              <SectionHeading>Ссылки</SectionHeading>
              <LinkPreviewSwitch />
            </>
          )}
          {section === 'calls' && <CallDevicesSettings />}
          {section === 'sounds' && (
            <>
              <SectionHeading>Уведомления</SectionHeading>
              <BannerSwitch />
              <SectionHeading>Звуки</SectionHeading>
              <SoundSettings />
            </>
          )}
          {section === 'update' && <UpdateSettings update={update} version={version} />}
        </div>
      </Sections>
    </Dialog>
  )
}
