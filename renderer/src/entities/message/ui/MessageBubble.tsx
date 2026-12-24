import { type ReactNode } from 'react'
import { type AvatarRef, usePhoto } from '@/shared/api'
import { bigEmoji, EmojiText } from '@/shared/emoji'
import { t } from '@/shared/lang'
import { formatMoment, formatTime, formatWritten } from '@/shared/lib'
import { Avatar, Bubble, BubbleAuthor, BubbleMeta, BubbleReactions, BubbleText, BubbleTicks, Clickable, Quote, Reaction, Text } from '@/shared/ui'
import { reactionOf } from '../config/reactions'
import { quoteText } from '../lib/quote'
import { STICKER_SETS } from '../config/stickers'
import { isOwnSticker, stickerOf } from '../lib/sticker'
import { type FeedEntry, type KeptFrom } from '../model/types'
import { MessageFile } from './MessageFile'
import { MessagePicture } from './MessagePicture'
import { MessagePreview } from './MessagePreview'
import { MessageText } from './MessageText'
import { MessageVoice } from './MessageVoice'
import { OwnSticker } from './OwnSticker'
import { StickerImage } from './StickerImage'
import s from './MessageBubble.module.css'

// Кружок автора у его последнего сообщения в пачке: с аватаркой, если она есть
function AuthorAvatar({ author }: { author: { address: string; short: string; avatar?: AvatarRef | null } }) {
  const photo = usePhoto(author.avatar)
  return <Avatar seed={author.address} name={author.short} size={34} photo={photo} />
}

// Что значат отметки у своего сообщения. В группе ✓✓ говорит о другом, чем в чате на двоих
const TICKS = {
  pair: {
    sent: t('Отправлено. Дойдёт само, когда собеседник окажется в сети: повторять не нужно'),
    fixed: t('Сообщение уже на большинстве устройств чата: оно дойдёт, даже если это устройство выключить')
  },
  group: {
    sent: t('Сообщения пока нет ни у кого, кроме вас: дойдёт, когда в сети окажется кто-нибудь из группы'),
    fixed: t('Сообщение есть хотя бы у одного участника: до остальных оно дойдёт и без вас')
  }
}

// Подсказка у галочек своего сообщения
function ticksTitle(entry: FeedEntry, group: boolean) {
  const { read } = entry
  if (read === null) return TICKS[group ? 'group' : 'pair'][entry.fixed ? 'fixed' : 'sent']
  if (group) return t('Прочитали: {count}. Кто именно — в меню сообщения', { count: read.count })
  return read.at === null ? t('Прочитано') : t('Прочитано: {moment}', { moment: formatMoment(read.at) })
}

// Откуда сообщение сохранено: «Анна · 12 декабря, 14:05», «Анна, группа «Дача» · …»
function fromText(from: KeptFrom) {
  const who = from.mine ? t('Вы') : from.who
  const place = from.group ? t(', группа «{chat}»', { chat: from.chat }) : from.mine ? t(', чат: {chat}', { chat: from.chat }) : ''
  return who + place + ' · ' + formatMoment(from.ts)
}

interface Props {
  entry: FeedEntry
  chatId: string
  // Сообщение последнее в пачке подряд идущих сообщений одного человека — у него «хвостик»
  tail: boolean
  // Первое в пачке: в группе над ним стоит имя
  head: boolean
  // Кто написал: только у чужих сообщений в группе. short — имя для кружка, в нём адреса вместо имени не бывает
  author: { address: string; name: string; short: string; avatar?: AvatarRef | null } | null
  // Нажали на картинку в сообщении
  onOpenPicture: (entry: FeedEntry, url: string) => void
  // Как назвать человека по адресу: «Вы», имя в контактах, имя в группе
  nameOf: (address: string) => string
  // Нажали на цитату: показать сообщение, на которое ответ
  onQuote: () => void
  // Нажали на стикер: показать весь его набор, а стикер не из встроенных — взять себе
  onSticker: () => void
  // Нажали на реакцию под сообщением
  onReact: (cat: string, mine: boolean) => void
  // Меню сообщения: открыть у точки (x, y)
  onMenu: (x: number, y: number) => void
  // Кнопка рядом с пузырём, видна при наведении
  action: ReactNode
  // Подсветить: к сообщению только что перешли
  flash: boolean
  // Чат «Сохранённые»: вместо текста — карточка (список дел, напоминание, пароль); undefined — обычное сообщение
  card?: ReactNode
  // Там же галочек доставки нет: доставлять некому
  ticked?: boolean
}

// Одно сообщение в ленте: цитата, если это ответ, текст, стикер, картинка или файл с подписью, голосовое,
// время, отметка доставки и реакции
export function MessageBubble({ entry, chatId, tail, head, author, onOpenPicture, nameOf, onQuote, onSticker, onReact, onMenu, action, flash, card, ticked = true }: Props) {
  // Есть вложение: картинка, файл или голосовое. Текст тогда — подпись к нему
  const attached = entry.image !== null || entry.file !== null || entry.voice !== null || card !== undefined
  // Сообщение из одних смайликов (до трёх, «:)» тоже считается) рисуется крупно. К подписи под вложением это не относится
  const big = !attached && bigEmoji(entry.text)
  // Свой стикер собеседника или свой собственный: картинка с особой подписью, подпись не показывается
  const own = entry.image !== null && isOwnSticker(entry.text, true)
  // У картинки без подписи время стоит поверх неё
  const bare = entry.image !== null && (entry.text === '' || own)
  // Стикер стоит без пузыря. У пришедшего позже пузырь остаётся: на фоне чата его пометку не прочесть
  const sticker = !attached ? stickerOf(entry.text) : null
  const plain = (sticker !== null || own) && !entry.late
  const group = entry.author !== null
  const { reply } = entry
  const reactions = entry.reactions.flatMap((one) => {
    const known = reactionOf(one.cat)
    return known === null ? [] : [{ ...one, ...known }]
  })
  return (
    <Bubble
      side={entry.mine ? 'out' : 'in'}
      tail={tail}
      marked={entry.late}
      plain={plain}
      flash={flash}
      action={action}
      leading={author === null ? undefined : tail ? <AuthorAvatar author={author} /> : null}
      footer={
        reactions.length === 0 ? undefined : (
          <BubbleReactions data-testid="reactions">
            {reactions.map((one) => (
              <Reaction
                key={one.cat}
                src={one.url}
                count={one.count}
                active={one.mine}
                title={one.title + ': ' + one.people.map(nameOf).join(', ')}
                aria-label={one.title + ', ' + one.count}
                data-testid="reaction"
                data-cat={one.cat}
                data-count={one.count}
                data-mine={one.mine}
                onClick={() => onReact(one.cat, one.mine)}
              />
            ))}
          </BubbleReactions>
        )
      }
      onContextMenu={(evt) => {
        evt.preventDefault()
        onMenu(evt.clientX, evt.clientY)
      }}
      data-testid="message"
      data-pos={entry.pos}
      data-flash={flash || undefined}
      data-mine={entry.mine}
      data-late={entry.late}
      data-history={entry.history}
      data-fixed={entry.fixed}
      data-read={entry.read === null ? undefined : entry.read.count}
      data-emoji-only={big}
      data-picture={entry.image !== null}
      data-file={entry.file !== null}
      data-voice={entry.voice !== null}
      data-sticker={own ? 'own' : sticker?.id}
      data-author={author?.name}
      data-reply={reply?.id}
      data-call={entry.call ?? undefined}
      data-edited={entry.edited !== null}
      data-removed={entry.removed ?? undefined}
      data-card={entry.card?.kind}
    >
      {author !== null && head && (
        <BubbleAuthor seed={author.address} overlay={plain} data-testid="message-author">
          {author.name}
        </BubbleAuthor>
      )}
      {entry.removed === 'others' && (
        <Text as="div" tone="muted" size="xs" data-testid="message-removed">
          {group ? t('Убрано у участников группы') : t('Убрано у собеседника')}
        </Text>
      )}
      {entry.late && (
        <Text as="div" tone="warning" size="xs" data-testid="message-late">
          {t('написано {written}, пришло позже', { written: formatWritten(entry.ts, entry.at) })}
        </Text>
      )}
      {entry.from !== null && (
        <Text as="div" tone="accent" size="s" className={s.from} title={t('Откуда сохранено')} data-testid="message-from">
          {fromText(entry.from)}
        </Text>
      )}
      {reply !== null && (
        <Quote
          seed={group ? reply.author : null}
          title={nameOf(reply.author)}
          text={<EmojiText text={quoteText(reply.text, reply.image)} />}
          data-testid="message-quote"
          onClick={onQuote}
        />
      )}
      {own && <OwnSticker chatId={chatId} entry={entry} onClick={onSticker} />}
      {entry.image !== null && !own && <MessagePicture chatId={chatId} entry={entry} flush={bare} onOpen={(url) => onOpenPicture(entry, url)} />}
      {entry.file !== null && <MessageFile chatId={chatId} entry={entry} file={entry.file} />}
      {entry.voice !== null && <MessageVoice chatId={chatId} entry={entry} voice={entry.voice} />}
      {card !== undefined ? (
        card
      ) : sticker !== null ? (
        <Clickable className={s.sticker} title={t('Весь набор «{title}»', { title: STICKER_SETS.find((set) => set.id === sticker.set)?.title ?? '' })} data-testid="message-sticker" onClick={onSticker}>
          <StickerImage sticker={sticker} size="chat" />
        </Clickable>
      ) : (
        !own && (
          <BubbleText jumbo={big} data-testid="message-text">
            <MessageText entry={entry} nameOf={nameOf} />
          </BubbleText>
        )
      )}
      {entry.preview !== null && <MessagePreview chatId={chatId} entry={entry} />}
      <BubbleMeta overlay={bare || plain}>
        {entry.edited !== null && (
          <span data-testid="message-edited" title={t('Исправлено в {time}', { time: formatTime(entry.edited) })}>
            {t('изменено')}
          </span>
        )}
        {formatTime(entry.ts)}
        {entry.mine && ticked && (
          <BubbleTicks state={entry.read !== null ? 'read' : entry.fixed ? 'fixed' : 'sent'} title={ticksTitle(entry, group)} data-testid="message-ticks" />
        )}
      </BubbleMeta>
    </Bubble>
  )
}
