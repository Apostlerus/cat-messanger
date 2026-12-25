import { StyleSheet } from 'react-native'
import { chatTitle, saveTab, type ChatInfo, type TabParting } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Text } from '~/shared/ui'

interface Props {
  chat: ChatInfo
  parting: TabParting
  onClose: () => void
}

// Убрать чат из вкладки, когда об этом надо предупредить (leaveTab): вкладка у чата последняя, или после него
// во вкладку попадут все чаты с новым. В остальных случаях меню чата убирает его сразу
export function PartingQuestion({ chat, parting, onClose }: Props) {
  const { busy, error, run } = useAction()
  const { rest, last, opens } = parting
  return (
    <>
      {last && (
        <Text style={s.words} testID="tab-part-last">
          {t('«{name}» — последняя из ваших вкладок, где есть чат «{chatTitle}». Чат никуда не денется: он останется во вкладке «Все».', { name: rest.name, chatTitle: chatTitle(chat) })}
        </Text>
      )}
      {opens && (
        <Text style={s.words} testID="tab-part-opens">
          {t('Других чатов для вкладки «{name}» не выбрано, поэтому в ней будут все чаты, где есть новое.', { name: rest.name })}
        </Text>
      )}
      <Row>
        <Button testID="tab-part-confirm" disabled={busy} onPress={() => run(() => saveTab(rest), onClose)}>
          {t('Убрать')}
        </Button>
        <Button variant="soft" disabled={busy} onPress={onClose}>
          {t('Отмена')}
        </Button>
      </Row>
      {error !== null && <ErrorText testID="tab-part-error">{error}</ErrorText>}
    </>
  )
}

const s = StyleSheet.create({
  words: { marginVertical: 6 }
})
