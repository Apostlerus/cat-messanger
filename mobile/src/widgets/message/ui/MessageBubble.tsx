import { memo, useMemo } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { type SecretGate } from '@/features/saved-notes'
import { personName, type Person } from '@/entities/chat'
import { fromText, isOwnSticker, quoteText, reactionOf, stickerOf, textParts, type FeedEntry } from '@/entities/message'
import { openLink } from '@/shared/api'
import { bigEmoji } from '@/shared/emoji'
import { t } from '@/shared/lang'
import { formatTime, formatWritten } from '@/shared/lib'
import { SavedCard } from '~/features/saved-notes'
import { FoundText, foundUntil, type Found } from '~/features/search-in-chat'
import { PersonAvatar } from '~/entities/chat'
import { MessageFile, MessageVoice } from '~/entities/message'
import { art } from '~/shared/art'
import { emojiShares, EmojiText } from '~/shared/emoji'
import { font, hue, Icon, Text, useColors } from '~/shared/ui'
import { MessagePicture } from './MessagePicture'
import { MessagePreview } from './MessagePreview'
import { MessageSticker } from './MessageSticker'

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
  // Нашлось поиском по чату: слова запроса в нём подсвечены
  found: Found | null
  // Чат «Сохранённые»: галочек доставки нет
  ticked: boolean
  onMenu: (entry: FeedEntry) => void
  onQuote: (entry: FeedEntry) => void
  onReact: (entry: FeedEntry, cat: string, mine: boolean) => void
  // Подержали реакцию в группе: показать, кто их поставил. Нет — откроется меню
  onReactors?: (entry: FeedEntry) => void
  onOpenPicture: (entry: FeedEntry, url: string) => void
  // Нажали на стикер: показать весь его набор, а стикер не из встроенных — взять себе
  onSticker: (entry: FeedEntry) => void
  // Карточка «Сохранённых»: спросить код для пароля и открыть правку. onCard нет — писать в чат сейчас нельзя
  ensure: SecretGate['ensure']
  onCard?: (entry: FeedEntry) => void
}

// Цвет человека в группе: им написано имя и отмечена цитата. solid — насколько он плотный
const paintOf = (address: string, tone: string, solid = 1) => `hsla(${hue(address)}, ${tone.replace(' ', ', ')}, ${solid})`

const NBSP = '\u00A0'
// Совсем прозрачный цвет React Native принимает за «не задан» и берёт цвет текста вокруг
const UNSEEN = 'rgba(0, 0, 0, 0.004)'
// Больше ссылок и упоминаний в одном сообщении не выделяем, дальше простой текст. Каждая — надпись внутри надписи, и
// сообщение из тысячи ссылок, а прислать могут и такое, останавливало бы телефон
const MARKS = 200

// Текст сообщения: ссылки в нём нажимаются, упоминания выделены, смайлики картинками. Зовут самого человека — его имя
// выделено заливкой
function RichText({ entry, found, onLongPress }: { entry: FeedEntry; found: Found | null; onLongPress: () => void }) {
  const c = useColors()
  const parts = useMemo(() => textParts(entry, MARKS), [entry])
  const shares = useMemo(() => emojiShares(parts.map((part) => (part.kind === 'text' ? part.text : ''))), [parts])
  const until = useMemo(() => (found === null ? 0 : foundUntil(entry.text, found)), [entry, found])
  // start — где в тексте сообщения стоят эти слова
  const words = (text: string, start: number) => (found === null ? text : <FoundText text={text} found={found} until={until - start} />)
  return parts.map((part, index) =>
    part.kind === 'link' ? (
      <Text key={part.start} testID="message-link" tone="accent" accessibilityRole="link" style={s.link} onPress={() => openLink(part.url)} onLongPress={onLongPress}>
        {words(part.text, part.start)}
      </Text>
    ) : part.kind === 'mention' ? (
      <Text key={part.start} weight="medium" tone="accent" style={part.strong ? { color: c.onAccent, backgroundColor: c.accentFill } : undefined}>
        {part.strong ? NBSP + part.text + NBSP : words(part.text, part.start)}
      </Text>
    ) : (
      <EmojiText key={part.start} text={part.text} most={shares[index]} paint={found === null ? undefined : (text, at) => words(text, part.start + at)} />
    )
  )
}

// Одно сообщение в ленте: цитата, текст, стикер или картинка, время, отметка доставки и реакции
export const MessageBubble = memo(function MessageBubble({ entry, chatId, head, tail, author, nameOf, flash, found, ticked, onMenu, onQuote, onReact, onReactors, onOpenPicture, onSticker, ensure, onCard }: Props) {
  const c = useColors()
  const { mine, reply, image, file, voice, card } = entry
  const attached = image !== null || file !== null || voice !== null || card !== null
  const sticker = attached ? null : stickerOf(entry.text)
  // Свой стикер: картинка с особой подписью, подпись не показывается
  const own = image !== null && isOwnSticker(entry.text, true)
  const plain = (sticker !== null || own) && !entry.late
  const big = !attached && sticker === null && bigEmoji(entry.text)
  // У картинки без подписи время стоит поверх неё
  const bare = image !== null && (entry.text === '' || own)
  const over = plain || bare
  const back = mine ? c.bubbleOut : c.bubbleIn
  const meta = over ? c.onDark : mine ? c.bubbleMetaOut : c.bubbleMetaIn
  const time = (entry.edited === null ? '' : t('изменено ')) + formatTime(entry.ts)
  const ticks = mine && ticked
  // Время стоит в последней строке текста. Место под него занимает оно же, но невидимое: одной неразрывной
  // частью, чтобы не влезшее целиком ушло на новую строку. За ним — пробелы шириной с галочки
  const room = time.replace(' ', NBSP) + NBSP.repeat(ticks ? 8 : 2)
  const reactions = entry.reactions.flatMap((one) => {
    const known = reactionOf(one.cat)
    return known === null ? [] : [{ ...one, ...known }]
  })
  // В группе цитата — цвета того, кого цитируют
  const quoted =
    reply !== null && entry.author !== null
      ? { borderLeftColor: paintOf(reply.author, c.author), backgroundColor: paintOf(reply.author, c.author, 0.12) }
      : { borderLeftColor: c.accent, backgroundColor: c.accentSoft }
  const menu = () => onMenu(entry)
  const label = (mine ? t('Вы') : author !== null ? personName(author) : '') + ' ' + (sticker !== null ? t('Стикер: {label}', { label: sticker.label }) : own ? t('Стикер') : image !== null ? t('Картинка {text}', { text: entry.text }) : entry.text) + ', ' + time

  const foot = (
    <View style={[s.meta, over && [s.over, { backgroundColor: c.scrim }], bare && !plain && s.onPicture]}>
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
        <View>
          <Pressable
            accessibilityLabel={label}
            accessibilityHint={t('Долгое нажатие открывает меню сообщения')}
            onLongPress={menu}
            delayLongPress={280}
            style={plain ? s.plain : [s.bubble, { backgroundColor: back }, entry.late && { borderLeftWidth: 3, borderLeftColor: c.warning }, tail && (mine ? s.tailOut : s.tailIn)]}
          >
            {author !== null && head && (
              <Text size="s" weight="bold" numberOfLines={1} style={{ color: paintOf(author.address, c.author) }}>
                {personName(author)}
              </Text>
            )}
            {entry.removed === 'others' && (
              <Text size="xs" tone="muted">
                {entry.author !== null ? t('Убрано у участников группы') : t('Убрано у собеседника')}
              </Text>
            )}
            {entry.late && (
              <Text size="xs" tone="warning">
                {t('написано {written}, пришло позже', { written: formatWritten(entry.ts, entry.at) })}
              </Text>
            )}
            {entry.from !== null && (
              <Text size="s" tone="accent" testID="message-from">
                {fromText(entry.from)}
              </Text>
            )}
            {reply !== null && (
              <Pressable testID="message-quote" onPress={() => onQuote(entry)} onLongPress={menu} style={[s.quote, quoted]}>
                <Text size="s" weight="medium" numberOfLines={1} style={{ color: quoted.borderLeftColor }}>
                  {nameOf(reply.author)}
                </Text>
                <Text size="s" numberOfLines={1}>
                  <EmojiText text={quoteText(reply.text, reply.image)} />
                </Text>
              </Pressable>
            )}
            {own && <MessageSticker chatId={chatId} entry={entry} onPress={() => onSticker(entry)} onLongPress={menu} />}
            {image !== null && !own && <MessagePicture chatId={chatId} entry={entry} onOpen={(url) => onOpenPicture(entry, url)} onLongPress={menu} />}
            {file !== null && <MessageFile chatId={chatId} entry={entry} file={file} name={found === null ? undefined : <FoundText text={file.name} found={found} />} onLongPress={menu} />}
            {voice !== null && <MessageVoice chatId={chatId} entry={entry} voice={voice} onLongPress={menu} />}
            {card !== null && <SavedCard chatId={chatId} pos={entry.pos} card={card} ensure={ensure} onEdit={onCard === undefined ? undefined : () => onCard(entry)} onLongPress={menu} />}
            {sticker !== null ? (
              <Pressable testID="message-sticker" accessibilityRole="imagebutton" accessibilityLabel={t('Стикер «{label}»', { label: sticker.label })} accessibilityHint={t('Показать весь набор')} onPress={() => onSticker(entry)} onLongPress={menu}>
                <Image source={art(sticker.url)} style={s.sticker} />
              </Pressable>
            ) : (
              !bare &&
              (card === null && entry.text !== '' ? (
                <Text testID="message-text" style={big ? s.big : undefined}>
                  <RichText entry={entry} found={found} onLongPress={menu} />
                  {entry.preview === null && <Text style={{ fontSize: font('2xs'), color: UNSEEN }}>{' ' + room}</Text>}
                </Text>
              ) : (
                // Слов нет: под вложением остаётся строка для времени
                <Text style={{ fontSize: font('2xs') }}> </Text>
              ))
            )}
            {entry.preview !== null && (
              <>
                <MessagePreview chatId={chatId} entry={entry} onLongPress={menu} />
                <Text style={{ fontSize: font('2xs') }}> </Text>
              </>
            )}
            {foot}
          </Pressable>
          {tail && !plain && (
            <Svg width={9} height={17} viewBox="0 0 9 17" style={[s.horn, mine ? s.hornOut : s.hornIn]} pointerEvents="none">
              <Path d="M9 0C8.5 9 5 15 0 17H9Z" fill={back} />
            </Svg>
          )}
        </View>
        {reactions.length > 0 && (
          <View style={s.reactions}>
            {reactions.map((one) => (
              <Pressable
                key={one.cat}
                testID="reaction"
                accessibilityRole="button"
                accessibilityLabel={one.title + ': ' + one.people.map(nameOf).join(', ')}
                onPress={() => onReact(entry, one.cat, one.mine)}
                onLongPress={onReactors === undefined ? menu : () => onReactors(entry)}
                delayLongPress={280}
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
  big: { fontSize: 40 },
  link: { textDecorationLine: 'underline' },
  meta: { position: 'absolute', right: 10, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 },
  over: { right: 4, bottom: 4, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 1 },
  onPicture: { right: 16, bottom: 13 },
  quote: { borderLeftWidth: 3, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 },
  reaction: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, borderRadius: 15, paddingHorizontal: 7, elevation: 1 },
  cat: { width: 24, height: 24 }
})
