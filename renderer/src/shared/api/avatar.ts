import { useEffect, useState } from 'react'
import { request } from './bridge'
import { type AvatarRef } from './types'

// Картинки аватарок, уже полученные от ядра: отпечаток -> адрес картинки в окне.
// Отпечаток однозначно задаёт байты, поэтому картинку можно держать, пока окно открыто
const urls = new Map<string, Promise<string | null>>()

function load(hash: string): Promise<string | null> {
  let url = urls.get(hash)
  if (url === undefined) {
    url = request<{ mime: string; data: string } | null>('avatar.read', { hash }).then(
      (reply) => {
        if (reply === null) {
          urls.delete(hash) // картинки у ядра ещё нет: спросим, когда ссылка придёт снова
          return null
        }
        const bytes = Uint8Array.from(atob(reply.data), (c) => c.charCodeAt(0))
        return URL.createObjectURL(new Blob([bytes], { type: reply.mime }))
      },
      () => {
        urls.delete(hash)
        return null
      }
    )
    urls.set(hash, url)
  }
  return url
}

// Адрес картинки аватарки для <img>; null — аватарки нет или картинка ещё не загружена
export function useAvatarUrl(ref: AvatarRef | null | undefined): string | null {
  const hash = ref ? ref.hash : null
  const [url, setUrl] = useState<{ hash: string; url: string } | null>(null)
  useEffect(() => {
    if (hash === null) return
    let over = false
    load(hash).then((next) => {
      if (!over && next !== null) setUrl({ hash, url: next })
    })
    return () => {
      over = true
    }
  }, [hash])
  return url !== null && url.hash === hash ? url.url : null
}

// Фотография для кружка (Avatar в shared/ui): адрес картинки, её размеры и квадрат, который показывать.
// null — аватарки нет или картинка ещё не загружена: тогда в кружке буквы
export function usePhoto(ref: AvatarRef | null | undefined) {
  const url = useAvatarUrl(ref)
  return ref && url !== null ? { url, width: ref.width, height: ref.height, crop: ref.crop } : null
}
