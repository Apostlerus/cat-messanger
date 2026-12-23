import { useEffect, useState } from 'react'
import { copyToClipboard } from '@/shared/api'
import { t } from '@/shared/lang'
import { Button } from '~/shared/ui'

const SAID = 1500

// Копирует текст и на миг говорит, что скопировано
export function CopyButton({ text, label, testID }: { text: string; label: string; testID?: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => setDone(false), SAID)
    return () => clearTimeout(timer)
  }, [done])
  return (
    <Button variant="soft" icon={done ? 'Check' : 'Copy'} testID={testID} onPress={() => void copyToClipboard(text).then(() => setDone(true), () => {})}>
      {done ? t('Скопировано') : label}
    </Button>
  )
}
