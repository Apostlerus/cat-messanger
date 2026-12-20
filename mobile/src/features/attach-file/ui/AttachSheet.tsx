import { type PickKind } from '~/shared/native'
import { MenuRow, Sheet } from '~/shared/ui'

interface Props {
  onPick: (kind: PickKind) => void
  onClose: () => void
}

// Что приложить к сообщению
export function AttachSheet({ onPick, onClose }: Props) {
  const pick = (kind: PickKind) => () => {
    onClose()
    onPick(kind)
  }
  return (
    <Sheet onClose={onClose} testID="attach-sheet">
      <MenuRow icon="Image" label="Фото или видео" note="Фото уменьшится, место съёмки из него уберётся" testID="attach-gallery" onPress={pick('gallery')} />
      <MenuRow icon="Photo" label="Снять фото" testID="attach-camera" onPress={pick('camera')} />
      <MenuRow icon="File" label="Файл" note="Уйдёт как есть, до 2 ГБ" testID="attach-file" onPress={pick('file')} />
    </Sheet>
  )
}
