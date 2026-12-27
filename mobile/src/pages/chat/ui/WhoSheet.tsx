import { Image, StyleSheet, View } from 'react-native'
import { useReaders } from '@/features/message-actions'
import { personName, personOf, type GroupPerson, type Person } from '@/entities/chat'
import { reactionOf, type FeedEntry } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatMoment, shortAddress } from '@/shared/lib'
import { PersonAvatar } from '~/entities/chat'
import { art } from '~/shared/art'
import { ErrorText, Sheet, Text } from '~/shared/ui'

interface LineProps {
  person: Person
  name: string
  hint?: string
}

function PersonRow({ person, name, hint }: LineProps) {
  return (
    <View testID="who" style={s.line}>
      <PersonAvatar person={person} size={40} />
      <View style={s.fill}>
        <Text numberOfLines={1}>{name}</Text>
        {hint !== undefined && (
          <Text size="s" tone="muted">
            {hint}
          </Text>
        )}
      </View>
    </View>
  )
}

// Человек по адресу. Из группы он мог уйти, и имени тогда нет
const known = (people: GroupPerson[], address: string): Person => personOf(people, address) ?? { address, name: '', contactName: '' }
const nameIn = (people: GroupPerson[], address: string) => {
  const person = personOf(people, address)
  return person === null ? shortAddress(address) : personName(person)
}

// Кто прочитал своё сообщение в группе и когда, последние — сверху
export function ReadersSheet({ chatId, entry, people, onClose }: { chatId: string; entry: FeedEntry; people: GroupPerson[]; onClose: () => void }) {
  const { readers, error, everyone } = useReaders(chatId, entry.pos, people)
  return (
    <Sheet title={t('Прочитали')} testID="readers" onClose={onClose}>
      {readers === null && error === null && <Text tone="muted">{t('Загружаем…')}</Text>}
      {error !== null && <ErrorText>{error}</ErrorText>}
      {readers?.map(({ address, at }) => <PersonRow key={address} person={known(people, address)} name={nameIn(people, address)} hint={at === null ? t('время неизвестно') : formatMoment(at)} />)}
      {readers !== null && !everyone && (
        <Text size="s" tone="muted" testID="readers-note" style={s.note}>
          {t('Об остальных Kot узнает, когда вы оба будете в сети.')}
        </Text>
      )}
    </Sheet>
  )
}

// Кто какую реакцию поставил. На компьютере это подсказка у самой реакции
export function ReactorsSheet({ entry, people, nameOf, onClose }: { entry: FeedEntry; people: GroupPerson[]; nameOf: (address: string) => string; onClose: () => void }) {
  return (
    <Sheet title={t('Реакции')} testID="reactors" onClose={onClose}>
      {entry.reactions.map((one) => {
        const cat = reactionOf(one.cat)
        if (cat === null) return null
        return (
          <View key={one.cat} style={s.group}>
            <View style={s.head}>
              <Image source={art(cat.url)} style={s.cat} />
              <Text size="s" weight="medium" tone="muted">
                {cat.title}
              </Text>
            </View>
            {one.people.map((address) => (
              <PersonRow key={address} person={known(people, address)} name={nameOf(address)} />
            ))}
          </View>
        )
      })}
    </Sheet>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  note: { paddingVertical: 8 },
  group: { paddingBottom: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  cat: { width: 30, height: 30 }
})
