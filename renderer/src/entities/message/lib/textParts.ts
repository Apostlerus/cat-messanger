import { t } from '@/shared/lang'
import { linkSpans } from '@/shared/lib'
import { type FeedEntry } from '../model/types'

// Текст сообщения по кускам: простой текст, ссылки и упоминания. Одинаково для компьютера и телефона

export type TextPart =
  | { kind: 'text'; start: number; text: string }
  | { kind: 'link'; start: number; text: string; url: string }
  // strong — зовут самого человека: по имени или вместе со всеми
  | { kind: 'mention'; start: number; text: string; who: string; strong: boolean }

// most — сколько ссылок и упоминаний выделить, не больше: дальше всё — простой текст
export function textParts({ text, mentions, call }: Pick<FeedEntry, 'text' | 'mentions' | 'call'>, most = Infinity): TextPart[] {
  const links = linkSpans(text)
  // Места упоминаний ядро нашло в этом же тексте; внутри ссылки упоминания не выделяются
  const marks = [
    ...links.map((link) => ({ start: link.start, end: link.end, part: { kind: 'link' as const, start: link.start, text: link.text, url: link.url } })),
    ...mentions
      .filter(({ start, end }) => !links.some((link) => link.start < end && start < link.end))
      .map(({ start, end, who, me }) => ({ start, end, part: { kind: 'mention' as const, start, text: text.slice(start, end), who, strong: me || (call !== null && who === call) } }))
  ].sort((a, b) => a.start - b.start)
  const out: TextPart[] = []
  let last = 0
  const plain = (end: number) => {
    if (end > last) out.push({ kind: 'text', start: last, text: text.slice(last, end) })
  }
  for (const { start, end, part } of marks.slice(0, most)) {
    plain(start)
    out.push(part)
    last = end
  }
  plain(text.length)
  return out
}

// Подсказка у упоминания: кого оно зовёт. Имя — то, каким человек подписан здесь
export const mentionTitle = (who: string, nameOf: (address: string) => string) =>
  who === 'all' ? t('Зовёт всех в группе') : who === 'here' ? t('Зовёт тех, кто был на связи') : nameOf(who)
