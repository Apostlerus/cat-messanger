import { StyleSheet, View } from 'react-native'
import { pieces, type ReleaseNote } from '@/features/apply-update'
import { Text } from '~/shared/ui'

// Что нового в одной версии: пункты заметок о выпуске (docs/release-notes.md)
export function NoteLines({ note, testID }: { note: ReleaseNote; testID?: string }) {
  return (
    <View testID={testID} style={s.lines}>
      {note.lines.map((line, index) => (
        <View key={index} style={s.line}>
          {!line.paragraph && (
            <Text size="s" tone="muted" accessible={false}>
              •
            </Text>
          )}
          <Text size="s" style={s.words}>
            {pieces(line.text).map((piece, at) => (
              <Text key={at} size="s" weight={piece.kind === 'bold' ? 'bold' : 'normal'} style={piece.kind === 'code' && s.code}>
                {piece.text}
              </Text>
            ))}
          </Text>
        </View>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  lines: { gap: 8 },
  line: { flexDirection: 'row', gap: 8 },
  words: { flex: 1 },
  code: { fontFamily: 'monospace' }
})
