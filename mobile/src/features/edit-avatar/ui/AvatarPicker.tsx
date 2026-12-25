import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { clearAvatar, uploadAvatar, type Profile } from '@/entities/viewer'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { OwnAvatar } from '~/entities/viewer'
import { portrait, type Portrait } from '~/shared/native'
import { Button, ErrorText, Icon, MenuRow, Sheet, Text, useColors } from '~/shared/ui'
import { AvatarCrop } from './AvatarCrop'

// Своя аватарка: какая сейчас, сменить, убрать. Из выбранной картинки сначала вырезают круг
export function AvatarPicker({ profile }: { profile: Profile }) {
  const c = useColors()
  const [choosing, setChoosing] = useState(false)
  const [source, setSource] = useState<Portrait | null>(null)
  const { busy, error, run } = useAction()
  // Ушли с экрана — выбранная картинка больше не нужна
  useEffect(() => () => portrait.drop(), [])
  const choose = () => setChoosing(true)
  const open = (from: 'gallery' | 'camera') => () => {
    setChoosing(false)
    void run(() => portrait.open(from), setSource)
  }
  const close = () => {
    setSource(null)
    portrait.drop()
  }

  return (
    <View style={s.root}>
      <Pressable testID="avatar" accessibilityRole="button" accessibilityLabel={t('Сменить аватарку')} disabled={busy} onPress={choose}>
        <OwnAvatar profile={profile} size={112} />
        <View style={[s.badge, { backgroundColor: c.accentFill, borderColor: c.bg }]}>
          <Icon name="Photo" color={c.onAccent} size={18} />
        </View>
      </Pressable>
      <Button variant="soft" testID="avatar-change" disabled={busy} onPress={choose}>
        {profile.avatar === null ? t('Выбрать фото') : t('Изменить фото')}
      </Button>
      <Text size="s" tone="muted" style={s.words}>
        {t('Аватарку видят все ваши собеседники и участники ваших групп. Анимация до 2 МБ остаётся анимацией.')}
      </Text>
      {error !== null && source === null && <ErrorText testID="avatar-error">{error}</ErrorText>}
      {choosing && (
        <Sheet title={t('Аватарка')} onClose={() => setChoosing(false)} testID="avatar-sheet">
          <MenuRow icon="Image" label={t('Выбрать из галереи')} testID="avatar-gallery" onPress={open('gallery')} />
          <MenuRow icon="Photo" label={t('Снять фото')} testID="avatar-camera" onPress={open('camera')} />
          {profile.avatar !== null && (
            <MenuRow
              icon="Trash"
              tone="danger"
              label={t('Убрать аватарку')}
              note={t('Вместо неё будет цветной кружок с буквами имени')}
              testID="avatar-clear"
              onPress={() => {
                setChoosing(false)
                void run(clearAvatar)
              }}
            />
          )}
        </Sheet>
      )}
      {source !== null && <AvatarCrop source={source} busy={busy} error={error} onCancel={close} onSave={(square) => run(async () => uploadAvatar(await portrait.cut(square)), close)} />}
    </View>
  )
}

const s = StyleSheet.create({
  root: { alignItems: 'center', gap: 12, paddingVertical: 12 },
  badge: { position: 'absolute', right: 0, bottom: 0, width: 36, height: 36, borderRadius: 18, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  words: { textAlign: 'center', maxWidth: 420 }
})
