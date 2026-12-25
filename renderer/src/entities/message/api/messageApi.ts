import { filesRequest, request } from '@/shared/api'
import { type FeedPage, type FoundPage, type MessageReader, type OutgoingAttachment, type PictureDraft, type PictureTicket, type PreviewDraft, type RemoveScope } from '../model/types'

// Последние limit записей ленты чата; before — место, раньше которого читать
export const readFeed = (id: string, limit: number, before: number | null = null) => request<FeedPage>('feed.read', { id, limit, before })

// Человек видел ленту до места pos включительно: по этому считается число непрочитанных, а авторы узнают,
// что их сообщения прочитаны
export const markFeedSeen = (id: string, pos: number) => request<null>('feed.seen', { id, pos })

// Кто прочитал своё сообщение на месте pos, новые первыми
export const fetchReaders = (id: string, pos: number) => request<MessageReader[]>('feed.readers', { id, pos })

// reply — место в ленте сообщения, на которое это ответ; null — не ответ. preview — превью ссылки из текста
export const sendText = (id: string, text: string, reply: number | null = null, preview: PreviewDraft | null = null) =>
  request<null>('msg.send', { id, text, reply, preview })

// В ядро уходят только четыре поля картинки, что бы ещё ни лежало в переданном объекте:
// у подготовленной картинки рядом лежит её адрес data: для предпросмотра, а это те же байты второй раз
export const sendPicture = (id: string, picture: PictureDraft | PictureTicket, text: string, reply: number | null = null) =>
  request<null>('picture.send', { id, ...('ticket' in picture ? { ticket: picture.ticket } : { data: picture.data }), mime: picture.mime, width: picture.width, height: picture.height, text, reply })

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

// Поиск в одном чате: места сообщений со всеми словами запроса, от нового к старому по ленте.
// total считает всё найденное, positions — не больше 5000
export const searchChat = (id: string, query: string) => request<{ total: number; positions: number[] }>('search.chat', { id, query })

// Картинка сообщения, стоящего в ленте на месте pos. null — на этом устройстве её пока нет
export const readPicture = (id: string, pos: number) => request<{ mime: string; data: string } | null>('picture.read', { id, pos })

// Картинка превью ссылки у сообщения на месте pos: JPEG строкой base64. null — её нет
export const readPreviewImage = (id: string, pos: number) => request<string | null>('preview.read', { id, pos })

// Отправить файл, который человек выбрал: ticket — ярлык от главного процесса (offerFile в shared/api)
export const sendFile = (id: string, ticket: string, text: string, reply: number | null = null) => request<null>('file.send', { id, ticket, text, reply })

// Отправить небольшой файл без места на диске (вставлен из буфера): байты строкой base64
export const sendFileBytes = (id: string, file: { data: string; name: string; mime: string }, text: string, reply: number | null = null) =>
  request<null>('file.sendBytes', { id, data: file.data, name: file.name, mime: file.mime, text, reply })

// Голосовое: запись строкой base64, длина в миллисекундах, громкость по долям 0–31
export const sendVoice = (id: string, voice: { data: string; mime: string; duration: number; wave: number[] }, reply: number | null = null) =>
  request<null>('voice.send', { id, ...voice, reply })

// Запись голосового на месте pos. null — на этом устройстве её пока нет
export const readVoice = (id: string, pos: number) => request<{ mime: string; data: string } | null>('voice.read', { id, pos })

// Скачать файл (он больше 20 МБ и сам не скачивается) или остановить его загрузку
export const fetchFile = (id: string, pos: number) => request<null>('file.fetch', { id, pos })
export const stopFile = (id: string, pos: number) => request<null>('file.stop', { id, pos })

// Файл сообщения на диске компьютера. open — открыть программой Windows (исполняемые файлы только показываются
// в папке); show — показать в папке; save — «Сохранить как…» (null — человек передумал)
export const openFile = (id: string, pos: number, name: string) => filesRequest<{ opened: boolean; shown: boolean }>('open', { id, pos, name })
export const showFile = (id: string, pos: number, name: string) => filesRequest<{ opened: boolean; shown: boolean }>('show', { id, pos, name })
export const saveFile = (id: string, pos: number, name: string) => filesRequest<{ path: string } | null>('save', { id, pos, name })

// Сообщение с картинкой или файлом; text — подпись
export const sendAttachment = (id: string, attachment: OutgoingAttachment, text: string, reply: number | null = null) => {
  if (attachment.kind === 'picture') return sendPicture(id, attachment.picture, text, reply)
  const { file } = attachment
  if (file.ticket !== null) return sendFile(id, file.ticket, text, reply)
  return sendFileBytes(id, { data: file.data ?? '', name: file.name, mime: file.mime }, text, reply)
}
