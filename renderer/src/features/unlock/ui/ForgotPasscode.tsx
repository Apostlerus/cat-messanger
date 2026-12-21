import { useState } from 'react'
import { eraseDevice, type SetupState } from '@/entities/identity'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Text } from '@/shared/ui'
import s from './ForgotPasscode.module.css'

// Код забыт. Восстановить его нельзя, можно только начать на этом устройстве заново
export function ForgotPasscode({ onState }: { onState: (state: SetupState) => void }) {
  // closed — только кнопка; told — объяснение; sure — последний вопрос
  const [step, setStep] = useState<'closed' | 'told' | 'sure'>('closed')
  const { busy, error, run } = useAction()

  if (step === 'closed') {
    return (
      <Button variant="soft" data-testid="forgot" onClick={() => setStep('told')}>
        Забыли код?
      </Button>
    )
  }
  return (
    <div className={s.root} data-testid="forgot-text">
      <Text size="s">
        Восстановить код нельзя: данные зашифрованы, и без него их не прочтёт никто. Можно стереть с этого устройства
        личность и переписку и начать заново.
      </Text>
      <Text size="s">
        Если у вас есть другое устройство, чаты на нём останутся. Подключите это устройство к нему ещё раз, а прежнюю
        запись отзовите в «Моих устройствах».
      </Text>
      <Text size="s" tone="danger">
        Если устройство единственное, ваш адрес и вся переписка на нём пропадут навсегда.
      </Text>
      <Text size="s">Файлы, которые вы открывали из чатов, лежат в «Загрузках», в папке Kot. Их Kot не стирает.</Text>
      <Row>
        {step === 'told' ? (
          <Button variant="dangerOutline" size="s" data-testid="erase" onClick={() => setStep('sure')}>
            Стереть данные
          </Button>
        ) : (
          <Button variant="danger" size="s" data-testid="erase-confirm" disabled={busy} onClick={() => run(eraseDevice, onState)}>
            {busy ? 'Стираем…' : 'Да, стереть навсегда'}
          </Button>
        )}
        <Button variant="soft" size="s" disabled={busy} onClick={() => setStep('closed')}>
          Отмена
        </Button>
      </Row>
      {error !== null && <ErrorText data-testid="erase-error">{error}</ErrorText>}
    </div>
  )
}
