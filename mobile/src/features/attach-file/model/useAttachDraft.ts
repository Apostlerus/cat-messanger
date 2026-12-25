import { useAttachments } from '@/features/attach-file'
import { chooseAttachments, forgetAttachment, MOST_PICKED, prepareAttachment, type Picked, type PickKind } from '~/shared/native'

export type AttachDraft = Picked

export const ticketOf = (draft: AttachDraft) => (draft.kind === 'picture' ? draft.picture.ticket : draft.file.ticket)

// Картинки и файлы, выбранные к отправке. Выбирает и готовит их система, и до отправки каждое лежит у неё под своим
// ярлыком: ненужное надо отпустить. onError — отказ текстом для человека; null снимает прежний
export function useAttachDraft(onError: (message: string | null) => void) {
  const { list, change, waiting, begin, take, remove, clear } = useAttachments<string, AttachDraft>({
    most: MOST_PICKED,
    prepare: prepareAttachment,
    forget: (one) => forgetAttachment(typeof one === 'string' ? one : ticketOf(one)),
    onError
  })

  const pick = async (kind: PickKind) => {
    const wanted = begin()
    onError(null)
    try {
      const { tickets, left } = await chooseAttachments(kind)
      if (wanted()) await take(tickets, { left })
      else tickets.forEach(forgetAttachment)
    } catch (err) {
      onError((err as Error).message)
    }
  }

  return {
    drafts: list,
    setDrafts: change,
    // Пока что-то готовится, отправлять рано
    waiting,
    pick,
    // Приложить то, чем поделились из другой программы. left — сколько лишнего уже осталось за дверью
    take: (tickets: string[], left: number) => take(tickets, { left }),
    // Убрать одно из выбранного или всё
    remove,
    clear
  }
}
