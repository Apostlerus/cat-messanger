import { emojiOnly, formatTime, formatWritten } from '@/shared/lib'
import { Avatar, Bubble, BubbleAuthor, BubbleMeta, BubbleText, CheckIcon, DoubleCheckIcon, Text } from '@/shared/ui'
import { stickerOf } from '../lib/sticker'
import { type FeedEntry } from '../model/types'
import { MessagePicture } from './MessagePicture'
import { StickerImage } from './StickerImage'
import s from './MessageBubble.module.css'

// Что значат отметки у своего сообщения. В группе ✓✓ говорит о другом, чем в чате на двоих
const TICKS = {
  pair: {
    sent: 'Ждёт, пока его получит большинство устройств чата',
    fixed: 'Порядок закреплён: сообщение получило большинство устройств чата'
  },
  group: {
    sent: 'Сообщения пока нет ни у кого, кроме вас: дойдёт, когда в сети окажется кто-нибудь из группы',
    fixed: 'Сообщение есть хотя бы у одного участника: до остальных оно дойдёт и без вас'
  }
}

interface Props {
  entry: FeedEntry
  chatId: string
  // Сообщение последнее в пачке подряд идущих сообщений одного человека — у него «хвостик»
  tail: boolean
  // Первое в пачке: в группе над ним стоит имя
  head: boolean
  // Кто написал: только у чужих сообщений в группе. short — имя для кружка, в нём адреса вместо имени не бывает
  author: { address: string; name: string; short: string } | null
  // Нажали на картинку в сообщении
  onOpenPicture: (url: string) => void
}

// Одно сообщение в ленте: текст, стикер или картинка с подписью, время и отметка доставки
export function MessageBubble({ entry, chatId, tail, head, author, onOpenPicture }: Props) {
  // Сообщение из одних смайликов (до трёх) рисуется крупно. К подписи под картинкой это не относится
  const big = entry.image === null && emojiOnly(entry.text)
  // У картинки без подписи время стоит поверх неё
  const bare = entry.image !== null && entry.text === ''
  // Стикер стоит без пузыря. У пришедшего позже пузырь остаётся: на фоне чата его пометку не прочесть
  const sticker = entry.image === null ? stickerOf(entry.text) : null
  const plain = sticker !== null && !entry.late
  const ticks = TICKS[entry.author === null ? 'pair' : 'group']
  return (
    <Bubble
      side={entry.mine ? 'out' : 'in'}
      tail={tail}
      marked={entry.late}
      plain={plain}
      leading={author === null ? undefined : tail ? <Avatar seed={author.address} name={author.short} size={34} /> : null}
      data-testid="message"
      data-mine={entry.mine}
      data-late={entry.late}
      data-history={entry.history}
      data-fixed={entry.fixed}
      data-emoji-only={big}
      data-picture={entry.image !== null}
      data-sticker={sticker?.id}
      data-author={author?.name}
    >
      {author !== null && head && (
        <BubbleAuthor seed={author.address} overlay={plain} data-testid="message-author">
          {author.name}
        </BubbleAuthor>
      )}
      {entry.late && (
        <Text as="div" tone="warning" size="xs" data-testid="message-late">
          написано {formatWritten(entry.ts, entry.at)}, пришло позже
        </Text>
      )}
      {entry.image !== null && <MessagePicture chatId={chatId} entry={entry} flush={bare} onOpen={onOpenPicture} />}
      {sticker !== null ? (
        <StickerImage sticker={sticker} size="chat" />
      ) : (
        <BubbleText jumbo={big} data-testid="message-text">
          {entry.text}
        </BubbleText>
      )}
      <BubbleMeta overlay={bare || plain}>
        {formatTime(entry.ts)}
        {entry.mine && (
          <span
            className={s.ticks}
            title={entry.fixed ? ticks.fixed : ticks.sent}
          >
            {entry.fixed ? <DoubleCheckIcon /> : <CheckIcon />}
          </span>
        )}
      </BubbleMeta>
    </Bubble>
  )
}
