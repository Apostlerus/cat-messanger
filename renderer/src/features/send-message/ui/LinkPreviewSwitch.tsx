import { useState } from 'react'
import { SwitchItem } from '@/shared/ui'
import { PREVIEW_HINT, PREVIEW_LABEL, previewsOn, savePreviews } from '../lib/previewSetting'

// Превью ссылок в своих сообщениях. Выбор запоминается на этом устройстве
export function LinkPreviewSwitch() {
  const [on, setOn] = useState(previewsOn)
  return (
    <SwitchItem
      label={PREVIEW_LABEL}
      hint={PREVIEW_HINT}
      checked={on}
      data-testid="link-previews-switch"
      onChange={(next) => {
        savePreviews(next)
        setOn(next)
      }}
    />
  )
}
