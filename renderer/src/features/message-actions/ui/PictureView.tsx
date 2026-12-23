import { useCallback, useState } from 'react'
import { copyPicture, savePicture, type FeedEntry } from '@/entities/message'
import { t } from '@/shared/lang'
import { ContextMenu, CopyIcon, DownloadIcon, IconButton, Lightbox, MenuItem, Pill } from '@/shared/ui'
import s from './PictureView.module.css'

interface Props {
  chatId: string
  entry: FeedEntry
  // Адрес data: самой картинки
  url: string
  onClose: () => void
}

// Картинка сообщения во всё окно. Скопировать и сохранить её можно кнопками вверху справа и меню по правой кнопке мыши
export function PictureView({ chatId, entry, url, onClose }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [note, setNote] = useState<string | null>(null) // что получилось: видно под кнопками
  const closeMenu = useCallback(() => setMenu(null), [])

  const run = (fn: () => Promise<string | null>) => () => {
    setMenu(null)
    fn().then(setNote, (err: Error) => setNote(err.message))
  }
  const copy = run(async () => {
    await copyPicture(chatId, entry)
    return t('Картинка скопирована')
  })
  const save = run(async () => ((await savePicture(chatId, entry)) === null ? null : t('Картинка сохранена')))

  return (
    <Lightbox
      src={url}
      alt={t('Картинка')}
      held={menu !== null}
      onClose={onClose}
      onContextMenu={(evt) => {
        evt.preventDefault()
        setMenu({ x: evt.clientX, y: evt.clientY })
      }}
      data-testid="lightbox"
      actions={
        <>
          {note !== null && (
            <Pill className={s.note} data-testid="picture-view-note">
              {note}
            </Pill>
          )}
          <IconButton tone="scrim" size="l" label={t('Копировать картинку')} data-testid="picture-view-copy" onClick={copy}>
            <CopyIcon />
          </IconButton>
          <IconButton tone="scrim" size="l" label={t('Сохранить как…')} data-testid="picture-view-save" onClick={save}>
            <DownloadIcon />
          </IconButton>
        </>
      }
    >
      {menu !== null && (
        <ContextMenu key={menu.x + ':' + menu.y} x={menu.x} y={menu.y} onClose={closeMenu} data-testid="picture-menu">
          <MenuItem icon={<CopyIcon />} label={t('Копировать картинку')} data-testid="picture-menu-copy" onClick={copy} />
          <MenuItem icon={<DownloadIcon />} label={t('Сохранить как…')} data-testid="picture-menu-save" onClick={save} />
        </ContextMenu>
      )}
    </Lightbox>
  )
}
