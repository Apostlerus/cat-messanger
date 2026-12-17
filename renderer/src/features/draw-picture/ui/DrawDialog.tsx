import { useEffect, useState } from 'react'
import {
  BrushIcon,
  Button,
  ColorPick,
  ColorSwatch,
  Dialog,
  DialogActions,
  EraserIcon,
  ErrorText,
  FillIcon,
  IconButton,
  Notice,
  RedoIcon,
  Text,
  TileButton,
  TrashIcon,
  UndoIcon
} from '@/shared/ui'
import { COLORS, SIZES } from '../config/palette'
import { useDrawing } from '../model/useDrawing'
import s from './DrawDialog.module.css'

interface Props {
  // Картинка под рисунком (адрес data: или blob:) или null — чистый лист
  base: string | null
  // Рисунок готов: файл PNG, дальше он идёт как выбранная картинка
  onDone: (file: File) => void
  onClose: () => void
}

// Окно рисования. Картинку под рисунком сначала открываем: размер рисунка — её размер
export function DrawDialog({ base, onDone, onClose }: Props) {
  const [image, setImage] = useState<HTMLImageElement | null | 'loading' | 'failed'>(base === null ? null : 'loading')

  useEffect(() => {
    if (base === null) return
    let live = true
    const img = new Image()
    img.onload = () => live && setImage(img)
    img.onerror = () => live && setImage('failed')
    img.src = base
    return () => {
      live = false
    }
  }, [base])

  if (image === 'loading' || image === 'failed') {
    return (
      <Dialog title="Дорисовать" onClose={onClose}>
        {image === 'loading' ? <Text tone="muted">Картинка открывается…</Text> : <ErrorText data-testid="draw-error">Картинку не удалось открыть</ErrorText>}
        <DialogActions>
          <Button variant="soft" onClick={onClose}>
            Закрыть
          </Button>
        </DialogActions>
      </Dialog>
    )
  }
  return <Sheet base={image} onDone={onDone} onClose={onClose} />
}

function Sheet({ base, onDone, onClose }: { base: HTMLImageElement | null; onDone: (file: File) => void; onClose: () => void }) {
  const d = useDrawing(base)
  const { undo, redo } = d
  // Нарисованное не выбрасываем молча: крестик, Esc и щелчок мимо окна сначала спрашивают
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const leave = () => {
    if (d.actions.length > 0) setAsking(true)
    else onClose()
  }

  // Ctrl+Z — отменить, Ctrl+Y и Ctrl+Shift+Z — вернуть. По коду клавиши: при русской раскладке буква другая
  useEffect(() => {
    const onKey = (evt: KeyboardEvent) => {
      if (!(evt.ctrlKey || evt.metaKey) || evt.altKey) return
      if (evt.code === 'KeyZ' && !evt.shiftKey) {
        evt.preventDefault()
        undo()
      } else if (evt.code === 'KeyY' || (evt.code === 'KeyZ' && evt.shiftKey)) {
        evt.preventDefault()
        redo()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [undo, redo])

  const done = async () => {
    setBusy(true)
    setError(null)
    try {
      onDone(await d.toFile())
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const brush = d.tool === 'brush'
  return (
    <Dialog title={base === null ? 'Рисунок' : 'Дорисовать'} size="xxl" onClose={leave} closeLabel="Закрыть рисование">
      <div className={s.tools} data-testid="draw-tools">
        <div className={s.group} role="group" aria-label="Чем рисовать">
          <IconButton label="Кисть" tone={brush ? 'accent' : 'neutral'} filled={brush} aria-pressed={brush} data-testid="draw-brush" onClick={() => d.setTool('brush')}>
            <BrushIcon />
          </IconButton>
          <IconButton
            label="Ластик: стирает только нарисованное"
            tone={brush ? 'neutral' : 'accent'}
            filled={!brush}
            aria-pressed={!brush}
            data-testid="draw-eraser"
            onClick={() => d.setTool('eraser')}
          >
            <EraserIcon />
          </IconButton>
        </div>
        <div className={s.group} role="radiogroup" aria-label="Толщина">
          {SIZES.map((one) => (
            <TileButton
              key={one.id}
              size="s"
              className={s.sizeTile}
              role="radio"
              aria-checked={d.brush === one.id}
              selected={d.brush === one.id}
              title={one.title}
              aria-label={one.title}
              data-testid="draw-size"
              data-size={one.id}
              onClick={() => d.setBrush(one.id)}
            >
              <span className={s.size} data-size={one.id} />
            </TileButton>
          ))}
        </div>
        <div className={s.colors} role="radiogroup" aria-label="Цвет">
          {COLORS.map((one) => (
            <ColorSwatch
              key={one.color}
              color={one.color}
              label={one.title}
              selected={d.color === one.color}
              data-testid="draw-color"
              data-color={one.color}
              onClick={() => d.pickColor(one.color)}
            />
          ))}
          <ColorPick color={d.own} label="Свой цвет" selected={d.color === d.own} onPick={d.pickOwn} data-testid="draw-own" />
        </div>
        <div className={s.group}>
          {base === null && (
            <IconButton label="Залить лист выбранным цветом" data-testid="draw-fill" onClick={d.fill}>
              <FillIcon />
            </IconButton>
          )}
          <IconButton label="Отменить (Ctrl+Z)" disabled={d.actions.length === 0} data-testid="draw-undo" onClick={undo}>
            <UndoIcon />
          </IconButton>
          <IconButton label="Вернуть (Ctrl+Y)" disabled={d.undone.length === 0} data-testid="draw-redo" onClick={redo}>
            <RedoIcon />
          </IconButton>
          <IconButton label="Очистить" disabled={!d.drawn} data-testid="draw-clear" onClick={d.clear}>
            <TrashIcon />
          </IconButton>
        </div>
      </div>

      <div className={s.stage}>
        <canvas
          ref={d.canvas}
          width={d.size.width}
          height={d.size.height}
          className={s.canvas}
          data-testid="draw-canvas"
          data-base={base === null ? 'sheet' : 'picture'}
          data-strokes={d.strokes}
          data-sheet={d.sheet}
          data-tool={d.tool}
          data-color={d.color}
          data-size={d.brush}
          data-actions={d.actions.length}
          data-undone={d.undone.length}
          {...d.handlers}
        />
      </div>

      {asking ? (
        <Notice tone="warning" className={s.asking} data-testid="draw-asking">
          <Text as="span" className={s.hint}>
            Выбросить рисунок?
          </Text>
          <Button variant="soft" data-testid="draw-keep" onClick={() => setAsking(false)}>
            Рисовать дальше
          </Button>
          <Button variant="danger" data-testid="draw-discard" onClick={onClose}>
            Выбросить
          </Button>
        </Notice>
      ) : (
        <DialogActions>
          {error !== null ? (
            <ErrorText className={s.hint}>{error}</ErrorText>
          ) : (
            <Text as="span" tone="muted" size="s" className={s.hint}>
              {base === null ? 'Рисуйте мышью. Готовый рисунок встанет над полем ввода, его можно подписать.' : 'Ластик стирает только нарисованное, картинку он не трогает.'}
            </Text>
          )}
          <Button variant="soft" data-testid="draw-cancel" onClick={leave}>
            Отмена
          </Button>
          <Button data-testid="draw-done" disabled={!d.drawn || busy} onClick={() => void done()}>
            Готово
          </Button>
        </DialogActions>
      )}
    </Dialog>
  )
}
