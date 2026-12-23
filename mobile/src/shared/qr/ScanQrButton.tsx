import { useState } from 'react'
import { t } from '@/shared/lang'
import { Button } from '~/shared/ui'
import { ScanQrScreen } from './ScanQrScreen'

// Кнопка «Сканировать QR»: открывает камеру во весь экран. onRead — строка из прочитанного кода
export function ScanQrButton({ onRead, testID }: { onRead: (text: string) => void; testID?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="soft" icon="Qr" testID={testID} onPress={() => setOpen(true)}>
        {t('Сканировать QR')}
      </Button>
      {open && <ScanQrScreen onRead={onRead} onClose={() => setOpen(false)} />}
    </>
  )
}
