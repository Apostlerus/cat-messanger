import { useEffect, useState } from 'react'
import { loadGif, removeGif, type GifInfo } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText } from '@/shared/ui'
import s from './RemoveGifDialog.module.css'

interface Props {
  gif: GifInfo
  onClose: () => void
}

// Убрать гифку из своих: вопрос «точно?» и сама гифка, чтобы было видно, какую
export function RemoveGifDialog({ gif, onClose }: Props) {
  const { busy, error, run } = useAction()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    loadGif(gif).then(
      (next) => alive && setUrl(next),
      () => {}
    )
    return () => {
      alive = false
    }
  }, [gif])
  return (
    <Dialog title={t('Убрать гифку из ваших гифок?')} onClose={onClose}>
      {url !== null && <img className={s.picture} src={url} alt="" draggable={false} />}
      <p data-testid="gif-remove-question">{t('Она пропадёт из панели на всех ваших устройствах. Там, куда вы её отправляли, она останется.')}</p>
      {error !== null && <ErrorText data-testid="gif-remove-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" data-testid="gif-remove-cancel" onClick={onClose}>
          {t('Отмена')}
        </Button>
        <Button variant="danger" data-testid="gif-remove-confirm" disabled={busy} onClick={() => run(() => removeGif(gif), onClose)}>
          {t('Убрать')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
