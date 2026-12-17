import { request } from '@/shared/api'
import { type FeedPage, type FoundPage, type PictureDraft, type RemoveScope } from '../model/types'

// Последние limit записей ленты чата; before — место, раньше которого читать
export const readFeed = (id: string, limit: number, before: number | null = null) => request<FeedPage>('feed.read', { id, limit, before })

// Человек видел ленту до места pos включительно: по этому считается число непрочитанных
export const markFeedSeen = (id: string, pos: number) => request<null>('feed.seen', { id, pos })

// reply — место в ленте сообщения, на которое это ответ; null — не ответ
export const sendText = (id: string, text: string, reply: number | null = null) => request<null>('msg.send', { id, text, reply })

// В ядро уходят только четыре поля картинки, что бы ещё ни лежало в переданном объекте:
// у подготовленной картинки рядом лежит её адрес data: для предпросмотра, а это те же байты второй раз
export const sendPicture = (id: string, picture: PictureDraft, text: string, reply: number | null = null) =>
  request<null>('picture.send', { id, data: picture.data, mime: picture.mime, width: picture.width, height: picture.height, text, reply })

// Новый текст своего сообщения на месте pos
export const editMessage = (id: string, pos: number, text: string) => request<null>('msg.edit', { id, pos, text })

// Убрать сообщение на месте pos: у себя, у остальных или у всех
export const removeMessage = (id: string, pos: number, scope: RemoveScope) => request<null>('msg.remove', { id, pos, scope })

// Реакция на сообщение на месте pos; cat = null снимает свою
// Поставить кота (on) или снять его. Свои остальные реакции остаются: у человека их может быть несколько
export const reactTo = (id: string, pos: number, cat: string, on: boolean) => request<null>('msg.react', { id, pos, cat, on })

// Место в ленте сообщения с этим именем; null — его нет или оно убрано
export const locateMessage = (id: string, msg: string) => request<number | null>('feed.locate', { id, msg })

// Поиск по переписке всех чатов: сообщения со всеми словами запроса, новые первыми
export const searchMessages = (query: string, limit?: number) => request<FoundPage>('search.messages', { query, limit })

// Картинка сообщения, стоящего в ленте на месте pos. null — на этом устройстве её пока нет
export const readPicture = (id: string, pos: number) => request<{ mime: string; data: string } | null>('picture.read', { id, pos })
