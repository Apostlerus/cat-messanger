import { useState } from 'react'
import { formatSize } from '@/shared/lib'
import { Attachment, AttachmentAction, CloseIcon, DownloadIcon, FileIcon } from '@/shared/ui'
import { fetchFile, openFile, saveFile, showFile, stopFile } from '../api/messageApi'
import { useTransfer } from '../lib/transfer'
import { type FeedEntry, type FileInfo } from '../model/types'

interface Props {
  chatId: string
  entry: FeedEntry
  file: FileInfo
}

// Расширение файла большими буквами: «PDF», «ZIP». Пусто — расширения нет
const kindOf = (name: string) => {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase().slice(0, 8) : ''
}

// Файл в сообщении: имя, размер и что с ним можно сделать. Файл до 20 МБ скачивается сам, больше — по нажатию.
// Скачанный открывается программой Windows, показывается в папке или сохраняется, куда скажут
export function MessageFile({ chatId, entry, file }: Props) {
  const done = useTransfer(chatId, entry.pos, file.done)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = (fn: () => Promise<unknown>) => async () => {
    if (busy) return
    setBusy(true)
    setNote(null)
    try {
      await fn()
    } catch (err) {
      setNote((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const open = run(async () => {
    const result = await openFile(chatId, entry.pos, file.name)
    if (!result.opened) setNote('Kot сам не запускает программы: файл показан в папке')
  })
  const show = run(() => showFile(chatId, entry.pos, file.name))
  const save = run(async () => {
    const result = await saveFile(chatId, entry.pos, file.name)
    if (result !== null) setNote('Сохранён')
  })
  const fetch = run(() => fetchFile(chatId, entry.pos))
  const stop = run(() => stopFile(chatId, entry.pos))

  const kind = kindOf(file.name)
  const size = formatSize(file.size)
  const loading = file.state === 'auto' || file.state === 'asked'
  const progress = loading ? (done ?? 0) / Math.max(1, file.size) : null

  let meta: string
  if (file.state === 'ready') meta = size + (kind === '' ? '' : ' · ' + kind)
  else if (file.state === 'bad') meta = 'Файл пришёл испорченным'
  else if (file.state === 'idle') meta = size + ' · сам не скачивается'
  else if (done === null || done === 0) meta = size + ' · ждёт, когда в сети будет устройство, у которого он есть'
  else meta = formatSize(done) + ' из ' + size

  return (
    <Attachment
      data-testid="message-file"
      data-state={file.state}
      data-done={done ?? undefined}
      data-name={file.name}
      icon={file.state === 'idle' ? <DownloadIcon /> : loading ? <CloseIcon /> : <FileIcon />}
      iconLabel={file.state === 'idle' ? 'Скачать' : loading ? 'Остановить загрузку' : file.state === 'ready' ? 'Открыть' : 'Файл'}
      onAct={file.state === 'idle' ? fetch : loading ? stop : file.state === 'ready' ? open : undefined}
      progress={progress}
      title={
        <span title={file.name} data-testid="file-name">
          {file.name}
        </span>
      }
      meta={note ?? meta}
      actions={
        file.state === 'ready' ? (
          <>
            <AttachmentAction data-testid="file-open" disabled={busy} onClick={open}>
              Открыть
            </AttachmentAction>
            <AttachmentAction data-testid="file-show" disabled={busy} onClick={show}>
              Показать в папке
            </AttachmentAction>
            <AttachmentAction data-testid="file-save" disabled={busy} onClick={save}>
              Сохранить как…
            </AttachmentAction>
          </>
        ) : file.state === 'idle' ? (
          <AttachmentAction data-testid="file-fetch" disabled={busy} onClick={fetch} title="Файл придёт, пока в сети отправитель или тот, кто его уже скачал">
            Скачать
          </AttachmentAction>
        ) : loading ? (
          <AttachmentAction data-testid="file-stop" disabled={busy} onClick={stop}>
            Остановить
          </AttachmentAction>
        ) : undefined
      }
    />
  )
}
