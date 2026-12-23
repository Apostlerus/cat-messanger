import { t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { type FileInfo } from '../model/types'

// Расширение файла большими буквами: «PDF», «ZIP». Пусто — расширения нет
const kindOf = (name: string) => {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase().slice(0, 8) : ''
}

// Что написать под именем файла. done — сколько байт уже здесь (useTransfer).
// loading — файл скачивается или ждёт того, у кого он есть; progress — доля скачанного, null — не скачивается
export function describeFile(file: FileInfo, done: number | null): { meta: string; loading: boolean; progress: number | null } {
  const kind = kindOf(file.name)
  const size = formatSize(file.size)
  const loading = file.state === 'auto' || file.state === 'asked'
  let meta: string
  if (file.state === 'ready') meta = size + (kind === '' ? '' : ' · ' + kind)
  else if (file.state === 'bad') meta = t('Файл пришёл испорченным')
  else if (file.state === 'idle') meta = t('{size} · сам не скачивается', { size })
  else if (done === null || done === 0) meta = t('{size} · ждёт, когда в сети будет устройство, у которого он есть', { size })
  else meta = t('{done} из {total}', { done: formatSize(done), total: size })
  return { meta, loading, progress: loading ? (done ?? 0) / Math.max(1, file.size) : null }
}
