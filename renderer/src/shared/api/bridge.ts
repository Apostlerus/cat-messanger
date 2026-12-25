// Связь окна с ядром. Весь остальной код окна ходит к ядру только через функции этого файла:
// запросы у каждой сущности свои (entities/*/api), а пересылка одна.
//
// window.bridge создаёт electron/preload.js. Переменную с именем bridge здесь заводить нельзя:
// в обычном скрипте страницы она столкнулась бы с window.bridge, и скрипт молча не запустился бы.

// Что ядро сообщает окну само: изменились чаты, лента, число устройств на связи, свои устройства;
// call — ход звонка, signal — сообщение окна собеседника во время звонка, going — групповые звонки, которые идут без нас;
// update — что известно о новой версии приложения; profile — свой профиль изменился (core/profiles.js);
// transfer — ход загрузки файла { id, pos, done, total }; sending — ход записи отправляемого файла { id, ticket, done, total }.
// reminders — какие напоминания сработали (core/reminders.js); remind — нажали на уведомление: показать это напоминание;
// open — нажали на уведомление о сообщении: показать этот чат (electron/notices.js);
// secrets — пароли чата «Сохранённые» открылись или закрылись (electron/secrets.js).
// guests — приглашение в Kot или просьбы о чате изменились (core/guests.js).
// Заблокированное окно получает только fatal и ring (звонят или звонок пропущен): их шлёт главный процесс
export interface CoreEvent {
  event:
    | 'chats'
    | 'feed'
    | 'peers'
    | 'devices'
    | 'call'
    | 'signal'
    | 'going'
    | 'warning'
    | 'fatal'
    | 'started'
    | 'ring'
    | 'update'
    | 'profile'
    | 'transfer'
    | 'sending'
    | 'reminders'
    | 'remind'
    | 'open'
    | 'secrets'
    | 'guests'
  data: any
}

// Имя экземпляра (--name) и версия приложения
export interface AppInfo {
  name: string
  version: string
}

type Reply = { ok: true; result: any } | { ok: false; error: string }

interface Bridge {
  info(): Promise<AppInfo>
  setup(action: string, payload?: unknown): Promise<Reply>
  lock(action: string, payload?: unknown): Promise<Reply>
  secret(action: string, payload?: unknown): Promise<Reply>
  update(action: string): Promise<Reply>
  request(method: string, params?: unknown): Promise<Reply>
  onEvent(listener: (message: CoreEvent) => void): () => void
  copy(text: string): Promise<void>
  unread(count: number): void
  screen(action: string, payload?: unknown): Promise<Reply>
  files(action: string, payload?: unknown): Promise<Reply>
  links(action: string, payload?: unknown): Promise<Reply>
  notices(action: string, payload?: unknown): Promise<Reply>
  offerFile(file: File): Promise<Reply>
  onDisk(file: File): boolean
}

const native = (window as unknown as { bridge: Bridge }).bridge

function unwrap<T>(reply: Reply): T {
  if (!reply.ok) throw new Error(reply.error)
  return reply.result as T
}

// Запрос к ядру. Отказ ядра становится исключением с его текстом
export const request = async <T>(method: string, params: unknown = {}) => unwrap<T>(await native.request(method, params))

// Запрос первого запуска: его обслуживает главный процесс, ядро в это время ещё не работает
export const setupRequest = async <T>(action: string, payload: unknown = {}) => unwrap<T>(await native.setup(action, payload))

// Запрос о код-пароле и блокировке: их ведёт тоже главный процесс
export const lockRequest = async <T>(action: string, payload: unknown = {}) => unwrap<T>(await native.lock(action, payload))

// Запрос о паролях чата «Сохранённые»: отдаёт их главный процесс, и только после код-пароля
export const secretRequest = async <T>(action: string, payload: unknown = {}) => unwrap<T>(await native.secret(action, payload))

// Запрос об обновлении приложения: его обслуживает тоже главный процесс
export const updateRequest = async <T>(action: string) => unwrap<T>(await native.update(action))

// Подписка на сообщения ядра. Возвращает отписку
export const onCoreEvent = (listener: (message: CoreEvent) => void) => native.onEvent(listener)

export const appInfo = () => native.info()

// Показ экрана в звонке: что можно показать и что выбрал человек. Это знает главный процесс, не ядро
export const screenRequest = async <T>(action: string, payload: unknown = {}) => unwrap<T>(await native.screen(action, payload))

// Буфер обмена: текст кладёт главный процесс
export const copyToClipboard = (text: string) => native.copy(text)

// Сколько непрочитанных во всех чатах: главный процесс ставит на значок в трее кружок с этим числом
export const reportUnread = (count: number) => native.unread(count)

// Файл сообщения на диске компьютера: сохранить, открыть, показать в папке. Это делает главный процесс
export const filesRequest = async <T>(action: string, payload: unknown = {}) => unwrap<T>(await native.files(action, payload))

// Ссылки в сообщениях: их открывает и загружает по ним страницы главный процесс, у окна сети нет
export const linksRequest = async <T>(action: string, payload: unknown) => unwrap<T>(await native.links(action, payload))

// Уведомления системы о сообщениях: показывает их главный процесс, он же помнит, включены ли они
export const noticesRequest = async <T>(action: string, payload: unknown = {}) => unwrap<T>(await native.notices(action, payload))

// Выбранный человеком файл: ярлык, имя и размер. null — у файла нет места на диске (вставлен из буфера обмена)
export interface OfferedFile {
  ticket: string
  name: string
  size: number
}
export const offerFile = async (file: File) => unwrap<OfferedFile | null>(await native.offerFile(file))

// Лежит ли файл на диске. Снимок экрана из буфера обмена — не лежит
export const onDisk = (file: File) => native.onDisk(file)
