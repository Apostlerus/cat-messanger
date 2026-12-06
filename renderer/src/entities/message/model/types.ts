// Картинка в сообщении: то, что известно о ней без её байтов
export interface PictureInfo {
  mime: string
  // Размеры в точках: по ним окно отводит место ещё до загрузки
  width: number
  height: number
  // Размер в байтах
  size: number
  // ready — лежит на этом устройстве; wanted — ещё не скачана; bad — скачана, но это не та картинка, что заявлена
  state: 'ready' | 'wanted' | 'bad'
}

// Картинка, готовая к отправке. Байты идут строкой base64: так они проходят между процессами приложения
export interface PictureDraft {
  data: string
  mime: string
  width: number
  height: number
}

export interface FeedEntry {
  // Место в ленте этого устройства
  pos: number
  // Постоянное имя сообщения: журнал устройства и номер записи
  id: string
  mine: boolean
  // У сообщения с картинкой текст — подпись, он может быть пустым
  text: string
  image: PictureInfo | null
  // Когда написано, по часам автора
  ts: number
  // Когда пришло на это устройство
  at: number
  // История: написано до входа этого устройства в чат и получено разом
  history: boolean
  // Опоздавшее: встало в ленту после сообщений, написанных позже него
  late: boolean
  // Порядок закреплён большинством устройств чата
  fixed: boolean
}

export interface FeedPage {
  // Сколько всего записей в ленте
  size: number
  entries: FeedEntry[]
}
