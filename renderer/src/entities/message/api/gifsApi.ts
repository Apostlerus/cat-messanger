import { request } from '@/shared/api'
import { type GifInfo } from '../model/types'

// Свои гифки (core/gifs.js): коллекция лежит скрытыми записями «Сохранённых» и ходит между своими устройствами.
// Новые первыми
export const fetchGifs = () => request<GifInfo[]>('gifs.list')

// Положить в коллекцию гифку из сообщения на месте pos чата id
export const keepGif = (id: string, pos: number) => request<null>('gifs.keep', { id, pos })

// Положить гифку из файла: data — его байты строкой base64, размеры — как их узнало окно
export const addGif = (data: string, width: number, height: number) => request<null>('gifs.add', { data, width, height })

// Отправить гифку коллекции в чат id. reply — место сообщения, на которое это ответ; null — не ответ
export const sendGif = (id: string, gif: GifInfo, reply: number | null) => request<null>('gifs.send', { id, chat: gif.chat, pos: gif.pos, reply })

// Убрать гифку из коллекции на всех своих устройствах. Там, куда её отправляли, она остаётся
export const removeGif = (gif: GifInfo) => request<null>('gifs.remove', { chat: gif.chat, pos: gif.pos })
