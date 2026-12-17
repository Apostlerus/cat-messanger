import { useRef } from 'react'
import { type Profile } from '@/entities/viewer'
import { usePhoto } from '@/shared/api'
import { Avatar, CameraIcon } from '@/shared/ui'
import { ACCEPT } from '../lib/avatar'
import s from './AvatarButton.module.css'

interface Props {
  profile: Profile
  size: number
  // Выбран файл картинки: дальше его обрезают кругом в отдельном окне
  onFile: (file: File) => void
}

// Свой кружок, по которому можно щёлкнуть, чтобы сменить аватарку. При наведении на нём появляется фотоаппарат
export function AvatarButton({ profile, size, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const photo = usePhoto(profile.avatar)
  return (
    <>
      <button
        type="button"
        className={s.root}
        style={{ width: size, height: size }}
        title="Сменить аватарку"
        aria-label="Сменить аватарку"
        data-testid="menu-avatar"
        onClick={() => input.current?.click()}
      >
        <Avatar seed={profile.address} name={profile.name} size={size} photo={photo} state={profile.state} />
        <span className={s.hover}>
          <CameraIcon size={Math.round(size * 0.4)} />
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        data-testid="menu-avatar-file"
        onChange={(evt) => {
          const file = evt.target.files?.[0]
          evt.target.value = ''
          if (file !== undefined) onFile(file)
        }}
      />
    </>
  )
}
