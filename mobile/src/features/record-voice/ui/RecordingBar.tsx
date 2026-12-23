import { StyleSheet, View } from 'react-native'
import { t } from '@/shared/lang'
import { formatDuration } from '@/shared/lib'
import { IconButton, Text, useColors } from '~/shared/ui'
import { MAX_VOICE_MS, type useVoiceRecorder } from '../model/useVoiceRecorder'

// Строка ввода, пока идёт запись голосового: красная точка, время, громкость, «Отменить» и «Отправить»
export function RecordingBar({ voice }: { voice: ReturnType<typeof useVoiceRecorder> }) {
  const c = useColors()
  const { phase, elapsed, level, held } = voice
  const sending = phase === 'sending'
  const left = MAX_VOICE_MS - elapsed
  return (
    <View style={s.line} testID="voice-recording">
      <IconButton name="Trash" label={t('Отменить запись')} testID="voice-cancel" disabled={phase !== 'recording'} onPress={voice.cancel} />
      <View style={[s.dot, { backgroundColor: held || sending ? c.textMuted : c.danger }]} />
      <Text weight="medium" style={s.time} testID="voice-time">
        {formatDuration(elapsed)}
      </Text>
      <View style={s.middle}>
        {held || sending || left < 60000 ? (
          <Text size="s" tone="muted" numberOfLines={2}>
            {sending ? t('Отправляется…') : held ? t('Запись остановлена') : t('Осталось {duration}', { duration: formatDuration(left) })}
          </Text>
        ) : (
          <View style={[s.meter, { backgroundColor: c.accentSoft }]}>
            <View style={[s.level, { backgroundColor: c.accent, width: `${Math.round(level * 100)}%` }]} />
          </View>
        )}
      </View>
      <IconButton name="Send" label={t('Отправить голосовое')} testID="voice-send" color={c.accent} disabled={phase !== 'recording'} onPress={voice.send} />
    </View>
  )
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 3, minHeight: 54 },
  dot: { width: 10, height: 10, borderRadius: 5, marginLeft: 4, marginRight: 8 },
  time: { minWidth: 48, fontVariant: ['tabular-nums'] },
  middle: { flex: 1, paddingHorizontal: 8 },
  meter: { height: 6, borderRadius: 3, overflow: 'hidden' },
  level: { height: 6, borderRadius: 3 }
})
