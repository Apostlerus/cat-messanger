import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useUpdate } from '@/features/apply-update'
import { fetchLock } from '@/entities/identity'
import { silentDevices } from '@/entities/device'
import { appInfo } from '@/shared/api'
import { updateTitle } from '~/features/apply-update'
import { useKot } from '~/entities/messenger'
import { CopyButton } from '~/shared/clipboard'
import { isOnline, isUnrestricted, noticesAllowed } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { ShowQrButton } from '~/shared/qr'
import { Avatar, Code, Heading, MenuRow, Page, Row, Text, THEME_TITLES, useTheme } from '~/shared/ui'

// Настройки: кто я, мой адрес и разделы
export function SettingsPage({ navigation }: ScreenProps<'Settings'>) {
  const { profile, devices } = useKot()
  const { choice } = useTheme()
  const { info } = useUpdate()
  const [version, setVersion] = useState('')
  const [locked, setLocked] = useState<boolean | null>(null)
  const [online, setOnline] = useState(true)
  const [heard, setHeard] = useState(true)

  // Вернулись из раздела — там могло измениться и то, что написано здесь
  useEffect(() => {
    const read = () => {
      void fetchLock().then((lock) => setLocked(lock.enabled), () => {})
      setOnline(isOnline() !== false && isUnrestricted())
      setHeard(noticesAllowed())
    }
    read()
    void appInfo().then((info) => setVersion(info.version))
    return navigation.addListener('focus', read)
  }, [navigation])

  const silent = silentDevices(devices).length
  // Почему уведомлений может не быть: сначала то, что мешает сильнее
  const calls = !heard
    ? 'Android не показывает уведомления Kot'
    : profile !== null && profile.state === 'dnd'
      ? '«Не беспокоить»: уведомления без звука'
      : online
        ? 'Сообщения приходят сразу'
        : 'Сообщения могут приходить с опозданием'
  return (
    <Page title="Настройки" onBack={navigation.goBack} testID="settings">
      <View style={s.me}>
        <Avatar seed={profile === null ? null : profile.address} name={profile === null ? '' : profile.name} size={72} />
        <View style={s.fill}>
          <Text size="xl" weight="bold" numberOfLines={1}>
            {profile === null ? '…' : profile.name || 'Без имени'}
          </Text>
          <Text size="s" tone="muted" numberOfLines={1}>
            {profile === null ? '' : profile.deviceName}
          </Text>
        </View>
      </View>

      <Heading>Мой адрес</Heading>
      <Code testID="my-address">{profile === null ? '…' : profile.address}</Code>
      <Text size="s" tone="muted" style={{ marginTop: 6 }}>
        Чтобы вам написали, передайте адрес собеседнику.
      </Text>
      {profile !== null && (
        <Row>
          <CopyButton text={profile.address} label="Скопировать" testID="my-address-copy" />
          <ShowQrButton text={profile.address} title="Мой адрес" hint="На другом устройстве: «Новый чат» → «Сканировать QR». Адрес не секрет: по нему вам только напишут." testID="my-address-qr" />
        </Row>
      )}

      <View style={s.list}>
        <MenuRow icon="Person" label="Профиль" note="Имя, о себе, состояние" testID="open-profile" onPress={() => navigation.navigate('Profile')} />
        <MenuRow icon="Devices" label="Мои устройства" note={silent > 0 ? 'Давно молчат: ' + silent : devices === null ? undefined : 'Всего: ' + devices.devices.filter((one) => one.revoke === null).length} testID="open-devices" onPress={() => navigation.navigate('Devices')} />
        <MenuRow icon="Lock" label="Код-пароль" note={locked === null ? undefined : locked ? 'Включён' : 'Выключен'} testID="open-passcode" onPress={() => navigation.navigate('Passcode')} />
        <MenuRow icon="Bell" label="Уведомления и работа в фоне" note={calls} testID="open-background" onPress={() => navigation.navigate('Background')} />
        <MenuRow icon="Palette" label="Оформление" note={THEME_TITLES[choice]} testID="open-look" onPress={() => navigation.navigate('Look')} />
        <MenuRow icon="Download" label="Обновление" note={updateTitle(info) ?? 'Новее версии нет'} testID="open-update" onPress={() => navigation.navigate('Update')} />
      </View>

      <Text size="xs" tone="muted" style={s.version} testID="version">
        версия {version}
      </Text>
    </Page>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12 },
  list: { marginTop: 20 },
  version: { textAlign: 'center', marginTop: 24 }
})
