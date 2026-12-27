import { type ReactNode } from 'react'
import { describeFile, fetchFile, stopFile, useTransfer, type FeedEntry, type FileInfo } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Attachment, AttachmentAction, Text } from '~/shared/ui'
import { openAttachment, saveAttachment, shareAttachment } from '../lib/keep'

interface Props {
  chatId: string
  entry: FeedEntry
  file: FileInfo
  // Имя файла, в котором подсвечено найденное. Нет — просто имя
  name?: ReactNode
  onLongPress: () => void
}

// Файл в сообщении. Файл до 20 МБ скачивается сам, больше — по нажатию. Скачанный открывается нажатием
export function MessageFile({ chatId, entry, file, name, onLongPress }: Props) {
  const done = useTransfer(chatId, entry.pos, file.done)
  const { busy, error, run } = useAction()
  const { meta, loading, progress } = describeFile(file, done)
  const ready = file.state === 'ready'

  const fetch = () => void run(() => fetchFile(chatId, entry.pos))
  const stop = () => void run(() => stopFile(chatId, entry.pos))
  const open = () => void run(() => openAttachment(chatId, entry))
  const act = ready ? open : loading ? stop : file.state === 'idle' ? fetch : undefined

  return (
    <Attachment
      testID="message-file"
      icon={file.state === 'idle' ? 'Download' : loading ? 'Close' : 'File'}
      label={ready ? t('Открыть {name}', { name: file.name }) : loading ? t('Остановить загрузку') : file.state === 'idle' ? t('Скачать {name}', { name: file.name }) : t('Файл')}
      onPress={busy ? undefined : act}
      onLongPress={onLongPress}
      progress={progress}
      title={
        name === undefined ? (
          file.name
        ) : (
          <Text weight="medium" numberOfLines={2}>
            {name}
          </Text>
        )
      }
      meta={error ?? meta}
      failed={error !== null}
      actions={
        ready && (
          <>
            <AttachmentAction testID="file-save" disabled={busy} onPress={() => void run(() => saveAttachment(chatId, entry))}>
              {t('Сохранить')}
            </AttachmentAction>
            <AttachmentAction testID="file-share" disabled={busy} onPress={() => void run(() => shareAttachment(chatId, entry))}>
              {t('Поделиться')}
            </AttachmentAction>
          </>
        )
      }
    />
  )
}
