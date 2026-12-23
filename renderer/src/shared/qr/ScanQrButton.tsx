import { useState } from 'react'
import { t } from '@/shared/lang'
import { Button, QrIcon } from '@/shared/ui'
import { ScanQrDialog } from './ScanQrDialog'
import s from './Qr.module.css'

interface Props {
  // Код прочитан: строка из него
  onRead: (text: string) => void
  testId?: string
}

// Кнопка «Сканировать QR»: открывает окно, где код читают камерой или с картинки
export function ScanQrButton({ onRead, testId }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="soft" className={s.button} data-testid={testId} onClick={() => setOpen(true)}>
        <QrIcon size={18} />
        {t('Сканировать QR')}
      </Button>
      {open && <ScanQrDialog onRead={onRead} onClose={() => setOpen(false)} />}
    </>
  )
}
