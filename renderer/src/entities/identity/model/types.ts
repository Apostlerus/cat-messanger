// Что сейчас на этом устройстве: choose — личности нет, надо выбрать; pairing — устройство ждёт ответа первого;
// locked — личность есть, но приложение заблокировано; ready — приложение работает
export interface SetupState {
  stage: 'choose' | 'pairing' | 'locked' | 'ready'
  // Запрос на подключение, который показывает новое устройство
  request?: string
  // Только у заблокированного
  ring?: Ring
}

// Что заблокированному окну известно о звонке: ringing — звонят сейчас, missed — был пропущенный, null — ничего.
// Кто звонит, главный процесс ему не говорит
export type Ring = 'ringing' | 'missed' | null

export interface LockSettings {
  // Задан ли код-пароль
  enabled: boolean
  // Через сколько миллисекунд без человека за компьютером блокироваться самому; 0 — никогда
  autoLock: number
  // Из каких сроков можно выбрать
  choices: number[]
}
