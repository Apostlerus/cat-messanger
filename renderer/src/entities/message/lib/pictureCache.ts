// Чтение полученных картинок из ядра. Хранит и передаёт картинки ядро (core/pictures.js), окно их только показывает
import { readPicture } from '../api/messageApi'
import { type FeedEntry } from '../model/types'

// Полученные картинки держим в памяти окна, чтобы при каждом обновлении ленты не читать их с диска заново.
// Когда набирается слишком много, самые давние выбрасываются: ядро отдаст их снова
const CACHE_LIMIT = 96 * 1024 * 1024
const cache = new Map<string, string>()
let cached = 0

// Адрес data: для картинки сообщения. null — на этом устройстве её пока нет
export async function loadPicture(chatId: string, entry: FeedEntry): Promise<string | null> {
  const key = chatId + ':' + entry.id
  const hit = cache.get(key)
  if (hit !== undefined) return hit

  const picture = await readPicture(chatId, entry.pos)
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
