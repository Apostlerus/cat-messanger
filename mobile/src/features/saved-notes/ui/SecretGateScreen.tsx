import { type SecretGate } from '@/features/saved-notes'
import { setPasscode } from '@/entities/identity'
import { openSecrets } from '@/entities/message'
import { t } from '@/shared/lang'
import { PasscodeForm } from '~/entities/identity'
import { Text } from '~/shared/ui'
import { Cover } from './Cover'

// Код-пароль, который открывает сохранённые пароли. Если он ещё не задан, его придумывают здесь же: без него пароли
// увидел бы любой, у кого в руках телефон
export function SecretGateScreen({ gate }: { gate: SecretGate }) {
  if (gate.asking === null) return null
  const close = () => gate.answer(false)
  const done = () => gate.answer(true)
  if (gate.asking.enabled) {
    return (
      <Cover title={t('Код-пароль Kot')} onClose={close} testID="secret-gate">
        <PasscodeForm askNow submit={t('Открыть')} length={gate.asking.length} hint={t('Пароли будут открыты 5 минут, потом спрошу снова.')} action={openSecrets} onDone={done} onCancel={close} />
      </Cover>
    )
  }
  return (
    <Cover title={t('Сначала код-пароль')} onClose={close} testID="secret-gate">
      <Text testID="secret-no-passcode">{t('Сохранённые пароли открывает код-пароль Kot, а он ещё не задан. Придумайте его: Kot будет спрашивать его и при запуске.')}</Text>
      <Text style={{ marginTop: 8 }} weight="medium">
        {t('Забытый код восстановить нельзя. Останется только стереть данные с этого устройства.')}
      </Text>
      <PasscodeForm
        askNew
        submit={t('Задать код-пароль')}
        action={async (_now, passcode) => {
          await setPasscode(passcode)
          return openSecrets(passcode)
        }}
        onDone={done}
        onCancel={close}
      />
    </Cover>
  )
}
