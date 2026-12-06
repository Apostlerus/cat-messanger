import { request } from '@/shared/api'
import { type FeedPage, type PictureDraft } from '../model/types'

// Последние limit записей ленты чата; before — место, раньше которого читать
export const readFeed = (id: string, limit: number, before: number | null = null) => request<FeedPage>('feed.read', { id, limit, before })

// Человек видел ленту до места pos включительно: по этому считается число непрочитанных
export const markFeedSeen = (id: string, pos: number) => request<null>('feed.seen', { id, pos })

export const sendText = (id: string, text: string) => request<null>('msg.send', { id, text })

// В ядро уходят только четыре поля картинки, что бы ещё ни лежало в переданном объекте:
// у подготовленной картинки рядом лежит её адрес data: для предпросмотра, а это те же байты второй раз
export const sendPicture = (id: string, picture: PictureDraft, text: string) =>
  request<null>('picture.send', { id, data: picture.data, mime: picture.mime, width: picture.width, height: picture.height, text })

// Картинка сообщения, стоящего в ленте на месте pos. null — на этом устройстве её пока нет
export const readPicture = (id: string, pos: number) => request<{ mime: string; data: string } | null>('picture.read', { id, pos })
