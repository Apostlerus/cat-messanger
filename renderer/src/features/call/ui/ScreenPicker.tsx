import { useEffect, useState } from 'react'
import { fetchScreenSources, type ScreenSource } from '@/entities/call'
import { t } from '@/shared/lang'
import { Clickable, Dialog, ErrorText, Text } from '@/shared/ui'
import s from './ScreenPicker.module.css'

interface Props {
  // Человек выбрал, что показать
  onPick: (id: string) => void
  onClose: () => void
}

// Что показать собеседнику: весь экран (каждый монитор отдельно) или одно окно. Картинки сняты, когда окно выбора
// открылось. Окна самого Kot в списке нет: показ его же звонка собеседнику ни к чему
export function ScreenPicker({ onPick, onClose }: Props) {
  const [sources, setSources] = useState<ScreenSource[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    fetchScreenSources().then(
      (list) => alive && setSources(list),
      (err: Error) => alive && setError(err.message)
    )
    return () => {
      alive = false
    }
  }, [])

  const pick = (id: string) => {
    onPick(id)
    onClose()
  }
  const screens = sources === null ? [] : sources.filter(({ kind }) => kind === 'screen')
  const windows = sources === null ? [] : sources.filter(({ kind }) => kind === 'window')

  return (
    <Dialog title={t('Показать экран')} size="l" onClose={onClose}>
      <Text tone="muted" data-testid="screen-hint">
        {t('Собеседник увидит то, что вы выберете, вместо картинки с камеры. Звук компьютера не передаётся.')}
      </Text>
      {sources === null && error === null && (
        <Text tone="muted" data-testid="screen-loading">
          {t('Ищем экраны и окна…')}
        </Text>
      )}
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      {screens.length > 0 && <Sources title={screens.length === 1 ? t('Экран') : t('Экраны')} list={screens} onPick={pick} />}
      {sources !== null && (
        <Sources title={t('Окна')} list={windows} onPick={pick} empty={t('Открытых окон, которые можно показать, нет. Свёрнутые окна сюда не попадают')} />
      )}
    </Dialog>
  )
}

function Sources({ title, list, empty = '', onPick }: { title: string; list: ScreenSource[]; empty?: string; onPick: (id: string) => void }) {
  return (
    <section className={s.section}>
      <Text as="div" size="s" weight="medium" tone="muted">
        {title}
      </Text>
      {list.length === 0 ? (
        <Text tone="muted">{empty}</Text>
      ) : (
        <div className={s.grid}>
          {list.map(({ id, name, kind, thumbnail, icon }) => (
            <Clickable key={id} className={s.source} title={name} data-testid="screen-source" data-id={id} data-kind={kind} onClick={() => onPick(id)}>
              {thumbnail !== '' ? <img className={s.thumbnail} src={thumbnail} alt="" /> : <div className={s.thumbnail} />}
              <span className={s.name}>
                {icon !== '' && <img className={s.icon} src={icon} alt="" />}
                <Text as="span" truncate>
                  {name}
                </Text>
              </span>
            </Clickable>
          ))}
        </div>
      )}
    </section>
  )
}
