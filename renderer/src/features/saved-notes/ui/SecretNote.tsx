import { type SecretCard } from '@/entities/message'
import { t } from '@/shared/lang'
import { Attachment, AttachmentAction, Code, KeyIcon, Text } from '@/shared/ui'
import { type SecretGate } from '../model/useSecretGate'
import { useSecretNote } from '../model/useSecretNote'
import s from './SavedCard.module.css'

interface Props {
  chatId: string
  pos: number
  card: SecretCard
  gate: SecretGate
  onEdit?: () => void
}

// Пароль: от чего он и логин видны сразу, сам пароль — после код-пароля
export function SecretNote({ chatId, pos, card, gate, onEdit }: Props) {
  const { busy, error, shown, note, toggle, copy, copyLogin } = useSecretNote(chatId, pos, card.login, gate.ensure)

  const about = [card.login, card.site].filter((part) => part !== '').join(' · ')
  return (
    <div data-testid="card-secret" data-shown={shown !== null}>
      <Attachment
        icon={<KeyIcon />}
        iconLabel={shown === null ? t('Показать пароль') : t('Спрятать пароль')}
        onAct={busy ? undefined : toggle}
        title={<span data-testid="card-title">{card.title}</span>}
        meta={<span data-testid="secret-about">{about === '' ? t('пароль') : about}</span>}
        actions={
          <>
            <AttachmentAction disabled={busy} data-testid="secret-show" onClick={toggle}>
              {shown === null ? t('Показать') : t('Спрятать')}
            </AttachmentAction>
            <AttachmentAction disabled={busy} title={t('Скопировать пароль, не показывая его')} data-testid="secret-copy" onClick={copy}>
              {t('Скопировать')}
            </AttachmentAction>
            {card.login !== '' && (
              <AttachmentAction disabled={busy} title={t('Скопировать логин')} data-testid="secret-login" onClick={copyLogin}>
                {t('Логин')}
              </AttachmentAction>
            )}
            {onEdit !== undefined && (
              <AttachmentAction data-testid="card-edit" onClick={onEdit}>
                {t('Изменить')}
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
      {shown === null && card.noted && <div className={s.count}>{t('Есть заметка: откроется вместе с паролем')}</div>}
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
