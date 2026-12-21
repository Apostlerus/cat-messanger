import { useAction } from '@/shared/lib'
import { share } from '~/shared/native'
import { Button, ErrorText } from '~/shared/ui'

// Отправить текст другой программой: в Telegram, SMS, почту. Кому — человек выбирает в окне системы.
// picture — клетки QR-кода: тогда уходит картинка с ним, а текст под ней
export function ShareButton({ text, picture = null, label, variant = 'primary', testID }: { text: string; picture?: string[] | null; label: string; variant?: 'primary' | 'soft'; testID?: string }) {
  const { busy, error, run } = useAction()
  return (
    <>
      <Button variant={variant} icon="Share" testID={testID} disabled={busy} onPress={() => run(() => share(text, picture))}>
        {label}
      </Button>
      {error !== null && <ErrorText>{error}</ErrorText>}
    </>
  )
}
