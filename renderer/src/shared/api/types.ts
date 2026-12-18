// Понятия ядра, общие для нескольких сущностей окна

// Отозвано ли устройство: null — нет; pending — отзыв ещё подтверждается; done — подтверждён.
// Так ядро отвечает и про это устройство (профиль), и про каждое из списка своих устройств
export type Revoke = null | 'pending' | 'done'

// Событие в ленте группы: не сообщение, а то, что в ней произошло. Чьё оно, сказано рядом, в author.
//   created   создана; renamed — названа иначе: title — как
//   added     добавлен who; removed — исключён who; left — вышел сам автор
//   heir      ведёт группу теперь who
//   helper    помощником назначен who; unhelper — who больше не помощник
//   took      автор, помощник, ведёт группу вместо who, которого давно не видно
export interface GroupEvent {
  kind: 'created' | 'added' | 'removed' | 'left' | 'renamed' | 'heir' | 'helper' | 'unhelper' | 'took'
  // Адрес человека, о котором речь
  who: string | null
  title: string | null
}

// Аватарка человека (core/profiles.js): отпечаток картинки, её вид и размеры в точках.
// crop — какой квадрат картинки показывать в кружке; null — картинка уже квадратная, показывать всю
export interface AvatarRef {
  hash: string
  mime: string
  size: number
  width: number
  height: number
  crop: { x: number; y: number; side: number } | null
}

// Состояние, которое человек выбрал себе: в сети, нет на месте, много дел, не беспокоить
export type PresenceState = 'online' | 'away' | 'busy' | 'dnd'
