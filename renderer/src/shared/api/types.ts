// Понятия ядра, общие для нескольких сущностей окна

// Отозвано ли устройство: null — нет; pending — отзыв ещё подтверждается; done — подтверждён.
// Так ядро отвечает и про это устройство (профиль), и про каждое из списка своих устройств
export type Revoke = null | 'pending' | 'done'

// Событие в ленте группы: не сообщение, а то, что в ней произошло. Чьё оно, сказано рядом, в author.
//   created   создана; renamed — названа иначе: title — как
//   added     добавлен who; removed — исключён who; left — вышел сам автор
//   heir      ведёт группу теперь who
export interface GroupEvent {
  kind: 'created' | 'added' | 'removed' | 'left' | 'renamed' | 'heir'
  // Адрес человека, о котором речь
  who: string | null
  title: string | null
}
