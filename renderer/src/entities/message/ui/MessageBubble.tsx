import { emojiOnly, formatTime, formatWritten } from '@/shared/lib'
import { Bubble, BubbleMeta, BubbleText, CheckIcon, DoubleCheckIcon, Text } from '@/shared/ui'
import { type FeedEntry } from '../model/types'
import { MessagePicture } from './MessagePicture'
import s from './MessageBubble.module.css'

interface Props {
  entry: FeedEntry
  chatId: string
  // Сообщение последнее в пачке подряд идущих сообщений одного человека — у него «хвостик»
  tail: boolean
  // Нажали на картинку в сообщении
  onOpenPicture: (url: string) => void
}

// Одно сообщение в ленте: текст или картинка с подписью, время и отметка доставки
export function MessageBubble({ entry, chatId, tail, onOpenPicture }: Props) {
  // Сообщение из одних смайликов (до трёх) рисуется крупно. К подписи под картинкой это не относится
  const big = entry.image === null && emojiOnly(entry.text)
  // У картинки без подписи время стоит поверх неё
  const bare = entry.image !== null && entry.text === ''
  return (
    <Bubble
      side={entry.mine ? 'out' : 'in'}
      tail={tail}
      marked={entry.late}
      data-testid="message"
      data-mine={entry.mine}
      data-late={entry.late}
      data-history={entry.history}
      data-fixed={entry.fixed}
      data-emoji-only={big}
      data-picture={entry.image !== null}
    >
      {entry.late && (
        <Text as="div" tone="warning" size="xs" data-testid="message-late">
          написано {formatWritten(entry.ts, entry.at)}, пришло позже
        </Text>
      )}
      {entry.image !== null && <MessagePicture chatId={chatId} entry={entry} flush={bare} onOpen={onOpenPicture} />}
      <BubbleText jumbo={big} data-testid="message-text">
        {entry.text}
      </BubbleText>
      <BubbleMeta overlay={bare}>
        {formatTime(entry.ts)}
        {entry.mine && (
          <span
            className={s.ticks}
            title={
              entry.fixed
                ? 'Порядок закреплён: сообщение получило большинство устройств чата'
                : 'Ждёт, пока его получит большинство устройств чата'
            }
          >
            {entry.fixed ? <DoubleCheckIcon /> : <CheckIcon />}
          </span>
        )}
      </BubbleMeta>
    </Bubble>
  )
}
