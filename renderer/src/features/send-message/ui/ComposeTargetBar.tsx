import { quoteText } from '@/entities/message'
import { EmojiText } from '@/shared/emoji'
import { t } from '@/shared/lang'
import { Bar, CloseIcon, IconButton, PencilIcon, Quote, ReplyIcon } from '@/shared/ui'
import { type ComposeTarget } from '../model/useSendMessage'
import s from './ComposeTargetBar.module.css'

interface Props {
  target: ComposeTarget
  // Автор сообщения: от его адреса зависит цвет (в чате на двоих — null, цвет общий) и как его назвать
  seed: string | null
  name: string
  // Показать это сообщение в ленте
  onShow: () => void
  onCancel: () => void
}

// Полоска над полем ввода: на что отвечают или что исправляют
export function ComposeTargetBar({ target, seed, name, onShow, onCancel }: Props) {
  const { kind, entry } = target
  return (
    <Bar edge="top" className={s.root} data-testid="compose-target" data-kind={kind} data-pos={entry.pos}>
      <span className={s.icon}>{kind === 'reply' ? <ReplyIcon /> : <PencilIcon />}</span>
      <Quote
        className={s.quote}
        seed={seed}
        title={kind === 'reply' ? t('Ответ: {name}', { name }) : t('Изменение сообщения')}
        text={<EmojiText text={quoteText(entry.text, entry.image !== null)} />}
        onClick={onShow}
      />
      <IconButton label={kind === 'reply' ? t('Не отвечать') : t('Не изменять')} data-testid="compose-target-cancel" onClick={onCancel}>
        <CloseIcon />
      </IconButton>
    </Bar>
  )
}
