// Первый запуск: choose — личности на устройстве нет, надо выбрать; pairing — устройство ждёт ответа первого;
// ready — личность есть, приложение работает
export interface SetupState {
  stage: 'choose' | 'pairing' | 'ready'
  // Запрос на подключение, который показывает новое устройство
  request?: string
}
