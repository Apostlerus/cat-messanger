import { type GroupEvent } from '@/shared/api'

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

// Картинка своей коллекции: гифка или стикер (core/collection.js). chat и pos — где лежит её запись в «Сохранённых»,
// id — постоянное имя этой записи: по нему картинка кэшируется, как картинка любого сообщения
export interface OwnPicture {
  chat: string
  pos: number
  id: string
  width: number
  height: number
}

// Где файл или голосовое: ready — лежит на этом устройстве; auto — скачивается само; asked — скачивается, потому что
// попросили; idle — сам не скачивается (файл больше 20 МБ), ждёт «Скачать»; bad — скачанное не то, что заявлено
export type TransferState = 'ready' | 'auto' | 'asked' | 'idle' | 'bad'

// Файл в сообщении (с 0.17.0)
export interface FileInfo {
  // Имя без папок, как его назвал отправитель
  name: string
  // Вид файла, как его назвала система отправителя; бывает пустым
  mime: string
  size: number
  state: TransferState
  // Сколько байт уже здесь, пока файл скачивается; null — не скачивается
  done: number | null
}

// Голосовое сообщение (с 0.17.0)
export interface VoiceInfo {
  mime: string
  size: number
  // Длина в миллисекундах
  duration: number
  // Громкость по долям записи, каждая от 0 до 31; пустой список — неизвестна
  wave: number[]
  state: TransferState
}

// Картинка, готовая к отправке. Байты идут строкой base64: так они проходят между процессами приложения
export interface PictureDraft {
  data: string
  mime: string
  width: number
  height: number
}

// То же на телефоне: байты остаются у системы под ярлыком, и ядро берёт их само, когда сообщение уходит
export interface PictureTicket {
  ticket: string
  mime: string
  width: number
  height: number
}

// Файл, выбранный к отправке (с 0.17.0). ticket — ярлык главного процесса на файл с места на диске;
// data — байты строкой base64 у небольшого файла, у которого места на диске нет (его вставили из буфера обмена)
export interface FileDraft {
  name: string
  size: number
  mime: string
  ticket: string | null
  data: string | null
}

// Что уходит вместе с сообщением: картинка или файл
export type OutgoingAttachment = { kind: 'picture'; picture: PictureDraft | PictureTicket } | { kind: 'file'; file: FileDraft }

// На какое сообщение ответ: каким оно было, когда отвечали
export interface ReplyInfo {
  // Постоянное имя того сообщения: по нему окно находит его в ленте
  id: string
  // Его написал сам человек
  mine: boolean
  // Адрес его автора
  author: string
  // Начало его текста; у стикера — текст стикера
  text: string
  // В нём была картинка
  image: boolean
}

// Превью ссылки в сообщении (с 0.26.0). Составила его программа отправителя: какой адрес оно откроет, решает
// previewUrl (lib/preview.ts), а не само превью
export interface LinkPreview {
  // Ссылка из текста, буква в букву
  url: string
  title: string
  text: string
  // Размеры картинки в точках; сама она читается отдельно
  image: { width: number; height: number } | null
}

// Превью, готовое к отправке: картинка — JPEG строкой base64
export interface PreviewDraft extends LinkPreview {
  image: { data: string; width: number; height: number } | null
}

// Упоминание в тексте сообщения (с 0.26.0, core/mentions.js): место [start, end) и кого зовут — адрес человека,
// 'all' (всех) или 'here' (кто был на связи). me — это сам человек
export interface MentionSpan {
  start: number
  end: number
  who: string
  me: boolean
}

// Реакция на сообщение: какой кот и кто его поставил
export interface ReactionInfo {
  cat: string
  count: number
  // Среди поставивших — сам человек
  mine: boolean
  // Адреса поставивших
  people: string[]
}

// Повтор напоминания
export type Repeat = 'none' | 'day' | 'week' | 'month' | 'year'

// На сколько отложить напоминание: на 10 минут, на час, до завтрашнего утра
export type Snooze = '10m' | '1h' | 'tomorrow'

export interface TodoItem {
  id: string
  text: string
  done: boolean
}

// Карточка чата «Сохранённые» (core/cards.js)
export interface TodoCard {
  kind: 'todo'
  // Бывает пустым
  title: string
  items: TodoItem[]
}

export interface RemindCard {
  kind: 'remind'
  text: string
  // Когда напомнить; plan — время по расписанию: если напоминание отложили, они разные
  at: number
  plan: number
  repeat: Repeat
  // Когда выполнено; null — ещё ждёт. У повторяющегося всегда null: «Готово» сдвигает его к следующему разу
  done: number | null
}

// Пароль без самого пароля: его отдаёт главный процесс после код-пароля (readSecret)
export interface SecretCard {
  kind: 'secret'
  title: string
  login: string
  site: string
  // Есть ли к нему заметка
  noted: boolean
}

export type Card = TodoCard | RemindCard | SecretCard

// Карточка, какой её заводят или правят: у нового дела id нет, seen — дела, которые человек видел, когда правил
export type CardDraft =
  | { kind: 'todo'; title: string; items: { id?: string; text: string }[]; seen: string[] }
  | { kind: 'remind'; text: string; at: number; repeat: Repeat }
  | { kind: 'secret'; title: string; login: string; password: string; site: string; note: string }

// Откуда сообщение сохранено: кто написал (пусто, если сам человек), в каком чате или группе и когда
export interface KeptFrom {
  who: string
  mine: boolean
  chat: string
  group: boolean
  ts: number
}

// Сработавшее напоминание (core/reminders.js): чат и место в ленте, постоянное имя сообщения
export interface DueReminder {
  id: string
  pos: number
  msg: string
  text: string
  at: number
  repeat: Repeat
  // Его время прошло, пока Kot был выключен
  missed: boolean
}

export interface FeedEntry {
  // Место в ленте этого устройства
  pos: number
  // Постоянное имя сообщения: журнал устройства и номер записи
  id: string
  mine: boolean
  // Только в группе: адрес автора и событие, если это не сообщение. В чате на двоих оба null
  author: string | null
  event: GroupEvent | null
  // У сообщения с картинкой или файлом текст — подпись, он может быть пустым
  text: string
  image: PictureInfo | null
  file: FileInfo | null
  voice: VoiceInfo | null
  // Когда написано, по часам автора
  ts: number
  // Когда пришло на это устройство
  at: number
  // История: написано до входа этого устройства в чат и получено разом
  history: boolean
  // Опоздавшее: встало в ленту после сообщений, написанных позже него
  late: boolean
  // В чате на двоих — порядок закреплён большинством устройств; в группе — сообщение есть хотя бы у одного участника
  fixed: boolean
  // Своё сообщение, которое прочитали: сколько человек и когда первый из них; at = null — время неизвестно.
  // null — никто или Kot об этом ещё не знает
  read: { count: number; at: number | null } | null
  // Ответ: на какое сообщение; null — не ответ
  reply: ReplyInfo | null
  // Превью ссылки из текста; null — его нет
  preview: LinkPreview | null
  // Кого зовут в тексте; бывает только в группе
  mentions: MentionSpan[]
  // Зовёт ли сообщение самого человека: по имени, вместе со всеми или с теми, кто был на связи
  call: 'me' | 'all' | 'here' | null
  // Когда исправлено, по часам автора; null — не исправлялось
  edited: number | null
  // 'others' — своё сообщение, убранное у собеседника или у участников группы: его видит только сам человек
  removed: 'others' | null
  // Реакции в порядке котов; пустой список — реакций нет
  reactions: ReactionInfo[]
  // Только в чате «Сохранённые»: список дел, напоминание или пароль — и откуда сообщение сохранено
  card: Card | null
  from: KeptFrom | null
}

// Кто прочитал сообщение; at = null — время неизвестно
export interface MessageReader {
  address: string
  at: number | null
}

export interface FeedPage {
  // Сколько всего записей в ленте, вместе с убранными
  size: number
  // Есть ли раньше показанных ещё записи для показа
  earlier: boolean
  entries: FeedEntry[]
}

// Найденное поиском сообщение
export interface FoundMessage {
  chatId: string
  // Место в ленте чата
  pos: number
  id: string
  mine: boolean
  // Только в группе: адрес автора
  author: string | null
  // Когда написано и время, по которому сообщение стоит в ленте
  ts: number
  at: number
  // Это подпись к картинке
  image: boolean
  // Отрывок в одну строку вокруг найденного
  text: string
  // Места найденного в отрывке: [начало, конец)
  marks: [number, number][]
}

export interface FoundPage {
  // Сколько найдено всего
  total: number
  // Новые первыми, не больше запрошенного
  results: FoundMessage[]
}

// У кого убрать сообщение: только у себя, у остальных или у всех
export type RemoveScope = 'me' | 'others' | 'all'
