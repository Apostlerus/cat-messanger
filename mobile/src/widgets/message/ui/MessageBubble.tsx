import { memo } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { personName, type Person } from '@/entities/chat'
import { quoteText, reactionOf, stickerOf, type FeedEntry } from '@/entities/message'
import { emojiOnly, formatDuration, formatMoment, formatSize, formatTime, formatWritten } from '@/shared/lib'
import { PersonAvatar } from '~/entities/chat'
import { art } from '~/shared/art'
import { font, hue, Icon, Text, useColors, type IconName } from '~/shared/ui'
import { MessagePicture } from './MessagePicture'

interface Props {
  entry: FeedEntry
  chatId: string
  // Первое и последнее в пачке подряд идущих сообщений одного человека
  head: boolean
  tail: boolean
  // Кто написал: только у чужих сообщений в группе
  author: Person | null
  // Как назвать человека по адресу
  nameOf: (address: string) => string
  // К сообщению только что перешли: подсветить
  flash: boolean
  // Чат «Сохранённые»: галочек доставки нет
  ticked: boolean
  onMenu: (entry: FeedEntry) => void
  onQuote: (entry: FeedEntry) => void
  onReact: (entry: FeedEntry, cat: string, mine: boolean) => void
  onOpenPicture: (entry: FeedEntry, url: string) => void
}

// Чего телефон в сообщении пока не открывает: что это и сколько весит
function Attached({ icon, title, note }: { icon: IconName; title: string; note: string }) {
  const c = useColors()
  return (
    <View style={s.attached}>
      <View style={[s.kind, { backgroundColor: c.accentSoft }]}>
        <Icon name={icon} color={c.accent} />
      </View>
      <View style={s.fill}>
        <Text weight="medium" numberOfLines={2}>
          {title}
        </Text>
        <Text size="xs" tone="muted">
          {note}
        </Text>
      </View>
    </View>
  )
}

const NBSP = '\u00A0'
// Совсем прозрачный цвет React Native принимает за «не задан» и берёт цвет текста вокруг
const UNSEEN = 'rgba(0, 0, 0, 0.004)'
const CARDS = { todo: 'Список дел', remind: 'Напоминание', secret: 'Пароль' } as const

// Одно сообщение в ленте: цитата, текст, стикер или картинка, время, отметка доставки и реакции
export const MessageBubble = memo(function MessageBubble({ entry, chatId, head, tail, author, nameOf, flash, ticked, onMenu, onQuote, onReact, onOpenPicture }: Props) {
  const c = useColors()
  const { mine, reply, image, file, voice, card } = entry
  const attached = image !== null || file !== null || voice !== null || card !== null
  const sticker = attached ? null : stickerOf(entry.text)
  const plain = sticker !== null && !entry.late
  const big = !attached && sticker === null && emojiOnly(entry.text)
  // У картинки без подписи время стоит поверх неё
  const bare = image !== null && entry.text === ''
  const over = plain || bare
  const back = mine ? c.bubbleOut : c.bubbleIn
  const meta = over ? c.onDark : mine ? c.bubbleMetaOut : c.bubbleMetaIn
  const time = (entry.edited === null ? '' : 'изменено ') + formatTime(entry.ts)
  const ticks = mine && ticked
  // Время стоит в последней строке текста. Место под него занимает оно же, но невидимое: одной неразрывной
  // частью, чтобы не влезшее целиком ушло на новую строку. За ним — пробелы шириной с галочки
  const room = time.replace(' ', NBSP) + NBSP.repeat(ticks ? 8 : 2)
  const reactions = entry.reactions.flatMap((one) => {
    const known = reactionOf(one.cat)
    return known === null ? [] : [{ ...one, ...known }]
  })
  const menu = () => onMenu(entry)
  const label = (mine ? 'Вы' : author !== null ? personName(author) : '') + ' ' + (sticker !== null ? 'Стикер: ' + sticker.title : image !== null ? 'Картинка ' + entry.text : entry.text) + ', ' + time

  const foot = (
    <View style={[s.meta, over && [s.over, { backgroundColor: c.scrim }], bare && s.onPicture]}>
      <Text style={{ color: meta, fontSize: font('2xs') }}>
        {time}
      </Text>
      {ticks && <Icon name={entry.read !== null || entry.fixed ? 'DoubleCheck' : 'Check'} color={entry.read !== null ? (over ? c.readOnDark : c.bubbleRead) : meta} size={17} />}
    </View>
  )

  return (
    <View testID="message" style={[s.row, mine ? s.out : s.in, { marginBottom: tail ? 8 : 2 }, flash && { backgroundColor: c.accentSoft }]}>
      {author !== null && <View style={s.leading}>{tail && <PersonAvatar person={author} size={34} />}</View>}
      <View style={[s.column, { alignItems: mine ? 'flex-end' : 'flex-start' }]}>
        <Pressable
          accessibilityLabel={label}
          accessibilityHint="Долгое нажатие открывает меню сообщения"
          onLongPress={menu}
          delayLongPress={280}
          style={plain ? s.plain : [s.bubble, { backgroundColor: back }, entry.late && { borderLeftWidth: 3, borderLeftColor: c.warning }, tail && (mine ? s.tailOut : s.tailIn)]}
        >
          {author !== null && head && (
            <Text size="s" weight="bold" numberOfLines={1} style={{ color: `hsl(${hue(author.address)}, ${c.author.replace(' ', ', ')})` }}>
              {personName(author)}
            </Text>
          )}
          {entry.removed === 'others' && (
            <Text size="xs" tone="muted">
              {entry.author !== null ? 'Убрано у участников группы' : 'Убрано у собеседника'}
            </Text>
          )}
          {entry.late && (
            <Text size="xs" tone="warning">
              написано {formatWritten(entry.ts, entry.at)}, пришло позже
            </Text>
          )}
          {entry.from !== null && (
            <Text size="s" tone="accent">
              {(entry.from.mine ? 'Вы' : entry.from.who) + ' · ' + formatMoment(entry.from.ts)}
            </Text>
          )}
          {reply !== null && (
            <Pressable testID="message-quote" onPress={() => onQuote(entry)} onLongPress={menu} style={[s.quote, { borderLeftColor: c.accent, backgroundColor: c.accentSoft }]}>
              <Text size="s" weight="medium" tone="accent" numberOfLines={1}>
                {nameOf(reply.author)}
              </Text>
              <Text size="s" numberOfLines={1}>
                {quoteText(reply.text, reply.image)}
              </Text>
            </Pressable>
          )}
          {image !== null && <MessagePicture chatId={chatId} entry={entry} onOpen={(url) => onOpenPicture(entry, url)} onLongPress={menu} />}
          {file !== null && <Attached icon="File" title={file.name} note={formatSize(file.size) + ' · пока открывается только на компьютере'} />}
          {voice !== null && <Attached icon="Mic" title="Голосовое сообщение" note={formatDuration(voice.duration) + ' · пока слушается только на компьютере'} />}
          {card !== null && card.kind !== 'remind' && <Attached icon={card.kind === 'todo' ? 'Checklist' : 'Key'} title={card.title || CARDS[card.kind]} note={CARDS[card.kind]} />}
          {card !== null && card.kind === 'remind' && <Attached icon="Bell" title={card.text} note={'Напоминание · ' + formatMoment(card.at)} />}
          {sticker !== null ? (
            <Image source={art(sticker.url)} style={s.sticker} accessibilityLabel={'Стикер «' + sticker.title + '»'} />
          ) : (
            !bare &&
            (card === null && entry.text !== '' ? (
              <Text testID="message-text" style={big ? s.big : undefined}>
                {entry.text + ' '}
                <Text style={{ fontSize: font('2xs'), color: UNSEEN }}>{room}</Text>
              </Text>
            ) : (
              // Слов нет: под вложением остаётся строка для времени
              <Text style={{ fontSize: font('2xs') }}> </Text>
            ))
          )}
          {foot}
        </Pressable>
        {tail && !plain && (
          <Svg width={9} height={17} viewBox="0 0 9 17" style={[s.horn, mine ? s.hornOut : s.hornIn, reactions.length > 0 && { bottom: 34 }]} pointerEvents="none">
            <Path d="M9 0C8.5 9 5 15 0 17H9Z" fill={back} />
          </Svg>
        )}
        {reactions.length > 0 && (
          <View style={s.reactions}>
            {reactions.map((one) => (
              <Pressable
                key={one.cat}
                testID="reaction"
                accessibilityRole="button"
                accessibilityLabel={one.title + ': ' + one.people.map(nameOf).join(', ')}
                onPress={() => onReact(entry, one.cat, one.mine)}
                onLongPress={menu}
                style={[s.reaction, { backgroundColor: one.mine ? c.accentFill : c.bg }]}
              >
                <Image source={art(one.url)} style={s.cat} />
                {one.count > 1 && (
                  <Text size="xs" weight="medium" style={{ color: one.mine ? c.onAccent : c.text }}>
                    {one.count}
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  )
})

const s = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 12 },
  in: { justifyContent: 'flex-start' },
  out: { justifyContent: 'flex-end' },
  leading: { width: 34, marginRight: 9, justifyContent: 'flex-end' },
  column: { maxWidth: '82%', flexShrink: 1 },
  bubble: { borderRadius: 16, paddingHorizontal: 11, paddingTop: 7, paddingBottom: 7, elevation: 1, gap: 3, minWidth: 76 },
  tailIn: { borderBottomLeftRadius: 0 },
  tailOut: { borderBottomRightRadius: 0 },
  horn: { position: 'absolute', bottom: 0 },
  hornIn: { left: -8 },
  hornOut: { right: -8, transform: [{ scaleX: -1 }] },
  plain: { padding: 0 },
  sticker: { width: 168, height: 168 },
  big: { fontSize: 40, lineHeight: 50 },
  meta: { position: 'absolute', right: 10, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 },
  over: { right: 4, bottom: 4, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 1 },
  onPicture: { right: 16, bottom: 13 },
  quote: { borderLeftWidth: 3, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  attached: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 264, maxWidth: '100%' },
  kind: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 },
  reaction: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, borderRadius: 15, paddingHorizontal: 7, elevation: 1 },
  cat: { width: 24, height: 24 }
})
