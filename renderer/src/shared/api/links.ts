import { linksRequest } from './bridge'

// Открыть ссылку в браузере системы. Не вышло (браузера нет) — ничего не происходит
export const openLink = (url: string) => void linksRequest<null>('open', { url }).catch(() => {})

// Что на странице по ссылке; picture — картинка со страницы как есть
export interface PageInfo {
  title: string
  text: string
  picture: { mime: string; data: string } | null
}

// null — показать нечего. Загружает страницу Kot сам (electron/previews.js)
export const readPage = (url: string) => linksRequest<PageInfo | null>('preview', { url })
