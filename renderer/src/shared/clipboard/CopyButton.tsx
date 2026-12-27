import { useState } from 'react'
import { copyToClipboard } from '@/shared/api'
import { t } from '@/shared/lang'
import { Button, type ButtonProps } from '@/shared/ui'

interface Props {
  // Что положить в буфер обмена
  text: string
  // Как положить, если не строкой
  copy?: (text: string) => Promise<unknown>
  label: string
  variant?: ButtonProps['variant']
  size?: ButtonProps['size']
  testId?: string
}

// Кнопка, которая кладёт текст в буфер обмена и ненадолго пишет «Скопировано»
export function CopyButton({ text, copy = copyToClipboard, label, variant = 'soft', size, testId }: Props) {
  const [done, setDone] = useState(false)
  return (
    <Button
      variant={variant}
      size={size}
      data-testid={testId}
      onClick={async () => {
        await copy(text)
        setDone(true)
        setTimeout(() => setDone(false), 1500)
      }}
    >
      {done ? t('Скопировано') : label}
    </Button>
  )
}
