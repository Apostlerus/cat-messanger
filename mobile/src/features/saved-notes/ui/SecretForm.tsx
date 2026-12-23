import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { MAX_LOGIN, MAX_NOTE, MAX_PASSWORD, MAX_SITE, MAX_TITLE } from '@/features/saved-notes'
import { type CardDraft, type SecretCard } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Field, IconButton, Input } from '~/shared/ui'
import { useSecure } from '../lib/useSecure'
import { FormActions } from './FormActions'

interface Props {
  card: SecretCard | null
  // Нынешний пароль и заметка: их открыл код-пароль. null — пароль новый
  secret: { password: string; note: string } | null
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

// Клавиатуре и хранителю паролей самого Android набранное здесь не предлагаем
const PRIVATE = { autoCapitalize: 'none', autoCorrect: false, spellCheck: false, autoComplete: 'off', importantForAutofill: 'no' } as const

// Пароль: от чего он, логин, сам пароль, сайт и заметка. Пароль и заметку откроет только код-пароль, остальное видно в
// «Сохранённых» и находится поиском
export function SecretForm({ card, secret, onSave, onClose }: Props) {
  const [title, setTitle] = useState(card === null ? '' : card.title)
  const [login, setLogin] = useState(card === null ? '' : card.login)
  const [password, setPassword] = useState(secret === null ? '' : secret.password)
  const [site, setSite] = useState(card === null ? '' : card.site)
  const [note, setNote] = useState(secret === null ? '' : secret.note)
  const [visible, setVisible] = useState(false)
  const { busy, error, run } = useAction()
  useSecure(true)

  return (
    <>
      <Field label={t('От чего пароль')}>
        <Input testID="secret-title" accessibilityLabel={t('От чего пароль')} placeholder={t('Например, Домашний вай-фай')} value={title} maxLength={MAX_TITLE} onChangeText={setTitle} />
      </Field>
      <Field label={t('Логин')}>
        <Input {...PRIVATE} testID="secret-user" accessibilityLabel={t('Логин')} value={login} maxLength={MAX_LOGIN} onChangeText={setLogin} />
      </Field>
      <Field label={t('Пароль')}>
        <View style={s.line}>
          <Input
            {...PRIVATE}
            style={s.input}
            testID="secret-word"
            accessibilityLabel={t('Пароль')}
            secureTextEntry={!visible}
            keyboardType={visible ? 'visible-password' : 'default'}
            value={password}
            maxLength={MAX_PASSWORD}
            onChangeText={setPassword}
          />
          <IconButton name={visible ? 'Hide' : 'Show'} label={visible ? t('Спрятать пароль') : t('Показать пароль')} testID="secret-visible" onPress={() => setVisible(!visible)} />
        </View>
      </Field>
      <Field label={t('Сайт')}>
        <Input {...PRIVATE} keyboardType="url" testID="secret-site" accessibilityLabel={t('Сайт')} value={site} maxLength={MAX_SITE} onChangeText={setSite} />
      </Field>
      <Field label={t('Заметка')} hint={t('Пароль и заметку откроет только код-пароль Kot. Название, логин и сайт видны сразу.')}>
        <Input {...PRIVATE} multiline testID="secret-remark" accessibilityLabel={t('Заметка')} value={note} maxLength={MAX_NOTE} onChangeText={setNote} />
      </Field>
      <FormActions busy={busy} error={error} empty={title.trim() === '' || password === ''} onSave={() => run(() => onSave({ kind: 'secret', title, login, password, site, note }), onClose)} onClose={onClose} />
    </>
  )
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1 }
})
