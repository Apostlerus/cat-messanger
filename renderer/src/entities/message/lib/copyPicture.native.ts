// Картинку сообщения — в буфер обмена телефона. Перерисовывать её, как на компьютере, незачем: другим программам
// достаётся файл, какой прислали. Кладёт его туда ядро телефона (phone/files.js)
import { filesRequest } from '@/shared/api'
import { type FeedEntry } from '../model/types'
import { pictureName } from './pictureFile'

export const copyPicture = (chatId: string, entry: FeedEntry): Promise<unknown> => filesRequest('copyPicture', { id: chatId, pos: entry.pos, name: pictureName(entry.ts) })
