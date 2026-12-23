// Связь окна с ядром: то же самое, что electron/preload.js на компьютере. Благодаря ей код из renderer/src
// (запросы, события, настройки) работает в телефоне без изменений: он знает только window.bridge и localStorage.
import { Linking } from 'react-native'
import { t } from '@/shared/lang'
import KotCore from '../../../modules/kot-core'

type Reply = { ok: true; result: unknown } | { ok: false; error: string }
type Listener = (message: { event: string; data: unknown }) => void

// Запрос мимо window.bridge: звонок на телефоне ведёт ядро, и у компьютера такого канала нет
export const ask = async (channel: string, method: string, params: unknown = {}): Promise<Reply> =>
  JSON.parse(await KotCore.ask(channel, method, JSON.stringify(params ?? {})))

const listeners = new Set<Listener>()
KotCore.addListener('message', ({ json }) => {
  const message = JSON.parse(json)
  for (const listener of [...listeners]) listener(message)
})

const later = (why: string) => async (): Promise<Reply> => ({ ok: false, error: why })

// Системе отдаётся только адрес страницы: по чужой ссылке другого вида она запустила бы программу
async function openLink({ url }: { url: string }): Promise<Reply> {
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: t('Это не адрес страницы') }
  return Linking.openURL(url).then(
    () => ({ ok: true, result: null }),
    () => ({ ok: false, error: t('Ссылку нечем открыть') })
  )
}

const bridge = {
  info: async () => {
    const reply = await ask('info', '')
    if (!reply.ok) throw new Error(reply.error)
    return reply.result
  },
  setup: (action: string, payload?: unknown) => ask('setup', action, payload),
  lock: (action: string, payload?: unknown) => ask('lock', action, payload),
  secret: (action: string, payload?: unknown) => ask('secret', action, payload),
  update: (action: string) => ask('update', action),
  request: (method: string, params?: unknown) => ask('request', method, params),
  onEvent: (listener: Listener) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  copy: (text: string) => KotCore.copy(text),
  // Число непрочитанных на значке приложения ставят сами уведомления
  unread: () => {},
  screen: later(t('Показа экрана на телефоне пока нет')),
  files: (action: string, payload?: unknown) => ask('files', action, payload),
  // open — открыть в браузере телефона, preview — что на странице
  links: (action: string, payload?: unknown) => (action === 'open' ? openLink(payload as { url: string }) : ask('links', action, payload)),
  // Файл к отправке выбирает система, а не страница: ярлык приходит вместе с выбором (pickAttachment)
  offerFile: later(t('Отправки файла со страницы на телефоне пока нет'))
}

const localStorage = {
  getItem: (name: string) => KotCore.pref(name),
  setItem: (name: string, value: string) => KotCore.setPref(name, String(value)),
  removeItem: (name: string) => KotCore.setPref(name, null)
}

Object.assign(globalThis, { bridge, localStorage })
