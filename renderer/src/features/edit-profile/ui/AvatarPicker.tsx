import { useEffect, useState } from 'react'
import { clearAvatar, uploadAvatar, type Profile } from '@/entities/viewer'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Text, TrashIcon } from '@/shared/ui'
import { bakeAvatar, closeAvatar, openAvatar, type AvatarSource } from '../lib/avatar'
import { AvatarButton } from './AvatarButton'
import { AvatarEditor } from './AvatarEditor'
import s from './AvatarPicker.module.css'

// Своя аватарка: какая сейчас, сменить щелчком по кружку, убрать. Выбранную картинку сначала обрезают кругом
export function AvatarPicker({ profile }: { profile: Profile }) {
  const [source, setSource] = useState<AvatarSource | null>(null)
  const { busy, error, run } = useAction()

  // Предпросмотр держит картинку в памяти окна: отпускаем, когда он больше не нужен
  useEffect(() => () => (source === null ? undefined : closeAvatar(source)), [source])

  if (source !== null) {
    return (
      <AvatarEditor
        source={source}
        busy={busy}
        error={error}
        onCancel={() => setSource(null)}
        onSave={(square) => run(async () => uploadAvatar(await bakeAvatar(source, square)), () => setSource(null))}
      />
    )
  }

  return (
    <div className={s.root}>
      <AvatarButton
        profile={profile}
        size={96}
        presence={false}
        disabled={busy}
        testId="avatar-choose"
        fileTestId="avatar-file"
        onFile={(file) => run(() => openAvatar(file), setSource)}
      />
      <div className={s.side}>
        <Text tone="muted" size="s">
          {t('Щёлкните по кружку, чтобы сменить аватарку. Её видят все ваши собеседники и участники ваших групп. Подходят JPEG, PNG, WebP и GIF; анимация до 2 МБ остаётся анимацией.')}
        </Text>
        {profile.avatar !== null && (
          <div className={s.buttons}>
            <Button variant="dangerOutline" data-testid="avatar-clear" disabled={busy} onClick={() => run(clearAvatar)}>
              <TrashIcon size={18} />
              {t('Убрать аватарку')}
            </Button>
          </div>
        )}
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      </div>
    </div>
  )
}
