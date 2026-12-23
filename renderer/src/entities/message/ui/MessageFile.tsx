import { useState } from 'react'
import { t } from '@/shared/lang'
import { Attachment, AttachmentAction, CloseIcon, DownloadIcon, FileIcon } from '@/shared/ui'
import { fetchFile, openFile, saveFile, showFile, stopFile } from '../api/messageApi'
import { describeFile } from '../lib/describeFile'
import { useTransfer } from '../lib/transfer'
import { type FeedEntry, type FileInfo } from '../model/types'

interface Props {
  chatId: string
  entry: FeedEntry
  file: FileInfo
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
    if (!result.opened) setNote(t('Такие файлы Kot сам не открывает: он показан в папке'))
  })
  const show = run(() => showFile(chatId, entry.pos, file.name))
  const save = run(async () => {
    const result = await saveFile(chatId, entry.pos, file.name)
    if (result !== null) setNote(t('Сохранён'))
  })
  const fetch = run(() => fetchFile(chatId, entry.pos))
  const stop = run(() => stopFile(chatId, entry.pos))

  const { meta, loading, progress } = describeFile(file, done)

  return (
    <Attachment
      data-testid="message-file"
      data-state={file.state}
      data-done={done ?? undefined}
      data-name={file.name}
      icon={file.state === 'idle' ? <DownloadIcon /> : loading ? <CloseIcon /> : <FileIcon />}
      iconLabel={file.state === 'idle' ? t('Скачать') : loading ? t('Остановить загрузку') : file.state === 'ready' ? t('Открыть') : t('Файл')}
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
              {t('Открыть')}
            </AttachmentAction>
            <AttachmentAction data-testid="file-show" disabled={busy} onClick={show}>
              {t('Показать в папке')}
            </AttachmentAction>
            <AttachmentAction data-testid="file-save" disabled={busy} onClick={save}>
              {t('Сохранить как…')}
            </AttachmentAction>
          </>
        ) : file.state === 'idle' ? (
          <AttachmentAction data-testid="file-fetch" disabled={busy} onClick={fetch} title={t('Файл придёт, пока в сети отправитель или тот, кто его уже скачал')}>
            {t('Скачать')}
          </AttachmentAction>
        ) : loading ? (
          <AttachmentAction data-testid="file-stop" disabled={busy} onClick={stop}>
            {t('Остановить')}
          </AttachmentAction>
        ) : undefined
      }
    />
  )
}
