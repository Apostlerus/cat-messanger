import { useEffect, useRef, useState } from 'react'
import { readPage } from '@/shared/api'
import { linkSpans, type LinkSpan } from '@/shared/lib'
import { type PreviewDraft } from '@/entities/message'
import { previewImage } from '../lib/previewImage'
import { previewsOn } from '../lib/previewSetting'

// Страницу загружаем, когда человек перестал набирать: по недописанному адресу ходить незачем
const PAUSE = 600
// Сколько сообщение ждёт своё превью, если отправили раньше, чем оно нашлось. Не дождалось — уходит без него
const PATIENCE = 3000

const firstLink = (text: string): LinkSpan | null => (previewsOn() ? (linkSpans(text)[0] ?? null) : null)

async function prepare(link: LinkSpan): Promise<PreviewDraft | null> {
  try {
    const page = await readPage(link.url)
    if (page === null) return null
    const image = page.picture === null ? null : await previewImage(page.picture).catch(() => null)
    return page.title === '' && image === null ? null : { url: link.text, title: page.title, text: page.text, image }
  } catch {
    // Сайт не ответил или страницу не открыть: сообщение уйдёт обычной ссылкой
    return null
  }
}

// Превью первой ссылки в набранном тексте. on — сейчас оно к месту: сообщение не правят и ничего к нему не приложили
export function useLinkPreview(text: string, on: boolean) {
  const [shown, setShown] = useState<PreviewDraft | null>(null)
  // Последняя загрузка: чтобы при отправке не начинать её заново
  const last = useRef<{ link: string; found: Promise<PreviewDraft | null> } | null>(null)
  // Ссылка, от превью которой человек отказался
  const refused = useRef<string | null>(null)

  const find = (link: LinkSpan) => {
    if (last.current?.link !== link.text) last.current = { link: link.text, found: prepare(link) }
    return last.current.found
  }

  const link = on ? firstLink(text) : null
  const written = link === null ? null : link.text
  useEffect(() => {
    setShown((now) => (now !== null && now.url === written ? now : null))
    if (link === null) refused.current = null
    if (link === null || refused.current === link.text) return
    let alive = true
    const timer = setTimeout(() => {
      void find(link).then((preview) => {
        if (alive) setShown(preview)
      })
    }, PAUSE)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [written])

  return {
    // Что уйдёт вместе с сообщением; null — превью нет, оно ещё не нашлось или от него отказались
    shown,
    // Отправить без превью
    refuse: () => {
      refused.current = written
      setShown(null)
    },
    // Превью для сообщения, которое уходит прямо сейчас
    take: (value: string): Promise<PreviewDraft | null> => {
      const sent = firstLink(value)
      if (sent === null || refused.current === sent.text) return Promise.resolve(null)
      const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), PATIENCE))
      return Promise.race([find(sent), late])
    }
  }
}
