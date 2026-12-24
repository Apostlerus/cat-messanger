import { request } from '@/shared/api'
import { type OwnPicture } from '../model/types'

// Свои картинки, которые отправляют одним нажатием (core/collection.js): гифки и стикеры. Коллекции лежат скрытыми
// записями «Сохранённых» и ходят между своими устройствами
export type CollectionKind = 'gifs' | 'stickers'

interface CollectionApi {
  // Новые первыми
  list: () => Promise<OwnPicture[]>
  // Положить картинку из сообщения на месте pos чата id
  keep: (id: string, pos: number) => Promise<null>
  // Положить картинку из файла: data — её байты строкой base64, размеры — как их узнало окно
  add: (data: string, width: number, height: number) => Promise<null>
  // Отправить в чат id. reply — место сообщения, на которое это ответ; null — не ответ
  send: (id: string, one: OwnPicture, reply: number | null) => Promise<null>
  // Убрать на всех своих устройствах. Там, куда её отправляли, она остаётся
  remove: (one: OwnPicture) => Promise<null>
}

export const collections: Record<CollectionKind, CollectionApi> = {
  gifs: {
    list: () => request<OwnPicture[]>('gifs.list'),
    keep: (id, pos) => request<null>('gifs.keep', { id, pos }),
    add: (data, width, height) => request<null>('gifs.add', { data, width, height }),
    send: (id, one, reply) => request<null>('gifs.send', { id, chat: one.chat, pos: one.pos, reply }),
    remove: (one) => request<null>('gifs.remove', { chat: one.chat, pos: one.pos })
  },
  stickers: {
    list: () => request<OwnPicture[]>('stickers.list'),
    keep: (id, pos) => request<null>('stickers.keep', { id, pos }),
    add: (data, width, height) => request<null>('stickers.add', { data, width, height }),
    send: (id, one, reply) => request<null>('stickers.send', { id, chat: one.chat, pos: one.pos, reply }),
    remove: (one) => request<null>('stickers.remove', { chat: one.chat, pos: one.pos })
  }
}

// Есть ли уже среди своих стикер из сообщения на месте pos чата id; null — нет
export const findSticker = (id: string, pos: number) => request<OwnPicture | null>('stickers.find', { id, pos })
