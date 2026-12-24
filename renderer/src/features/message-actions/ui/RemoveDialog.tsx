import { type GroupPerson } from '@/entities/chat'
import { entryTitle, type FeedEntry, type RemoveScope } from '@/entities/message'
import { EmojiText } from '@/shared/emoji'
import { plural, t } from '@/shared/lang'
import { Button, Dialog, DialogActions, MenuItem, Text, TrashIcon } from '@/shared/ui'
import s from './RemoveDialog.module.css'

interface Props {
  entry: FeedEntry
  // В чат можно писать: без этого убрать сообщение можно только у себя
  canWrite: boolean
  // Люди группы; null — это чат на двоих
  people: GroupPerson[] | null
  // Чат «Сохранённые»: там только сам человек, и выбирают между этим устройством и всеми своими
  saved: boolean
  onRemove: (scope: RemoveScope) => void
  onClose: () => void
}

// «Удалить сообщение?»: у кого его убрать. В каждой строке сказано, у кого оно останется; строка удаляет сразу.
// Первой стоит та, что убирает меньше всего, последней — та, что убирает у всех
export function RemoveDialog({ entry, canWrite, people, saved, onRemove, onClose }: Props) {
  const act = (scope: RemoveScope) => () => {
    onClose()
    onRemove(scope)
  }
  // Своё — у остальных и у всех; чужое и своё в чате, куда писать нельзя, — только у себя
  const own = entry.mine && canWrite
  const others = people === null ? 1 : people.filter((person) => person.member && !person.me).length

  return (
    <Dialog title={saved ? t('Удалить запись?') : t('Удалить сообщение?')} size="s" onClose={onClose}>
      <Text as="p" tone="muted" truncate data-testid="remove-quote">
        <EmojiText text={entryTitle(entry)} />
      </Text>
      <div className={s.list} data-testid="remove-menu" data-pos={entry.pos}>
        {saved ? (
          <>
            <MenuItem icon={<TrashIcon />} label={t('Удалить на этом устройстве')} hint={t('На других ваших устройствах останется')} data-testid="remove-me" onClick={act('me')} />
            {canWrite && (
              <MenuItem icon={<TrashIcon />} tone="danger" label={t('Удалить на всех моих устройствах')} hint={t('Вернуть будет нельзя')} data-testid="remove-all" onClick={act('all')} />
            )}
          </>
        ) : (
          <>
            <MenuItem icon={<TrashIcon />} label={t('Удалить у себя')} hint={t('Только на этом устройстве')} data-testid="remove-me" onClick={act('me')} />
            {own && entry.removed === null && (
              <MenuItem
                icon={<TrashIcon />}
                label={people === null ? t('Удалить у собеседника') : t('Удалить у участников')}
                hint={t('У вас останется с пометкой')}
                data-testid="remove-others"
                onClick={act('others')}
              />
            )}
            {own && (
              <MenuItem
                icon={<TrashIcon />}
                tone="danger"
                label={t('Удалить у всех')}
                // В группу ещё никто не вошёл: «и ещё у 0 человек» ничего не сказало бы
                hint={
                  people === null ? t('И у вас, и у собеседника') : others === 0 ? t('Вернуть будет нельзя') : t('У вас и ещё у {people}', { people: plural(others, '{n} человека|{n} человек|{n} человек') })
                }
                data-testid="remove-all"
                onClick={act('all')}
              />
            )}
          </>
        )}
      </div>
      <DialogActions>
        <Button variant="soft" autoFocus data-testid="remove-cancel" onClick={onClose}>
          {t('Отмена')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
