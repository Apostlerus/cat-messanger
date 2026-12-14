import { useEffect, useRef, type ComponentProps, type HTMLAttributes } from 'react'
import { cx } from '../lib/cx'
import s from './Media.module.css'

interface ImageFrameProps extends HTMLAttributes<HTMLDivElement> {
  // Ширина в точках и пропорции («ширина / высота»): место отводится раньше, чем придёт сама картинка
  width: number
  ratio: string
  // Без отступа снизу: под картинкой в пузыре ничего нет
  flush?: boolean
}

// Место под картинку в сообщении: скруглённая рамка с заливкой. Внутрь кладут <img> или надпись ImageFrameNote
export function ImageFrame({ width, ratio, flush = false, className, style, ...rest }: ImageFrameProps) {
  return <div className={cx(s.frame, flush && s.flush, className)} style={{ width, aspectRatio: ratio, ...style }} {...rest} />
}

// Надпись на месте картинки: она ещё не пришла или не читается
export function ImageFrameNote({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.note, className)} {...rest} />
}

interface ThumbnailProps extends ComponentProps<'img'> {
  // Сторона квадрата в точках
  size?: number
}

// Маленькая квадратная картинка: предпросмотр выбранного файла
export function Thumbnail({ size = 56, alt = '', className, style, ...rest }: ThumbnailProps) {
  return <img alt={alt} className={cx(s.thumbnail, className)} style={{ width: size, height: size, ...style }} {...rest} />
}

interface LiveVideoProps extends Omit<ComponentProps<'video'>, 'ref' | 'src'> {
  stream: MediaStream
  // Как в зеркале: так человек привык видеть себя
  mirrored?: boolean
  // contain — картинка видна целиком; cover — заполняет место, края обрезаны
  fit?: 'contain' | 'cover'
}

// Живое видео: с камеры или от собеседника. Без звука и без кнопок плеера
export function LiveVideo({ stream, mirrored = false, fit = 'contain', className, ...rest }: LiveVideoProps) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (video.current !== null) video.current.srcObject = stream
  }, [stream])
  return <video ref={video} autoPlay playsInline muted className={cx(s.video, s[fit], mirrored && s.mirrored, className)} {...rest} />
}
