import { type ReactNode, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { t } from '@/shared/lang'
import { Icon } from './icons/Icon'
import { type IconName } from './icons/drawings'
import { Text } from './Text'
import { useColors } from './theme/theme'

interface Props {
  // Круглая кнопка слева и что она делает. Без onPress это просто значок
  icon: IconName
  label: string
  onPress?: () => void
  onLongPress?: () => void
  // Сколько уже сделано, от 0 до 1: вокруг кнопки идёт кольцо. null — кольца нет
  progress?: number | null
  // Верхняя строка (имя файла) и нижняя (размер, состояние); failed — в нижней отказ
  title: ReactNode
  meta: string
  failed?: boolean
  // Действия под строками: AttachmentAction. aside — одно действие в нижней строке справа
  actions?: ReactNode
  aside?: ReactNode
  testID?: string
}

// Вложение в пузыре: круглая кнопка, имя, подпись и действия. Нажимается и кнопка, и строки рядом с ней
export function Attachment({ icon, label, onPress, onLongPress, progress = null, title, meta, failed = false, actions, aside, testID }: Props) {
  const c = useColors()
  const line = typeof title === 'string'
  return (
    <View testID={testID} style={s.root}>
      <Pressable accessibilityRole={onPress === undefined ? 'image' : 'button'} accessibilityLabel={label} testID={testID && testID + '-act'} disabled={onPress === undefined} hitSlop={6} onPress={onPress} onLongPress={onLongPress} style={[s.round, { backgroundColor: onPress === undefined ? c.accentSoft : c.accentFill }]}>
        <Icon name={icon} color={onPress === undefined ? c.accent : c.onAccent} />
        {progress !== null && (
          <Svg width={50} height={50} viewBox="0 0 50 50" style={s.ring}>
            <Circle cx={25} cy={25} r={23.5} fill="none" stroke={c.accentFill} strokeWidth={2.5} strokeDasharray={[Math.max(0.02, Math.min(1, progress)) * 147.7, 148]} transform="rotate(-90 25 25)" />
          </Svg>
        )}
      </Pressable>
      <View style={s.body}>
        <Pressable disabled={!line || onPress === undefined} onPress={onPress} onLongPress={onLongPress} importantForAccessibility={line ? 'no' : 'auto'}>
          {line ? (
            <Text weight="medium" numberOfLines={2}>
              {title}
            </Text>
          ) : (
            title
          )}
          <View style={s.meta}>
            <Text size="xs" tone={failed ? 'danger' : 'muted'} style={s.grow}>
              {meta}
            </Text>
            {aside}
          </View>
        </Pressable>
        {actions !== undefined && actions !== false && <View style={s.actions}>{actions}</View>}
      </View>
    </View>
  )
}

// Действие под вложением: короткое слово цветом ссылки
export function AttachmentAction({ children, label, disabled = false, onPress, testID }: { children: string; label?: string; disabled?: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label ?? children} disabled={disabled} hitSlop={{ top: 4, bottom: 8, left: 6, right: 6 }} onPress={onPress} style={[s.action, disabled && { opacity: 0.5 }]}>
      <Text size="s" weight="medium" tone="accent">
        {children}
      </Text>
    </Pressable>
  )
}

interface WaveformProps {
  // Громкость по долям записи, каждая от 0 до 31
  bars: number[]
  // Сколько уже прослушано, от 0 до 1
  value: number
  // Нажали на полоску: перейти к этой доле записи
  onSeek?: (fraction: number) => void
  onLongPress?: () => void
  testID?: string
}

const TALL = 26

// Полоска громкости голосового: прослушанное ярче, остальное бледнее
export function Waveform({ bars, value, onSeek, onLongPress, testID }: WaveformProps) {
  const c = useColors()
  const [width, setWidth] = useState(0)
  const shown = bars.length > 0 ? bars : new Array<number>(40).fill(4)
  const step = width / shown.length
  const played = Math.round(Math.max(0, Math.min(1, value)) * shown.length)
  const draw = (from: number, to: number) =>
    shown
      .slice(from, to)
      .map((bar, i) => {
        const tall = 3 + (Math.max(0, Math.min(31, bar)) / 31) * (TALL - 5)
        return `M${((from + i + 0.5) * step).toFixed(1)} ${((TALL - tall) / 2).toFixed(1)}v${tall.toFixed(1)}`
      })
      .join('')
  const thick = Math.min(3, Math.max(1, step * 0.6))
  return (
    <Pressable
      testID={testID}
      accessibilityRole="adjustable"
      accessibilityLabel={t('Место в записи')}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      disabled={onSeek === undefined}
      hitSlop={{ top: 6, bottom: 2 }}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      onPress={({ nativeEvent }) => width > 0 && onSeek?.(Math.max(0, Math.min(1, nativeEvent.locationX / width)))}
      onLongPress={onLongPress}
      style={s.wave}
    >
      {width > 0 && (
        <Svg width={width} height={TALL} pointerEvents="none">
          {played > 0 && <Path d={draw(0, played)} stroke={c.accent} strokeWidth={thick} strokeLinecap="round" />}
          {played < shown.length && <Path d={draw(played, shown.length)} stroke={c.accent} strokeOpacity={0.4} strokeWidth={thick} strokeLinecap="round" />}
        </Svg>
      )}
    </Pressable>
  )
}

const s = StyleSheet.create({
  root: { flexDirection: 'row', gap: 11, width: 264, maxWidth: '100%', paddingTop: 2 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', left: -3, top: -3 },
  body: { flex: 1, minHeight: 44, justifyContent: 'center' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  action: { paddingTop: 4, paddingBottom: 2 },
  wave: { height: TALL, justifyContent: 'center' }
})
