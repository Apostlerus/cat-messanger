// Как показывать время и адреса

const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' })
const dayWithYear = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

// 14:05
export const formatTime = (ms: number) => time.format(new Date(ms))

// «сегодня», «вчера», «5 декабря», «5 декабря 2025 г.»
export function formatDay(ms: number, now = Date.now()): string {
  const date = new Date(ms)
  const today = new Date(now)
  if (sameDay(date, today)) return 'сегодня'
  if (sameDay(date, new Date(now - 24 * 60 * 60 * 1000))) return 'вчера'
  return date.getFullYear() === today.getFullYear() ? day.format(date) : dayWithYear.format(date)
}

// Момент целиком, и прошлый и будущий: «сегодня, 15:00», «завтра, 9:00», «24 декабря, 18:30»
export function formatMoment(ms: number, now = Date.now()): string {
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  return (sameDay(new Date(ms), tomorrow) ? 'завтра' : formatDay(ms, now)) + ', ' + formatTime(ms)
}

// Когда: время, если сегодня, иначе день. Так подписаны чаты и найденные сообщения в списке слева
export function formatWhen(ms: number, now = Date.now()): string {
  const shown = formatDay(ms, now)
  return shown === 'сегодня' ? formatTime(ms) : shown
}

// Время написания опоздавшего сообщения: с днём, если оно написано не в день прихода
export function formatWritten(ts: number, at: number): string {
  if (sameDay(new Date(ts), new Date(at))) return formatTime(ts)
  return formatDay(ts, at) + ', ' + formatTime(ts)
}

// Промежуток времени грубо, в родительном падеже — для слов «дольше …»: «14 дней», «1 часа», «12 секунд»
export function formatSpan(ms: number): string {
  const units: [number, string, string][] = [
    [24 * 60 * 60 * 1000, 'дня', 'дней'],
    [60 * 60 * 1000, 'часа', 'часов'],
    [60 * 1000, 'минуты', 'минут'],
    [1000, 'секунды', 'секунд']
  ]
  for (const [size, one, many] of units) {
    if (ms < size) continue
    const count = Math.floor(ms / size)
    return count + ' ' + (count % 10 === 1 && count % 100 !== 11 ? one : many)
  }
  return 'секунды'
}

// Число со словом в нужной форме: 1 — one, 3 — few, 12 — many
function counted(count: number, one: string, few: string, many: string): string {
  const tens = count % 100
  const ones = count % 10
  return count + ' ' + (ones === 1 && tens !== 11 ? one : ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? few : many)
}

// «1 устройство», «3 устройства», «12 устройств»
export const formatDevices = (count: number) => counted(count, 'устройство', 'устройства', 'устройств')

// «1 участник», «3 участника», «12 участников»
export const formatPeople = (count: number) => counted(count, 'участник', 'участника', 'участников')

// Когда устройство отмечалось в сети. Отметка ставится не чаще раза в сутки, поэтому только день
export function formatSeen(ms: number | null): string {
  return ms === null ? 'в сети ещё не отмечалось' : 'отмечалось в сети: ' + formatDay(ms)
}

// Сколько идёт разговор: «0:05», «12:34», «1:02:03»
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const two = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  return (hours > 0 ? hours + ':' + two(minutes) : String(minutes)) + ':' + two(total % 60)
}

// Размер файла: «840 байт», «240 КБ», «1,2 МБ», «1,5 ГБ»
export function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' байт'
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' КБ'
  const short = (value: number) => value.toFixed(1).replace('.', ',').replace(/,0$/, '')
  if (bytes < 1024 * 1024 * 1024) return short(bytes / (1024 * 1024)) + ' МБ'
  return short(bytes / (1024 * 1024 * 1024)) + ' ГБ'
}

// Адрес длинный, в списках показываем начало и конец
export const shortAddress = (address: string) => address.slice(0, 6) + '…' + address.slice(-4)

export const dayKey = (ms: number) => {
  const date = new Date(ms)
  return date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate()
}
