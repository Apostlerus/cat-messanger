import { useEffect, useState } from 'react'
import { copySecret, readSecret, type SecretCard } from '@/entities/message'
import { copyToClipboard, onCoreEvent } from '@/shared/api'
import { useAction } from '@/shared/lib'
import { Attachment, AttachmentAction, Code, KeyIcon, Text } from '@/shared/ui'
import { type SecretGate } from '../model/useSecretGate'
import s from './SavedCard.module.css'

// Сколько стоит подпись «Скопирован»
const NOTE_TIME = 6000

interface Props {
  chatId: string
  pos: number
  card: SecretCard
  gate: SecretGate
  onEdit?: () => void
}

// Пароль: от чего он и логин видны сразу, сам пароль — после код-пароля. Показанный прячется, когда время вышло.
// Скопированный стирает из буфера обмена главный процесс
export function SecretNote({ chatId, pos, card, gate, onEdit }: Props) {
  const { busy, error, run } = useAction()
  const [shown, setShown] = useState<{ password: string; note: string } | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(
    () =>
      onCoreEvent((message) => {
        if (message.event === 'secrets' && message.data.until === null) setShown(null)
      }),
    []
  )
  useEffect(() => {
    if (note === null) return
    const timer = window.setTimeout(() => setNote(null), NOTE_TIME)
    return () => window.clearTimeout(timer)
  }, [note])

  const show = () =>
    run(async () => {
      if (await gate.ensure('open')) setShown(await readSecret(chatId, pos))
    })
  const copy = () =>
    run(async () => {
      if (!(await gate.ensure('open'))) return
      const { wipe } = await copySecret(chatId, pos)
      setNote('Пароль скопирован. Через ' + Math.round(wipe / 1000) + ' секунд сотрётся из буфера обмена')
    })
  const copyLogin = () =>
    run(async () => {
      await copyToClipboard(card.login)
      setNote('Логин скопирован')
    })
  const hide = () => setShown(null)

  const about = [card.login, card.site].filter((part) => part !== '').join(' · ')
  return (
    <div data-testid="card-secret" data-shown={shown !== null}>
      <Attachment
        icon={<KeyIcon />}
        iconLabel={shown === null ? 'Показать пароль' : 'Спрятать пароль'}
        onAct={busy ? undefined : shown === null ? show : hide}
        title={<span data-testid="card-title">{card.title}</span>}
        meta={<span data-testid="secret-about">{about === '' ? 'пароль' : about}</span>}
        actions={
          <>
            <AttachmentAction disabled={busy} data-testid="secret-show" onClick={shown === null ? show : hide}>
              {shown === null ? 'Показать' : 'Спрятать'}
            </AttachmentAction>
            <AttachmentAction disabled={busy} title="Скопировать пароль, не показывая его" data-testid="secret-copy" onClick={copy}>
              Скопировать
            </AttachmentAction>
            {card.login !== '' && (
              <AttachmentAction disabled={busy} title="Скопировать логин" data-testid="secret-login" onClick={copyLogin}>
                Логин
              </AttachmentAction>
            )}
            {onEdit !== undefined && (
              <AttachmentAction data-testid="card-edit" onClick={onEdit}>
                Изменить
              </AttachmentAction>
            )}
          </>
        }
      />
      {shown !== null && (
        <Code className={s.password} data-testid="secret-password">
          {shown.password}
        </Code>
      )}
      {shown !== null && shown.note !== '' && (
        <div className={s.note} data-testid="secret-note">
          {shown.note}
        </div>
      )}
      {shown === null && card.noted && <div className={s.count}>Есть заметка: откроется вместе с паролем</div>}
      {note !== null && (
        <div className={s.count} data-testid="secret-copied">
          {note}
        </div>
      )}
      {error !== null && (
        <Text as="div" tone="danger" size="s" data-testid="card-error">
          {error}
        </Text>
      )}
    </div>
  )
}
