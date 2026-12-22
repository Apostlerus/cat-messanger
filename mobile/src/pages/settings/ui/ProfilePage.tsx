import { useEffect, useState } from 'react'
import { STATES } from '@/features/edit-profile'
import { renameSelf, updateProfile, type Profile } from '@/entities/viewer'
import { useAction } from '@/shared/lib'
import { useKot } from '~/entities/messenger'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, Field, Heading, Input, OptionRow, Page, Row, SwitchRow, Text } from '~/shared/ui'

export function ProfilePage({ navigation }: ScreenProps<'Profile'>) {
  const { profile } = useKot()
  return (
    <Page title="Профиль" onBack={navigation.goBack} testID="profile">
      {profile === null ? <Text tone="muted">Загружаем…</Text> : <Form profile={profile} />}
    </Page>
  )
}

function Form({ profile }: { profile: Profile }) {
  const [name, setName] = useState(profile.name)
  const [about, setAbout] = useState(profile.about)
  const { busy, error, run } = useAction()
  // Имя сменили на другом устройстве, пока раздел открыт
  useEffect(() => setName(profile.name), [profile.name])
  useEffect(() => setAbout(profile.about), [profile.about])
  const changed = name.trim() !== profile.name || about.trim() !== profile.about

  return (
    <>
      <Field label="Ваше имя" hint="Его увидят собеседники. Имя ничего не доказывает: доказывает адрес">
        <Input testID="profile-name" value={name} maxLength={64} placeholder="Как вас зовут" onChangeText={setName} />
      </Field>
      <Field label="О себе">
        <Input testID="profile-about" value={about} maxLength={140} placeholder="Необязательно" onChangeText={setAbout} />
      </Field>
      <Row>
        <Button
          testID="profile-save"
          disabled={busy || !changed}
          onPress={() =>
            run(async () => {
              if (name.trim() !== profile.name) await renameSelf(name)
              if (about.trim() !== profile.about) await updateProfile({ about })
            })
          }
        >
          Сохранить
        </Button>
      </Row>

      <Heading>Состояние</Heading>
      {STATES.map((item) => (
        <OptionRow key={item.id} label={item.title} selected={item.id === profile.state} testID={'state-' + item.id} onPress={() => run(() => updateProfile({ state: item.id }))} />
      ))}
      <Text size="s" tone="muted">
        Состояние видят собеседники, пока вы в сети. Оно одно на все ваши устройства. При «Не беспокоить» уведомления на телефоне приходят без звука, а на компьютере их нет.
      </Text>

      <Heading>Что видят другие</Heading>
      <SwitchRow label="Показывать время, когда вы были в сети" note="Если выключить, точное время других вы тоже не увидите." value={profile.showSeen} onChange={(showSeen) => void run(() => updateProfile({ showSeen }))} />
      <SwitchRow label="Сообщать, что вы прочитали сообщение" note="Если выключить, кто прочитал ваши, вы тоже не увидите." value={profile.showReads} onChange={(showReads) => void run(() => updateProfile({ showReads }))} />
      {error !== null && <ErrorText>{error}</ErrorText>}
    </>
  )
}
