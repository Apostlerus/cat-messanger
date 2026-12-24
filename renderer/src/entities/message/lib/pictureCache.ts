// Чтение полученных картинок из ядра. Хранит и передаёт картинки ядро (core/pictures.js), окно их только показывает
import { readPicture, readPreviewImage } from '../api/messageApi'
import { type FeedEntry, type OwnPicture } from '../model/types'

// Полученные картинки держим в памяти окна, чтобы при каждом обновлении ленты не читать их с диска заново.
// Когда набирается слишком много, самые давние выбрасываются: ядро отдаст их снова
const CACHE_LIMIT = 96 * 1024 * 1024
const cache = new Map<string, string>()
let cached = 0

async function remembered(key: string, read: () => Promise<{ mime: string; data: string } | null>): Promise<string | null> {
  const hit = cache.get(key)
  if (hit !== undefined) return hit

  const picture = await read()
  if (picture === null) return null
  const url = 'data:' + picture.mime + ';base64,' + picture.data

  cache.set(key, url)
  cached += url.length
  for (const [old, value] of cache) {
    if (cached <= CACHE_LIMIT || old === key) break
    cache.delete(old)
    cached -= value.length
  }
  return url
}

// Адрес data: для картинки сообщения. null — на этом устройстве её пока нет
export const loadPicture = (chatId: string, entry: FeedEntry) => remembered(chatId + ':' + entry.id, () => readPicture(chatId, entry.pos))

// То же для картинки своей коллекции: это картинка записи в «Сохранённых»
export const loadOwn = (one: OwnPicture) => remembered(one.chat + ':' + one.id, () => readPicture(one.chat, one.pos))

// То же для картинки в превью ссылки: она приходит вместе с сообщением
export const loadPreviewImage = (chatId: string, entry: FeedEntry) =>
  remembered(chatId + ':' + entry.id + ':link', async () => {
    const data = await readPreviewImage(chatId, entry.pos)
    return data === null ? null : { mime: 'image/jpeg', data }
  })
