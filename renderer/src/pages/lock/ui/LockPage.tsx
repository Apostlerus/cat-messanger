import { useEffect, useState } from 'react'
import { Peek, Scene } from '@/features/new-year'
import { ForgotPasscode, UnlockForm } from '@/features/unlock'
import { type Ring, type SetupState } from '@/entities/identity'
import { onCoreEvent } from '@/shared/api'
import { t } from '@/shared/lang'
import { playSound } from '@/shared/sound'
import { Card, ErrorText, LockIcon, Middle, Text, Wallpaper } from '@/shared/ui'
import s from './LockPage.module.css'

interface Props {
  state: SetupState
  onState: (state: SetupState) => void
}

// Приложение заблокировано. Окно не знает ни чатов, ни имён: главный процесс их ему не отдаёт
export function LockPage({ state, onState }: Props) {
  const [ring, setRing] = useState<Ring>(state.ring ?? null)
  const [fatal, setFatal] = useState<string | null>(null)

  useEffect(
    () =>
      onCoreEvent((message) => {
        if (message.event === 'ring') setRing(message.data.ring)
        else if (message.event === 'fatal') setFatal(message.data.text)
      }),
    []
  )

  // Звонок слышен и под замком. Мелодия умолкает, когда звонок кончился или код введён.
  // С видео ли звонят, под замком не видно: звучит мелодия обычного звонка
  useEffect(() => (ring === 'ringing' ? playSound('call') : undefined), [ring])

  return (
    <Wallpaper page data-testid="lock" data-ring={ring ?? 'none'}>
      <Scene tall lights={false}>
        <Middle above={<Peek />}>
          <Card variant="elevated" className={s.card}>
            <LockIcon size={44} />
            <h1>{t('Kot заблокирован')}</h1>
            {ring === 'ringing' && (
              <Text tone="accent" weight="medium" data-testid="lock-ring">
                {t('Вам звонят. Введите код, чтобы ответить')}
              </Text>
            )}
            {ring === 'missed' && <Text data-testid="lock-ring">{t('Есть пропущенный звонок')}</Text>}
            {fatal !== null && <ErrorText>{fatal}</ErrorText>}
            <UnlockForm length={state.length ?? null} onState={onState} />
            <ForgotPasscode onState={onState} />
          </Card>
        </Middle>
      </Scene>
    </Wallpaper>
  )
}
