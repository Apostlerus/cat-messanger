import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { addGif, loadGif, useGifs, type GifInfo } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { CloseIcon, ErrorText, PlusIcon, Text } from '@/shared/ui'
import { readGif } from '../lib/readGif'
import s from './GifGrid.module.css'

// Нажатие мышью не забирает фокус у поля ввода
const keepFocus = (evt: MouseEvent) => evt.preventDefault()

interface Props {
  onGif: (gif: GifInfo) => void
  onRemove: (gif: GifInfo) => void
}

// Свои гифки в панели: первой — плитка «Из файла», дальше гифки, новые первыми. Нажатие сразу отправляет
export function GifGrid({ onGif, onRemove }: Props) {
  const { gifs, error, reload } = useGifs()
  const { busy, error: failed, run } = useAction()
  const file = useRef<HTMLInputElement>(null)
  const empty = gifs !== null && gifs.length === 0
  const pick = (picked: File | undefined) => {
    if (picked === undefined) return
    void run(async () => {
      const gif = await readGif(picked)
      await addGif(gif.data, gif.width, gif.height)
    }, reload)
  }
  return (
    <>
      <Text as="div" tone="muted" className={s.title} data-testid="gif-title">
        {empty ? t('Гифок пока нет. Добавьте файл GIF или нажмите на гифку в переписке правой кнопкой: «В гифки»') : t('Ваши гифки: нажатие сразу отправляет')}
      </Text>
      {(failed ?? error) !== null && (
        <ErrorText className={s.error} data-testid="gif-error">
          {failed ?? error}
        </ErrorText>
      )}
      <div className={s.grid} data-testid="gif-grid">
        <button type="button" className={s.add} data-testid="gif-add" disabled={busy} title={t('Добавить гифку из файла')} onMouseDown={keepFocus} onClick={() => file.current?.click()}>
          <PlusIcon />
          <span>{busy ? t('Добавляем…') : t('Из файла')}</span>
        </button>
        {(gifs ?? []).map((gif) => (
          <GifTile key={gif.chat + ':' + gif.id} gif={gif} onPick={() => onGif(gif)} onRemove={() => onRemove(gif)} />
        ))}
      </div>
      <input
        ref={file}
        type="file"
        accept="image/gif"
        hidden
        data-testid="gif-file"
        onChange={(evt) => {
          pick(evt.currentTarget.files?.[0])
          evt.currentTarget.value = ''
        }}
      />
    </>
  )
}

// Одна гифка. Картинка читается, только когда плитку видно: гифок бывает до двухсот, и все сразу заняли бы много памяти
function GifTile({ gif, onPick, onRemove }: { gif: GifInfo; onPick: () => void; onRemove: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const el = box.current
    if (el === null) return
    let alive = true
    const seen = new IntersectionObserver((list) => {
      if (!list.some((one) => one.isIntersecting)) return
      seen.disconnect()
      loadGif(gif).then(
        (next) => alive && setUrl(next),
        () => {}
      )
    })
    seen.observe(el)
    return () => {
      alive = false
      seen.disconnect()
    }
  }, [gif])
  return (
    <div ref={box} className={s.tile}>
      <button
        type="button"
        className={s.send}
        title={t('Отправить')}
        aria-label={t('Отправить гифку')}
        data-testid="gif-item"
        data-gif={gif.id}
        data-ready={url !== null ? 'yes' : undefined}
        onMouseDown={keepFocus}
        onClick={onPick}
      >
        {url !== null && <img className={s.picture} src={url} alt="" draggable={false} />}
      </button>
      <button type="button" className={s.remove} title={t('Убрать из гифок')} aria-label={t('Убрать из гифок')} data-testid="gif-remove" onMouseDown={keepFocus} onClick={onRemove}>
        <CloseIcon size={16} />
      </button>
    </div>
  )
}
