import { useState, type FormEvent, type ReactNode } from 'react'
import { ChatAvatar, chatTitle, presenceText, renameContact, type ChatInfo } from '@/entities/chat'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Code, Dialog, DialogActions, ErrorText, Field, Input, Label, Text } from '@/shared/ui'
import s from './ContactDialog.module.css'

interface Props {
  chat: ChatInfo
  // Можно ли менять подпись: с отозванного устройства нельзя
  canEdit: boolean
  onClose: () => void
  // Что ещё показать о чате с ним
  children?: ReactNode
}

// Профиль собеседника: аватарка, как он называет себя, строка о себе, на связи ли, адрес — и подпись,
// которую ему даёт владелец устройства
export function ContactDialog({ chat, canEdit, onClose, children }: Props) {
  const [value, setValue] = useState(chat.contactName)
  const { busy, error, run } = useAction()
  const address = chat.peer ?? ''

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => renameContact(address, value), onClose)
  }

  return (
    <Dialog title={t('Собеседник')} onClose={onClose}>
      <div className={s.card}>
        <ChatAvatar chat={chat} size={88} />
        <div className={s.cardText}>
          <Text as="div" weight="bold" className={s.title} data-testid="contact-title">
            {chatTitle(chat)}
          </Text>
          <Text as="div" tone="muted" data-testid="contact-own-name" data-name={chat.peerName}>
            {chat.peerName === '' ? t('Сам себя пока никак не назвал') : t('Называет себя: «{peerName}»', { peerName: chat.peerName })}
          </Text>
          {chat.peerProfile !== null && (
            <Text as="div" tone="muted" data-testid="contact-presence" data-online={chat.peerProfile.online ? 'yes' : 'no'}>
              {presenceText(chat.peerProfile)}
            </Text>
          )}
        </div>
      </div>

      {chat.peerProfile !== null && chat.peerProfile.about !== '' && (
        <>
          <Label>{t('О себе')}</Label>
          <Text as="p" className={s.about} data-testid="contact-about">
            {chat.peerProfile.about}
          </Text>
        </>
      )}

      <Label>{t('Адрес')}</Label>
      <Code data-testid="contact-address">{address}</Code>
      <Text tone="muted">{t('Имя ничего не доказывает: назваться можно как угодно. Отличает человека только адрес, сверяйте его.')}</Text>

      {children}

      <form onSubmit={submit}>
        <Field
          label={t('Ваша подпись')}
          htmlFor="contact-name-input"
          hint={t('Подпись стоит в списке чатов вместо имени и адреса. Её видят только ваши устройства, собеседник о ней не узнаёт. Пустое поле убирает подпись.')}
        >
          <Input
            block
            id="contact-name-input"
            data-testid="contact-name-input"
            value={value}
            maxLength={64}
            disabled={!canEdit}
            placeholder={chat.peerName === '' ? t('Например, Саша') : chat.peerName}
            onChange={(evt) => setValue(evt.target.value)}
          />
        </Field>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions>
          <CopyButton text={address} label={t('Скопировать адрес')} />
          <Button type="submit" data-testid="contact-name-submit" disabled={busy || !canEdit}>
            {t('Сохранить')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
