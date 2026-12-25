import { StyleSheet } from 'react-native'
import { removeTab, type CustomTab } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Sheet, Text } from '~/shared/ui'

interface Props {
  tab: CustomTab
  onRemoved: () => void
  onClose: () => void
}

// Удалить свою вкладку: вопрос «точно?»
export function RemoveTab({ tab, onRemoved, onClose }: Props) {
  const { busy, error, run } = useAction()
  return (
    <Sheet title={t('Удалить вкладку «{name}»?', { name: tab.name })} onClose={onClose} testID="tab-remove-sheet">
      <Text style={s.words}>{t('Чаты из неё никуда не денутся: они останутся во вкладке «Все». Вкладка пропадёт на всех ваших устройствах.')}</Text>
      <Row>
        <Button variant="danger" testID="tab-remove-confirm" disabled={busy} onPress={() => run(() => removeTab(tab.id), onRemoved)}>
          {t('Удалить')}
        </Button>
        <Button variant="soft" disabled={busy} onPress={onClose}>
          {t('Отмена')}
        </Button>
      </Row>
      {error !== null && <ErrorText testID="tab-remove-error">{error}</ErrorText>}
    </Sheet>
  )
}

const s = StyleSheet.create({
  words: { marginVertical: 6 }
})
