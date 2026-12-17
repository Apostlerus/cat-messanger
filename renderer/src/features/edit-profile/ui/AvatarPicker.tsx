import { useEffect, useRef, useState } from 'react'
import { clearAvatar, uploadAvatar, type Profile } from '@/entities/viewer'
import { usePhoto } from '@/shared/api'
import { useAction } from '@/shared/lib'
import { Avatar, Button, ErrorText, ImageIcon, Text, TrashIcon } from '@/shared/ui'
import { ACCEPT, bakeAvatar, closeAvatar, openAvatar, type AvatarSource } from '../lib/avatar'
import { AvatarEditor } from './AvatarEditor'
import s from './AvatarPicker.module.css'

// Своя аватарка: какая сейчас, выбрать другую, убрать. Выбранную картинку сначала обрезают кругом
export function AvatarPicker({ profile }: { profile: Profile }) {
  const input = useRef<HTMLInputElement>(null)
  const [source, setSource] = useState<AvatarSource | null>(null)
  const { busy, error, run } = useAction()
  const photo = usePhoto(profile.avatar)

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
      <Avatar seed={profile.address} name={profile.name} size={96} photo={photo} />
      <div className={s.side}>
        <Text tone="muted" size="s">
          Аватарку видят все ваши собеседники и участники ваших групп. Подходят JPEG, PNG, WebP и GIF; анимация до 2 МБ остаётся анимацией.
        </Text>
        <div className={s.buttons}>
          <Button variant="soft" data-testid="avatar-choose" disabled={busy} onClick={() => input.current?.click()}>
            <ImageIcon size={18} />
            {profile.avatar === null ? 'Выбрать картинку' : 'Другая картинка'}
          </Button>
          {profile.avatar !== null && (
            <Button variant="dangerOutline" data-testid="avatar-clear" disabled={busy} onClick={() => run(clearAvatar)}>
              <TrashIcon size={18} />
              Убрать
            </Button>
          )}
        </div>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      </div>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        data-testid="avatar-file"
        onChange={(evt) => {
          const file = evt.target.files?.[0]
          evt.target.value = ''
          if (file !== undefined) run(() => openAvatar(file), setSource)
        }}
      />
    </div>
  )
}
