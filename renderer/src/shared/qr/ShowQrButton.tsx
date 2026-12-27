import { useState } from 'react'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { Button, Dialog, DialogActions, IconButton, QrIcon, Text } from '@/shared/ui'
import { copyQr } from './copyQr'
import { QrCode } from './QrCode'
import s from './Qr.module.css'

interface Props {
  // Что зашифровать: адрес, приглашение, запрос или ответ на подключение
  text: string
  // Заголовок окна с кодом: «Мой адрес», «Приглашение в чат»
  title: string
  // Пояснение под кодом: кому его показывать и что тот должен нажать
  hint: string
  // Один значок без подписи: в тесной строке
  compact?: boolean
  // Код можно взять картинкой: вставить в письмо или в другой мессенджер
  asPicture?: boolean
  testId?: string
}

// Кнопка «QR-код»: открывает окно с крупным QR-кодом строки. Его читают камерой или со снимка экрана
export function ShowQrButton({ text, title, hint, compact = false, asPicture = false, testId }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {compact ? (
        <IconButton label={t('QR-код')} tone="accent" data-testid={testId} onClick={() => setOpen(true)}>
          <QrIcon size={22} />
        </IconButton>
      ) : (
        <Button variant="soft" className={s.button} data-testid={testId} onClick={() => setOpen(true)}>
          <QrIcon size={18} />
          {t('QR-код')}
        </Button>
      )}
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          <div className={s.show} data-testid="qr-show">
            <QrCode text={text} />
            <Text tone="muted" size="s" className={s.hint}>
              {hint}
            </Text>
          </div>
          <DialogActions>
            {asPicture && <CopyButton text={text} copy={copyQr} label={t('Скопировать картинкой')} testId="qr-show-copy" />}
            <Button data-testid="qr-show-done" onClick={() => setOpen(false)}>
              {t('Готово')}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  )
}
