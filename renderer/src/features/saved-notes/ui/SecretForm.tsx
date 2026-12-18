import { useState, type FormEvent } from 'react'
import { type CardDraft, type SecretCard } from '@/entities/message'
import { useAction } from '@/shared/lib'
import { Field, HideIcon, IconButton, Input, ShowIcon, TextArea } from '@/shared/ui'
import { MAX_LOGIN, MAX_NOTE, MAX_PASSWORD, MAX_SITE, MAX_TITLE } from '../config/texts'
import { FormActions } from './FormActions'
import s from './SecretForm.module.css'

interface Props {
  card: SecretCard | null
  // Нынешний пароль и заметка: их открыл код-пароль. null — пароль новый
  secret: { password: string; note: string } | null
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

// Пароль: от чего он, логин, сам пароль, сайт и заметка. Пароль и заметку откроет только код-пароль,
// остальное видно в «Сохранённых» и находится поиском
export function SecretForm({ card, secret, onSave, onClose }: Props) {
  const [title, setTitle] = useState(card === null ? '' : card.title)
  const [login, setLogin] = useState(card === null ? '' : card.login)
  const [password, setPassword] = useState(secret === null ? '' : secret.password)
  const [site, setSite] = useState(card === null ? '' : card.site)
  const [note, setNote] = useState(secret === null ? '' : secret.note)
  const [visible, setVisible] = useState(false)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => onSave({ kind: 'secret', title, login, password, site, note }), onClose)
  }

  return (
    <form onSubmit={submit} data-testid="card-form" data-kind="secret" autoComplete="off">
      <Field label="От чего пароль" htmlFor="secret-title">
        <Input
          block
          autoFocus
          id="secret-title"
          data-testid="secret-title"
          value={title}
          maxLength={MAX_TITLE}
          placeholder="Например, Домашний вай-фай"
          autoComplete="off"
          onChange={(evt) => setTitle(evt.target.value)}
        />
      </Field>
      <Field label="Логин" htmlFor="secret-user">
        <Input block id="secret-user" data-testid="secret-user" value={login} maxLength={MAX_LOGIN} autoComplete="off" onChange={(evt) => setLogin(evt.target.value)} />
      </Field>
      <Field label="Пароль" htmlFor="secret-word">
        <div className={s.password}>
          <Input
            block
            id="secret-word"
            data-testid="secret-word"
            type={visible ? 'text' : 'password'}
            value={password}
            maxLength={MAX_PASSWORD}
            autoComplete="off"
            spellCheck={false}
            onChange={(evt) => setPassword(evt.target.value)}
          />
          <IconButton label={visible ? 'Спрятать пароль' : 'Показать пароль'} data-testid="secret-visible" onClick={() => setVisible(!visible)}>
            {visible ? <HideIcon /> : <ShowIcon />}
          </IconButton>
        </div>
      </Field>
      <Field label="Сайт" htmlFor="secret-site">
        <Input block id="secret-site" data-testid="secret-site" value={site} maxLength={MAX_SITE} autoComplete="off" onChange={(evt) => setSite(evt.target.value)} />
      </Field>
      <Field label="Заметка" htmlFor="secret-remark" hint="Пароль и заметку откроет только код-пароль Kot. Название, логин и сайт видны сразу.">
        <TextArea id="secret-remark" data-testid="secret-remark" rows={2} value={note} maxLength={MAX_NOTE} onChange={(evt) => setNote(evt.target.value)} />
      </Field>
      <FormActions busy={busy} error={error} empty={title.trim() === '' || password === ''} onClose={onClose} />
    </form>
  )
}
