import { useState } from 'react'
import { handGroup, helpInGroup, personName, personPresence, removeFromGroup, type GroupPerson } from '@/entities/chat'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Badge, Button, Code, ErrorText, Row, Text } from '@/shared/ui'
import { ADMIN_BADGE, HAND_QUESTION, helpQuestion, HELPER_BADGE, outdatedText, REMOVE_QUESTION } from '../config/texts'
import { memberHint } from '../lib/rights'
import { PersonLine } from './PersonLine'

interface Props {
  id: string
  person: GroupPerson
  // Можно ли передать ему группу, назначить его помощником или снять: это решает тот, кто ведёт группу
  canLead: boolean
  // Можно ли исключить: это могут и помощники
  canRemove: boolean
  // Участники, чей Kot ещё не знает о помощниках: назначая первого, о них предупреждают
  outdated: GroupPerson[]
}

// Участник группы. Нажатие раскрывает его профиль: на связи ли, строку о себе, адрес, а у того, кто группу ведёт,
// и у помощников — ещё и действия с вопросом «точно?»
export function MemberRow({ id, person, canLead, canRemove, outdated }: Props) {
  const [open, setOpen] = useState(false)
  const [ask, setAsk] = useState<'hand' | 'help' | 'remove' | null>(null)
  const { busy, error, run } = useAction()

  return (
    <PersonLine
      data-testid="group-person"
      data-state={person.admin ? 'admin' : person.helper ? 'helper' : 'member'}
      person={person}
      hint={memberHint(person)}
      trailing={(person.admin || person.helper) && <Badge>{person.admin ? ADMIN_BADGE : HELPER_BADGE}</Badge>}
      onToggle={() => {
        setOpen(!open)
        setAsk(null)
      }}
    >
      {open && (
        <>
          {!person.me && personPresence(person) !== null && (
            <Text tone="muted" data-testid="person-presence">
              {personPresence(person)}
            </Text>
          )}
          {person.about !== undefined && person.about !== '' && (
            <Text data-testid="person-about">{person.about}</Text>
          )}
          <Code data-testid="person-address">{person.address}</Code>
          {person.contactName !== '' && person.name !== '' && <Text tone="muted">{t('Называет себя: «{name}»', { name: person.name })}</Text>}
          {ask === null && (
            <Row>
              <CopyButton text={person.address} label={t('Скопировать адрес')} />
              {canLead && (
                <>
                  <Button variant="soft" size="s" data-testid="person-help" disabled={!person.joined} onClick={() => setAsk('help')}>
                    {person.helper ? t('Снять помощника') : t('Сделать помощником')}
                  </Button>
                  <Button variant="soft" size="s" data-testid="person-hand" disabled={!person.joined} onClick={() => setAsk('hand')}>
                    {t('Передать группу')}
                  </Button>
                </>
              )}
              {canRemove && (
                <Button variant="dangerOutline" size="s" data-testid="person-remove" onClick={() => setAsk('remove')}>
                  {t('Исключить')}
                </Button>
              )}
            </Row>
          )}
          {ask === 'remove' && (
            <>
              <p>{REMOVE_QUESTION}</p>
              <Row>
                <Button variant="danger" size="s" data-testid="person-confirm" disabled={busy} onClick={() => run(() => removeFromGroup(id, person.address))}>
                  {t('Исключить')}
                </Button>
                <Button variant="soft" size="s" autoFocus disabled={busy} onClick={() => setAsk(null)}>
                  {t('Отмена')}
                </Button>
              </Row>
            </>
          )}
          {ask === 'help' && (
            <>
              <p>{helpQuestion(person.helper)}</p>
              {!person.helper && outdated.length > 0 && (
                <Text tone="warning" data-testid="person-outdated">
                  {outdatedText(outdated.map(personName).join(', '))}
                </Text>
              )}
              <Row>
                <Button
                  size="s"
                  data-testid="person-confirm"
                  disabled={busy}
                  onClick={() => run(() => helpInGroup(id, person.address, !person.helper), () => setAsk(null))}
                >
                  {person.helper ? t('Снять') : t('Сделать помощником')}
                </Button>
                <Button variant="soft" size="s" autoFocus disabled={busy} onClick={() => setAsk(null)}>
                  {t('Отмена')}
                </Button>
              </Row>
            </>
          )}
          {ask === 'hand' && (
            <>
              <p>{HAND_QUESTION}</p>
              <Row>
                <Button size="s" data-testid="person-confirm" disabled={busy} onClick={() => run(() => handGroup(id, person.address), () => setOpen(false))}>
                  {t('Передать')}
                </Button>
                <Button variant="soft" size="s" autoFocus disabled={busy} onClick={() => setAsk(null)}>
                  {t('Отмена')}
                </Button>
              </Row>
            </>
          )}
          {error !== null && <ErrorText data-testid="person-error">{error}</ErrorText>}
        </>
      )}
    </PersonLine>
  )
}
