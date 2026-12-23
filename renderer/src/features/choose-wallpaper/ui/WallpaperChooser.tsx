import { useRef, useState } from 'react'
import { t } from '@/shared/lang'
import { Button, currentWallpaper, ErrorText, saveWallpaper, saveWallpaperImage, wallpaperImage, WALLPAPERS, WallpaperSwatch, type WallpaperId } from '@/shared/ui'
import { ACCEPT, shrinkWallpaper } from '../lib/shrink'
import s from './WallpaperChooser.module.css'

// Фон под лентой: готовые и своя картинка. Меняется сразу, один на все чаты, хранится на этом устройстве
export function WallpaperChooser() {
  const [choice, setChoice] = useState<WallpaperId>(currentWallpaper)
  const [image, setImage] = useState<string | null>(wallpaperImage)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  const choose = (id: WallpaperId) => {
    setError(null)
    saveWallpaper(id)
    setChoice(id)
  }

  const pick = async (file: File) => {
    setError(null)
    setBusy(true)
    try {
      const shrunk = await shrinkWallpaper(file)
      saveWallpaperImage(shrunk)
      setImage(shrunk)
      setChoice('custom')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className={s.grid} role="radiogroup" aria-label={t('Фон чата')} data-testid="wallpapers" data-choice={choice}>
        {WALLPAPERS.map(({ id, title }) => (
          <WallpaperSwatch key={id} wallpaper={id} title={title} selected={choice === id} data-testid="wallpaper" data-id={id} onClick={() => choose(id)} />
        ))}
        {/* Своя картинка: уже выбранная — образцом, иначе пустой образец, по которому открывается выбор файла */}
        <WallpaperSwatch
          wallpaper={image === null ? 'plain' : 'custom'}
          image={image}
          title={image === null ? t('Своя картинка…') : t('Своя картинка')}
          selected={choice === 'custom'}
          disabled={busy}
          data-testid="wallpaper"
          data-id="custom"
          onClick={() => (image === null ? picker.current?.click() : choose('custom'))}
        />
      </div>
      <Button variant="soft" size="s" className={s.pick} disabled={busy} data-testid="wallpaper-pick" onClick={() => picker.current?.click()}>
        {image === null ? t('Выбрать картинку с компьютера…') : t('Выбрать другую картинку…')}
      </Button>
      <input
        ref={picker}
        type="file"
        accept={ACCEPT}
        hidden
        data-testid="wallpaper-file"
        onChange={(evt) => {
          const file = evt.target.files?.[0]
          evt.target.value = ''
          if (file !== undefined) pick(file)
        }}
      />
      {error !== null && <ErrorText data-testid="wallpaper-error">{error}</ErrorText>}
    </div>
  )
}
