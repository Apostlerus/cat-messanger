import { useRef, type MouseEvent } from 'react'
import { collections, useCollection, type CollectionKind, type OwnPicture } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { cx, ErrorText, PlusIcon, Text } from '@/shared/ui'
import { LOOKS } from '../config/collections'
import { CollectionTile } from './CollectionTile'
import s from './CollectionGrid.module.css'

// Нажатие мышью не забирает фокус у поля ввода
const keepFocus = (evt: MouseEvent) => evt.preventDefault()

interface Props {
  kind: CollectionKind
  onPick: (one: OwnPicture) => void
  onRemove: (one: OwnPicture) => void
}

// Свои гифки или стикеры в панели: первой — плитка «Из файла», дальше картинки, новые первыми. Нажатие сразу отправляет
export function CollectionGrid({ kind, onPick, onRemove }: Props) {
  const look = LOOKS[kind]
  const { items, error, reload } = useCollection(kind)
  const { busy, error: failed, run } = useAction()
  const file = useRef<HTMLInputElement>(null)
  const empty = items !== null && items.length === 0
  const pick = (picked: File | undefined) => {
    if (picked === undefined) return
    void run(async () => {
      const one = await look.read(picked)
      await collections[kind].add(one.data, one.width, one.height)
    }, reload)
  }
  return (
    <>
      <Text as="div" tone="muted" className={s.title} data-testid={look.mark('title')}>
        {empty ? look.empty : look.title}
      </Text>
      {(failed ?? error) !== null && (
        <ErrorText className={s.error} data-testid={look.mark('error')}>
          {failed ?? error}
        </ErrorText>
      )}
      <div className={cx(s.grid, s[kind])} data-testid={look.mark('grid')}>
        <button type="button" className={s.add} data-testid={look.mark('add')} disabled={busy} title={look.add} onMouseDown={keepFocus} onClick={() => file.current?.click()}>
          <PlusIcon />
          <span>{busy ? t('Добавляем…') : t('Из файла')}</span>
        </button>
        {(items ?? []).map((one) => (
          <CollectionTile key={one.chat + ':' + one.id} kind={kind} one={one} onPick={() => onPick(one)} onRemove={() => onRemove(one)} />
        ))}
      </div>
      <input
        ref={file}
        type="file"
        accept={look.accept}
        hidden
        data-testid={look.mark('file')}
        onChange={(evt) => {
          pick(evt.currentTarget.files?.[0])
          evt.currentTarget.value = ''
        }}
      />
    </>
  )
}
