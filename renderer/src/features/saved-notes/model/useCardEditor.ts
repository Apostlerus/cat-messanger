import { useState } from 'react'
import { addCard, editCard, readSecret, type Card, type CardDraft, type FeedEntry } from '@/entities/message'
import { t } from '@/shared/lang'
import { useSecretGate } from './useSecretGate'

// Что правят: вид и карточка, а у пароля — ещё сам пароль и заметка. card: null — заводят новую
export type CardEdit =
  | { kind: 'todo'; card: Extract<Card, { kind: 'todo' }> | null }
  | { kind: 'remind'; card: Extract<Card, { kind: 'remind' }> | null }
  | { kind: 'secret'; card: Extract<Card, { kind: 'secret' }> | null; secret: { password: string; note: string } | null }

// Завести и исправить карточку чата «Сохранённые»: что открыто для правки и код-пароль, который нужен паролям
export function useCardEditor(chatId: string, onError: (text: string) => void) {
  const gate = useSecretGate()
  const { ensure } = gate
  // pos: null — карточка новая
  const [card, setCard] = useState<{ pos: number | null; edit: CardEdit } | null>(null)
  const told = (action: Promise<void>) => void action.catch((err: Error) => onError(err.message))

  return {
    gate,
    card,
    close: () => setCard(null),
    // Для пароля сначала должен быть задан код-пароль: без него его потом не открыть
    create: (kind: Card['kind']) =>
      told(
        (async () => {
          if (kind !== 'secret') setCard({ pos: null, edit: { kind, card: null } })
          else if (await ensure('passcode')) setCard({ pos: null, edit: { kind, card: null, secret: null } })
        })()
      ),
    change: ({ pos, card: now }: FeedEntry) =>
      told(
        (async () => {
          if (now === null) return
          if (now.kind === 'todo') setCard({ pos, edit: { kind: 'todo', card: now } })
          else if (now.kind === 'remind') setCard({ pos, edit: { kind: 'remind', card: now } })
          else if (await ensure('open')) setCard({ pos, edit: { kind: 'secret', card: now, secret: await readSecret(chatId, pos) } })
        })()
      ),
    async save(draft: CardDraft) {
      if (card === null) return
      if (card.pos === null) return void (await addCard(draft))
      // Пока правили пароль, пять минут могли выйти: код спросим ещё раз, набранное останется
      if (draft.kind === 'secret' && !(await ensure('open'))) throw new Error(t('Без код-пароля не записать'))
      await editCard(chatId, card.pos, draft)
    }
  }
}
