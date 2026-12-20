import { type Card } from '@/entities/message'
import { MenuRow } from '~/shared/ui'

// Что ещё можно положить в «Сохранённые», кроме картинок и файлов: верхние пункты того же меню
export function NewCardRows({ onPick }: { onPick: (kind: Card['kind']) => void }) {
  return (
    <>
      <MenuRow icon="Checklist" label="Список дел" testID="card-new-todo" onPress={() => onPick('todo')} />
      <MenuRow icon="Bell" label="Напоминание" testID="card-new-remind" onPress={() => onPick('remind')} />
      <MenuRow icon="Key" label="Пароль" note="Откроет только код-пароль" testID="card-new-secret" onPress={() => onPick('secret')} />
    </>
  )
}
