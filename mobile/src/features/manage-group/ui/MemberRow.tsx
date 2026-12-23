import { useState } from 'react'
import { StyleSheet } from 'react-native'
import { handGroup, helpInGroup, personName, personPresence, removeFromGroup, type GroupPerson } from '@/entities/chat'
import { ADMIN_BADGE, HAND_QUESTION, helpQuestion, HELPER_BADGE, NO_KEY_YET, outdatedText, REMOVE_QUESTION } from '@/features/manage-group'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { CopyButton } from '~/shared/clipboard'
import { Button, Code, ErrorText, MenuRow, Row, Sheet, Text } from '~/shared/ui'
import { PersonHead, PersonLine } from './PersonLine'

interface Props {
  id: string
  person: GroupPerson
  // Можно ли передать ему группу, назначить его помощником или снять (groupRights)
  canLead: boolean
  // Можно ли исключить
  canRemove: boolean
  // Участники, чей Kot ещё не знает о помощниках: назначая первого, о них предупреждают
  outdated: GroupPerson[]
}

// Участник группы. Нажатие открывает панель: на связи ли, строка о себе, адрес, а у того, кто группу ведёт,
// и у помощников — ещё и действия с вопросом «точно?»
export function MemberRow({ id, person, canLead, canRemove, outdated }: Props) {
  const [open, setOpen] = useState(false)
  const hint = person.admin ? ADMIN_BADGE : person.helper ? HELPER_BADGE : !person.joined ? NO_KEY_YET : (personPresence(person) ?? t('в группе'))
  return (
    <>
      <PersonLine testID="member" person={person} name={person.me ? t('Вы') : personName(person)} hint={hint} onPress={() => setOpen(true)} />
      {open && <MemberSheet id={id} person={person} canLead={canLead} canRemove={canRemove} outdated={outdated} onClose={() => setOpen(false)} />}
    </>
  )
}

function MemberSheet({ id, person, canLead, canRemove, outdated, onClose }: Props & { onClose: () => void }) {
  const [ask, setAsk] = useState<'hand' | 'help' | 'remove' | null>(null)
  const { busy, error, run } = useAction()
  const presence = person.me ? null : personPresence(person)

  if (ask !== null) {
    const question = ask === 'remove' ? REMOVE_QUESTION : ask === 'help' ? helpQuestion(person.helper) : HAND_QUESTION
    const yes = ask === 'remove' ? t('Исключить') : ask === 'hand' ? t('Передать') : person.helper ? t('Снять') : t('Сделать помощником')
    const act = () => (ask === 'remove' ? removeFromGroup(id, person.address) : ask === 'hand' ? handGroup(id, person.address) : helpInGroup(id, person.address, !person.helper))
    return (
      <Sheet title={personName(person)} onClose={onClose} testID="member-sheet">
        <Text style={s.words} testID="person-question">
          {question}
        </Text>
        {ask === 'help' && !person.helper && outdated.length > 0 && (
          <Text tone="warning" style={s.words} testID="person-outdated">
            {outdatedText(outdated.map(personName).join(', '))}
          </Text>
        )}
        <Row>
          <Button variant={ask === 'remove' ? 'danger' : 'primary'} testID="person-confirm" disabled={busy} onPress={() => run(act, onClose)}>
            {yes}
          </Button>
          <Button variant="soft" disabled={busy} onPress={() => setAsk(null)}>
            {t('Отмена')}
          </Button>
        </Row>
        {error !== null && <ErrorText testID="person-error">{error}</ErrorText>}
      </Sheet>
    )
  }

  return (
    <Sheet onClose={onClose} testID="member-sheet">
      <PersonHead person={person} name={person.me ? t('Вы') : personName(person)} hint={presence} />
      {person.about !== undefined && person.about !== '' && (
        <Text style={s.words} testID="person-about">
          {person.about}
        </Text>
      )}
      {person.contactName !== '' && person.name !== '' && (
        <Text tone="muted" style={s.words}>
          {t('Называет себя: «{name}»', { name: person.name })}
        </Text>
      )}
      <Code testID="person-address">{person.address}</Code>
      <Row>
        <CopyButton text={person.address} label={t('Скопировать адрес')} />
      </Row>
      {canLead && (
        <>
          <MenuRow icon="Person" label={person.helper ? t('Снять помощника') : t('Сделать помощником')} note={person.joined ? undefined : NO_KEY_YET} disabled={!person.joined} testID="person-help" onPress={() => setAsk('help')} />
          <MenuRow icon="Key" label={t('Передать группу')} note={person.joined ? undefined : NO_KEY_YET} disabled={!person.joined} testID="person-hand" onPress={() => setAsk('hand')} />
        </>
      )}
      {canRemove && <MenuRow icon="Close" tone="danger" label={t('Исключить')} testID="person-remove" onPress={() => setAsk('remove')} />}
    </Sheet>
  )
}

const s = StyleSheet.create({
  words: { marginVertical: 6 }
})
