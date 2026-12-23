import { useMemo } from 'react'
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native'
import { t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { Icon, IconButton, Text, useColors } from '~/shared/ui'
import { type AttachDraft } from '../model/useAttachDraft'

interface Props {
  // null — выбранное ещё готовится
  draft: AttachDraft | null
  onRemove: () => void
}

// Картинка или файл, выбранные к отправке: полоска над полем ввода
export function AttachDraftBar({ draft, onRemove }: Props) {
  const c = useColors()
  const picture = draft !== null && draft.kind === 'picture' ? draft.picture : null
  const source = useMemo(() => (picture === null ? null : { uri: 'data:' + picture.mime + ';base64,' + picture.data }), [picture])
  return (
    <View style={[s.bar, { borderColor: c.border }]} testID="attach-draft">
      {draft === null ? (
        <ActivityIndicator color={c.accent} style={s.thumb} />
      ) : source !== null ? (
        <Image source={source} style={[s.thumb, { backgroundColor: c.field }]} testID="attach-thumb" />
      ) : (
        <View style={[s.thumb, s.icon, { backgroundColor: c.accentSoft }]}>
          <Icon name="File" color={c.accent} />
        </View>
      )}
      <View style={s.text}>
        <Text size="s" weight="medium" numberOfLines={1}>
          {draft === null ? t('Готовим к отправке…') : draft.kind === 'picture' ? t('Картинка {width}×{height}', { width: draft.picture.width, height: draft.picture.height }) : draft.file.name}
        </Text>
        {draft !== null && (
          <Text size="s" tone="muted" numberOfLines={2}>
            {t('{size}{reduced}. Текст уйдёт подписью', { size: formatSize(draft.kind === 'picture' ? draft.picture.size : draft.file.size), reduced: draft.kind === 'picture' && draft.picture.reduced ? t(', уменьшена') : '' })}
          </Text>
        )}
      </View>
      {draft !== null && <IconButton name="Close" label={t('Убрать вложение')} testID="attach-remove" onPress={onRemove} />}
    </View>
  )
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: 46, height: 46, borderRadius: 8 },
  icon: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 }
})
