import { useEffect, useState } from 'react'
import { uploadAvatar } from '@/entities/viewer'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Dialog, ErrorText, Text } from '@/shared/ui'
import { bakeAvatar, closeAvatar, openAvatar, type AvatarSource } from '../lib/avatar'
import { AvatarEditor } from './AvatarEditor'

interface Props {
  // Картинка, выбранная щелчком по своему кружку в меню
  file: File
  onClose: () => void
}

// Новая аватарка из меню: та же обрезка кругом, что в «Настройки» → «Профиль», только в своём окне
export function AvatarDialog({ file, onClose }: Props) {
  const [source, setSource] = useState<AvatarSource | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  useEffect(() => {
    // Окно закрыли, пока картинка открывалась: открытую сразу отпускаем
    let alive = true
    openAvatar(file).then(
      (opened) => (alive ? setSource(opened) : closeAvatar(opened)),
      (err: Error) => alive && setFailed(err.message)
    )
    return () => {
      alive = false
    }
  }, [file])
  // Предпросмотр держит картинку в памяти окна: отпускаем, когда он больше не нужен
  useEffect(() => () => (source === null ? undefined : closeAvatar(source)), [source])

  return (
    <Dialog title={t('Аватарка')} onClose={onClose}>
      {source !== null ? (
        <AvatarEditor
          source={source}
          busy={busy}
          error={error}
          onCancel={onClose}
          onSave={(square) => run(async () => uploadAvatar(await bakeAvatar(source, square)), onClose)}
        />
      ) : failed !== null ? (
        <ErrorText data-testid="dialog-error">{failed}</ErrorText>
      ) : (
        <Text tone="muted">{t('Открываю картинку…')}</Text>
      )}
    </Dialog>
  )
}
