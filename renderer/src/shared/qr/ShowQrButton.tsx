import { useState } from 'react'
import { t } from '@/shared/lang'
import { Button, Dialog, DialogActions, QrIcon, Text } from '@/shared/ui'
import { QrCode } from './QrCode'
import s from './Qr.module.css'

interface Props {
  // Что зашифровать: адрес, приглашение, запрос или ответ на подключение
  text: string
  // Заголовок окна с кодом: «Мой адрес», «Приглашение в чат»
  title: string
  // Пояснение под кодом: кому его показывать и что тот должен нажать
  hint: string
  testId?: string
}

// Кнопка «QR-код»: открывает окно с крупным QR-кодом строки. Его читают камерой или со снимка экрана
export function ShowQrButton({ text, title, hint, testId }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="soft" className={s.button} data-testid={testId} onClick={() => setOpen(true)}>
        <QrIcon size={18} />
        {t('QR-код')}
      </Button>
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          <div className={s.show} data-testid="qr-show">
            <QrCode text={text} />
            <Text tone="muted" size="s" className={s.hint}>
              {hint}
            </Text>
          </div>
          <DialogActions>
            <Button data-testid="qr-show-done" onClick={() => setOpen(false)}>
              {t('Готово')}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  )
}
