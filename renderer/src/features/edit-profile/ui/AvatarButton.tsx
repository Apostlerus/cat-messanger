import { useRef, type Ref } from 'react'
import { type Profile } from '@/entities/viewer'
import { usePhoto } from '@/shared/api'
import { t } from '@/shared/lang'
import { Avatar, CameraIcon } from '@/shared/ui'
import { ACCEPT } from '../lib/avatar'
import s from './AvatarButton.module.css'

interface Props {
  profile: Profile
  size: number
  // Выбран файл картинки: дальше его обрезают кругом
  onFile: (file: File) => void
  // Показать на кружке точку состояния: в меню она есть, в настройках состояние выбирают рядом
  presence?: boolean
  disabled?: boolean
  // Имена для проверок: кружок и скрытое поле выбора файла
  testId?: string
  fileTestId?: string
  // Кнопка рядом с кружком («Изменить фото») нажимает его самого
  ref?: Ref<HTMLButtonElement>
}

// Свой кружок, по которому можно щёлкнуть, чтобы сменить аватарку. При наведении на нём появляется фотоаппарат
export function AvatarButton({ profile, size, onFile, presence = true, disabled = false, testId = 'menu-avatar', fileTestId = 'menu-avatar-file', ref }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const photo = usePhoto(profile.avatar)
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={s.root}
        style={{ width: size, height: size }}
        title={t('Сменить аватарку')}
        aria-label={t('Сменить аватарку')}
        data-testid={testId}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <Avatar seed={profile.address} name={profile.name} size={size} photo={photo} state={presence ? profile.state : undefined} />
        <span className={s.hover}>
          <CameraIcon size={Math.round(size * 0.4)} />
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        data-testid={fileTestId}
        onChange={(evt) => {
          const file = evt.target.files?.[0]
          evt.target.value = ''
          if (file !== undefined) onFile(file)
        }}
      />
    </>
  )
}
