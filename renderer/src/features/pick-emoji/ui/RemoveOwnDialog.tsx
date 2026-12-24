import { useEffect, useState } from 'react'
import { collections, loadOwn, type CollectionKind, type OwnPicture } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText } from '@/shared/ui'
import { LOOKS } from '../config/collections'
import s from './RemoveOwnDialog.module.css'

interface Props {
  kind: CollectionKind
  one: OwnPicture
  onClose: () => void
}

// Убрать гифку или стикер из своих: вопрос «точно?» и сама картинка, чтобы было видно, какую
export function RemoveOwnDialog({ kind, one, onClose }: Props) {
  const look = LOOKS[kind]
  const { busy, error, run } = useAction()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    loadOwn(one).then(
      (next) => alive && setUrl(next),
      () => {}
    )
    return () => {
      alive = false
    }
  }, [one])
  return (
    <Dialog title={look.question} onClose={onClose}>
      {url !== null && <img className={s.picture} src={url} alt="" draggable={false} />}
      <p data-testid={look.mark('remove-question')}>
        {kind === 'gifs' ? t('Она пропадёт из панели на всех ваших устройствах. Там, куда вы её отправляли, она останется.') : t('Он пропадёт из панели на всех ваших устройствах. Там, куда вы его отправляли, он останется.')}
      </p>
      {error !== null && <ErrorText data-testid={look.mark('remove-error')}>{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" autoFocus data-testid={look.mark('remove-cancel')} onClick={onClose}>
          {t('Отмена')}
        </Button>
        <Button variant="danger" data-testid={look.mark('remove-confirm')} disabled={busy} onClick={() => run(() => collections[kind].remove(one), onClose)}>
          {t('Убрать')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
