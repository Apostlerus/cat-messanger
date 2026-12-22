import { StyleSheet } from 'react-native'
import { missedText } from '@/features/mention-people'
import { Button, IconButton, Notice, Row, Text } from '~/shared/ui'

// Чат открывается внизу, а человека звали выше: полоса ведёт к этим сообщениям по одному
export function MissedCalls({ count, onShow, onClose }: { count: number; onShow: () => void; onClose: () => void }) {
  if (count === 0) return null
  return (
    <Notice tone="accent" testID="missed-calls">
      <Row>
        <Text style={s.text}>{missedText(count)}</Text>
        <Button testID="missed-calls-show" onPress={onShow}>
          Показать
        </Button>
        <IconButton name="Close" label="Убрать" testID="missed-calls-close" onPress={onClose} />
      </Row>
    </Notice>
  )
}

const s = StyleSheet.create({ text: { flex: 1 } })
