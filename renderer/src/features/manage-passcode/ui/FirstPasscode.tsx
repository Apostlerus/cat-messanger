import { PASSCODE_HINT, PasscodeFields, setFirstPasscode, type SetupState } from '@/entities/identity'
import { Text } from '@/shared/ui'

// Первый запуск там, где система ключи не хранит (Linux без связки ключей): код-пароль задают до того, как появится
// личность, иначе её ключ лежал бы на диске открытым
export function FirstPasscode({ onState }: { onState: (state: SetupState) => void }) {
  return (
    <div data-testid="first-passcode">
      <Text>
        Сначала придумайте код-пароль. В этой системе нет связки ключей (GNOME или KDE), и беречь ключ вашей личности
        некому, поэтому Kot запрёт его кодом. Спрашивать код он будет при каждом запуске.
      </Text>
      <Text>
        <b>Забытый код восстановить нельзя.</b> Останется только стереть данные с этого устройства.
      </Text>
      <PasscodeFields askCurrent={false} askNew submit="Дальше" hint={PASSCODE_HINT} action={(_current, passcode) => setFirstPasscode(passcode)} onDone={onState} />
    </div>
  )
}
