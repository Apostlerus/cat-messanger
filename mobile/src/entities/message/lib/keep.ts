// Картинка или файл сообщения за пределами Kot: в памяти телефона или в другой программе. Делает это ядро вместе
// с системой (phone/files.js)
import { openFile, pictureName, saveFile, savePicture, type FeedEntry } from '@/entities/message'
import { filesRequest } from '@/shared/api'
import { t } from '@/shared/lang'
import { toast } from '~/shared/native'

// Скачано ли то, что можно сохранить и переслать
export const canKeep = (entry: FeedEntry) => entry.image?.state === 'ready' || entry.file?.state === 'ready'

export async function saveAttachment(chatId: string, entry: FeedEntry) {
  if (entry.file !== null) {
    await saveFile(chatId, entry.pos, entry.file.name)
    toast(t('Сохранено в «Загрузки», в папку Kot'))
  } else {
    await savePicture(chatId, entry)
    toast(t('Сохранено в галерею, в альбом Kot'))
  }
}

// Отдать другой программе. На компьютере такого нет: там для этого есть папка и буфер обмена
export const shareAttachment = (chatId: string, entry: FeedEntry) =>
  entry.file !== null ? filesRequest('share', { id: chatId, pos: entry.pos, name: entry.file.name }) : filesRequest('sharePicture', { id: chatId, pos: entry.pos, name: pictureName(entry.ts) })

// Картинка сообщения временным файлом: на ней рисуют
export const pictureFile = async (chatId: string, entry: FeedEntry) => (await filesRequest<{ path: string }>('drawPicture', { id: chatId, pos: entry.pos, name: pictureName(entry.ts) })).path

export const openAttachment = (chatId: string, entry: FeedEntry) => openFile(chatId, entry.pos, entry.file!.name)
