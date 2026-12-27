import { type ReactNode } from 'react'
import { t } from '@/shared/lang'
import { type PickKind } from '~/shared/native'
import { MenuRow, Sheet } from '~/shared/ui'

interface Props {
  onPick: (kind: PickKind) => void
  onDraw: () => void
  onClose: () => void
  // Пункты сверху: в «Сохранённых» это список дел, напоминание и пароль
  children?: ReactNode
}

// Что приложить к сообщению
export function AttachSheet({ onPick, onDraw, onClose, children }: Props) {
  const pick = (kind: PickKind) => () => {
    onClose()
    onPick(kind)
  }
  return (
    <Sheet onClose={onClose} testID="attach-sheet">
      {children}
      <MenuRow icon="Image" label={t('Фото или видео')} note={t('Можно сразу несколько. Фото уменьшатся, место съёмки из них уберётся')} testID="attach-gallery" onPress={pick('gallery')} />
      <MenuRow icon="Photo" label={t('Снять фото')} testID="attach-camera" onPress={pick('camera')} />
      <MenuRow
        icon="Brush"
        label={t('Нарисовать')}
        testID="attach-draw"
        onPress={() => {
          onClose()
          onDraw()
        }}
      />
      <MenuRow icon="File" label={t('Файл')} note={t('Можно сразу несколько. Уйдут как есть, до 2 ГБ каждый')} testID="attach-file" onPress={pick('file')} />
    </Sheet>
  )
}
