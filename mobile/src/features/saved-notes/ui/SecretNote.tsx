import { StyleSheet, View } from 'react-native'
import { useSecretNote, type SecretGate } from '@/features/saved-notes'
import { type SecretCard } from '@/entities/message'
import { t } from '@/shared/lang'
import { Attachment, AttachmentAction, Code, ErrorText, Text } from '~/shared/ui'
import { useSecure } from '../lib/useSecure'

interface Props {
  chatId: string
  pos: number
  card: SecretCard
  ensure: SecretGate['ensure']
  onEdit?: () => void
  onLongPress: () => void
}

// Пароль: от чего он и логин видны сразу, сам пароль — после код-пароля
export function SecretNote({ chatId, pos, card, ensure, onEdit, onLongPress }: Props) {
  const { busy, error, shown, note, toggle, copy, copyLogin } = useSecretNote(chatId, pos, card.login, ensure)
  useSecure(shown !== null)
  const about = [card.login, card.site].filter((part) => part !== '').join(' · ')
  return (
    <View testID="card-secret" style={s.root}>
      <Attachment
        icon="Key"
        label={shown === null ? t('Показать пароль') : t('Спрятать пароль')}
        title={card.title}
        meta={about === '' ? t('пароль') : about}
        onPress={toggle}
        onLongPress={onLongPress}
        actions={
          <>
            <AttachmentAction disabled={busy} testID="secret-show" onPress={toggle}>
              {shown === null ? t('Показать') : t('Спрятать')}
            </AttachmentAction>
            <AttachmentAction disabled={busy} label={t('Скопировать пароль')} testID="secret-copy" onPress={copy}>
              {t('Скопировать')}
            </AttachmentAction>
            {card.login !== '' && (
              <AttachmentAction disabled={busy} label={t('Скопировать логин')} testID="secret-login" onPress={copyLogin}>
                {t('Логин')}
              </AttachmentAction>
            )}
            {onEdit !== undefined && (
              <AttachmentAction disabled={busy} testID="card-edit" onPress={onEdit}>
                {t('Изменить')}
              </AttachmentAction>
            )}
          </>
        }
      />
      {shown !== null && <Code testID="secret-password">{shown.password}</Code>}
      {shown !== null && shown.note !== '' && (
        <Text size="s" testID="secret-note">
          {shown.note}
        </Text>
      )}
      {shown === null && card.noted && (
        <Text size="xs" tone="muted">
          {t('Есть заметка: откроется вместе с паролем')}
        </Text>
      )}
      {note !== null && (
        <Text size="xs" tone="muted" testID="secret-copied">
          {note}
        </Text>
      )}
      {error !== null && <ErrorText testID="card-error">{error}</ErrorText>}
    </View>
  )
}

const s = StyleSheet.create({
  root: { width: 264, maxWidth: '100%', gap: 4 }
})
