import { useState, type ReactNode } from 'react'
import { UpdateSettings, type Update } from '@/features/apply-update'
import { CallDevicesSettings } from '@/features/call'
import { LanguageChooser } from '@/features/choose-language'
import { WallpaperChooser } from '@/features/choose-wallpaper'
import { AboutForm, AvatarPicker, PresenceChooser, ReadsSwitch, SeenSwitch } from '@/features/edit-profile'
import { PasscodePanel } from '@/features/manage-passcode'
import { NewYearSettings } from '@/features/new-year'
import { RenameSelfForm } from '@/features/rename-self'
import { LinkPreviewSwitch } from '@/features/send-message'
import { ThemeChooser } from '@/features/switch-theme'
import { BannerSwitch, SoundSettings } from '@/features/tune-sounds'
import { type DeviceList } from '@/entities/device'
import { type LockSettings } from '@/entities/identity'
import { MyAddress, type Profile } from '@/entities/viewer'
import { t } from '@/shared/lang'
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
  { id: 'profile', title: t('Профиль'), icon: <PersonIcon size={20} /> },
  { id: 'devices', title: t('Мои устройства'), icon: <DevicesIcon size={20} /> },
  { id: 'passcode', title: t('Код-пароль'), icon: <LockIcon size={20} /> },
  { id: 'look', title: t('Оформление'), icon: <PaletteIcon size={20} /> },
  { id: 'calls', title: t('Камера и микрофон'), icon: <CameraIcon size={20} /> },
  { id: 'sounds', title: t('Звуки и уведомления'), icon: <SoundIcon size={20} /> },
  { id: 'update', title: t('Обновление'), icon: <DownloadIcon size={20} /> }
]

// Настройки: всё о себе и об этом устройстве, по разделам слева.
// Что выбрано здесь (тема, фон, звуки, камера), запоминается на этом устройстве; профиль и устройства — общие для личности
export function SettingsDialog({ section: first, profile, devices, attention, lock, onLock, theme, onTheme, update, version, onClose }: Props) {
  const [section, setSection] = useState<SettingsSection>(first)

  return (
    <Dialog title={t('Настройки')} size="xl" onClose={onClose}>
      <Sections
        label={t('Разделы настроек')}
        nav={SECTIONS.map(({ id, title, icon }) => (
          <SectionTab
            key={id}
            icon={icon}
            label={title}
            selected={section === id}
            trailing={
              (id === 'devices' && attention && <MenuMark title={t('Есть давно молчащие устройства')} />) ||
              (id === 'update' && update.info.state === 'ready' && <MenuMark title={t('Готова новая версия')} />)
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
              <Text tone="muted">{t('Загружаем…')}</Text>
            ) : (
              <>
                <AvatarPicker profile={profile} />
                <RenameSelfForm name={profile.name} />
                <SectionHeading>{t('Мой адрес')}</SectionHeading>
                <MyAddress profile={profile} />
                <AboutForm about={profile.about} />
                <SectionHeading>{t('Состояние')}</SectionHeading>
                <PresenceChooser state={profile.state} />
                <SectionHeading>{t('Время в сети')}</SectionHeading>
                <SeenSwitch showSeen={profile.showSeen} />
                <SectionHeading>{t('Прочитанное')}</SectionHeading>
                <ReadsSwitch showReads={profile.showReads} />
              </>
            ))}
          {section === 'devices' && <DevicesSection list={devices} />}
          {section === 'passcode' && (lock === null ? <Text tone="muted">{t('Загружаем…')}</Text> : <PasscodePanel settings={lock} onSettings={onLock} />)}
          {section === 'look' && (
            <>
              <NewYearSettings />
              <SectionHeading>{t('Тема')}</SectionHeading>
              <ThemeChooser choice={theme} onChange={onTheme} />
              <SectionHeading>{t('Фон чата')}</SectionHeading>
              <WallpaperChooser />
              <SectionHeading>{t('Язык')}</SectionHeading>
              <LanguageChooser />
              <SectionHeading>{t('Ссылки')}</SectionHeading>
              <LinkPreviewSwitch />
            </>
          )}
          {section === 'calls' && <CallDevicesSettings />}
          {section === 'sounds' && (
            <>
              <SectionHeading>{t('Уведомления')}</SectionHeading>
              <BannerSwitch />
              <SectionHeading>{t('Звуки')}</SectionHeading>
              <SoundSettings />
            </>
          )}
          {section === 'update' && <UpdateSettings update={update} version={version} />}
        </div>
      </Sections>
    </Dialog>
  )
}
