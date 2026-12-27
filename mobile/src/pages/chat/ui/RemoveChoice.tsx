import { StyleSheet } from 'react-native'
import { entryTitle, type FeedEntry, type RemoveScope } from '@/entities/message'
import { plural, t } from '@/shared/lang'
import { EmojiText } from '~/shared/emoji'
import { MenuRow, Text } from '~/shared/ui'

interface Props {
  entry: FeedEntry
  // В чат можно писать: без этого убрать сообщение можно только у себя
  canWrite: boolean
  // Сколько в группе остальных; null — это чат на двоих
  others: number | null
  // Чат «Сохранённые»: там только сам человек, и выбирают между этим устройством и всеми своими
  saved: boolean
  onChoose: (scope: RemoveScope) => void
}

// «Удалить сообщение?»: у кого его убрать. В каждой строке сказано, у кого оно останется; строка удаляет сразу.
// Первой стоит та, что убирает меньше всего, последней — та, что убирает у всех
export function RemoveChoice({ entry, canWrite, others, saved, onChoose }: Props) {
  // Своё убирают и у остальных; чужое и своё в чате, куда писать нельзя, — только у себя
  const own = entry.mine && canWrite
  return (
    <>
      <Text size="l" weight="bold" accessibilityRole="header">
        {saved ? t('Удалить запись?') : t('Удалить сообщение?')}
      </Text>
      <Text size="s" tone="muted" numberOfLines={2} testID="remove-quote" style={s.quote}>
        <EmojiText text={entryTitle(entry)} />
      </Text>
      {saved ? (
        <>
          <MenuRow icon="Trash" label={t('Удалить на этом устройстве')} note={t('На других ваших устройствах останется')} testID="remove-me" onPress={() => onChoose('me')} />
          {canWrite && <MenuRow icon="Trash" tone="danger" label={t('Удалить на всех моих устройствах')} note={t('Вернуть будет нельзя')} testID="remove-all" onPress={() => onChoose('all')} />}
        </>
      ) : (
        <>
          <MenuRow icon="Trash" label={t('Удалить у себя')} note={t('Только на этом устройстве')} testID="remove-me" onPress={() => onChoose('me')} />
          {own && entry.removed === null && (
            <MenuRow icon="Trash" label={others === null ? t('Удалить у собеседника') : t('Удалить у участников')} note={t('У вас останется с пометкой')} testID="remove-others" onPress={() => onChoose('others')} />
          )}
          {own && (
            <MenuRow
              icon="Trash"
              tone="danger"
              label={t('Удалить у всех')}
              // В группу ещё никто не вошёл: «и ещё у 0 человек» ничего не сказало бы
              note={others === null ? t('И у вас, и у собеседника') : others === 0 ? t('Вернуть будет нельзя') : t('У вас и ещё у {people}', { people: plural(others, '{n} человека|{n} человек|{n} человек') })}
              testID="remove-all"
              onPress={() => onChoose('all')}
            />
          )}
        </>
      )}
    </>
  )
}

const s = StyleSheet.create({
  quote: { marginTop: 2, marginBottom: 6 }
})
