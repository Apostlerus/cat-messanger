import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { takeOverGroup } from '@/entities/chat'
import { TAKEOVER_QUESTION, VACANT_TEXT } from '@/features/manage-group'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Sheet, Text } from '~/shared/ui'

// Того, кто ведёт группу, давно не видно: помощнику предлагают вести её самому
export function TakeOver({ id }: { id: string }) {
  const [ask, setAsk] = useState(false)
  const { busy, error, run } = useAction()
  return (
    <View testID="group-vacant" style={s.root}>
      <Text tone="warning">{VACANT_TEXT}</Text>
      <Row>
        <Button variant="soft" testID="group-takeover" onPress={() => setAsk(true)}>
          {t('Вести группу')}
        </Button>
      </Row>
      {ask && (
        <Sheet onClose={() => setAsk(false)} testID="takeover-sheet">
          <Text style={s.words}>{TAKEOVER_QUESTION}</Text>
          <Row>
            <Button testID="group-takeover-confirm" disabled={busy} onPress={() => run(() => takeOverGroup(id), () => setAsk(false))}>
              {t('Вести группу')}
            </Button>
            <Button variant="soft" disabled={busy} onPress={() => setAsk(false)}>
              {t('Отмена')}
            </Button>
          </Row>
          {error !== null && <ErrorText testID="group-takeover-error">{error}</ErrorText>}
        </Sheet>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  root: { gap: 4, marginVertical: 8 },
  words: { marginVertical: 6 }
})
