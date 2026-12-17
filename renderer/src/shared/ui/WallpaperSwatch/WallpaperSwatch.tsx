import { type ComponentProps } from 'react'
import { cx } from '../lib/cx'
import { type WallpaperId } from '../theme/wallpaper'
import s from './WallpaperSwatch.module.css'

interface Props extends Omit<ComponentProps<'button'>, 'children'> {
  wallpaper: WallpaperId
  title: string
  selected: boolean
  // Своя картинка (data:…); у готовых фонов не нужна
  image?: string | null
}

// Образец фона под лентой: сам фон, свой пузырь на нём и подпись. Рисуется так, как фон выглядит в нынешней теме
export function WallpaperSwatch({ wallpaper, title, selected, image = null, className, style, type = 'button', ...rest }: Props) {
  const own = image === null ? style : ({ ...style, '--wallpaper-image': 'url("' + image + '")' } as ComponentProps<'button'>['style'])
  return (
    <button type={type} role="radio" aria-checked={selected} className={cx(s.root, selected && s.selected, className)} style={own} {...rest}>
      <span className={s.picture} data-wallpaper={wallpaper}>
        <span className={s.bubbleIn} />
        <span className={s.bubbleOut} />
      </span>
      <span className={s.title}>{title}</span>
    </button>
  )
}
