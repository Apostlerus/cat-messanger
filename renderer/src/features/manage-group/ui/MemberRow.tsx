import { useState } from 'react'
import { handGroup, helpInGroup, personName, personPresence, removeFromGroup, type GroupPerson } from '@/entities/chat'
import { CopyButton } from '@/shared/clipboard'
import { shortAddress, useAction } from '@/shared/lib'
import { Badge, Button, Code, ErrorText, Row, Text } from '@/shared/ui'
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
  // У человека без имени адрес уже стоит вместо имени
  const named = person.contactName !== '' || person.name !== ''
  const hint = [person.me ? 'это вы' : '', named ? shortAddress(person.address) : '', person.joined ? '' : 'ключ группы ещё не получен'].filter((part) => part !== '').join(' · ')

  return (
    <PersonLine
      data-testid="group-person"
      data-state={person.admin ? 'admin' : person.helper ? 'helper' : 'member'}
      person={person}
      hint={hint}
      trailing={(person.admin || person.helper) && <Badge>{person.admin ? 'ведёт группу' : 'помощник'}</Badge>}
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
          {person.contactName !== '' && person.name !== '' && <Text tone="muted">Называет себя: «{person.name}»</Text>}
          {ask === null && (
            <Row>
              <CopyButton text={person.address} label="Скопировать адрес" />
              {canLead && (
                <>
                  <Button variant="soft" size="s" data-testid="person-help" disabled={!person.joined} onClick={() => setAsk('help')}>
                    {person.helper ? 'Снять помощника' : 'Сделать помощником'}
                  </Button>
                  <Button variant="soft" size="s" data-testid="person-hand" disabled={!person.joined} onClick={() => setAsk('hand')}>
                    Передать группу
                  </Button>
                </>
              )}
              {canRemove && (
                <Button variant="dangerOutline" size="s" data-testid="person-remove" onClick={() => setAsk('remove')}>
                  Исключить
                </Button>
              )}
            </Row>
          )}
          {ask === 'remove' && (
            <>
              <p>
                Исключить этого человека? Ключ группы сменится сразу, и ваших новых сообщений он не прочтёт. Остальные перейдут на новый
                ключ, когда будут на связи: написанное до этого прочесть ещё можно. Прежняя переписка у него останется.
              </p>
              <Row>
                <Button variant="danger" size="s" data-testid="person-confirm" disabled={busy} onClick={() => run(() => removeFromGroup(id, person.address))}>
                  Исключить
                </Button>
                <Button variant="soft" size="s" disabled={busy} onClick={() => setAsk(null)}>
                  Отмена
                </Button>
              </Row>
            </>
          )}
          {ask === 'help' && (
            <>
              {person.helper ? (
                <p>Снять помощника? Этот человек останется обычным участником: звать, исключать и менять название он больше не сможет.</p>
              ) : (
                <p>
                  Сделать помощником? Этот человек сможет звать людей, исключать участников и менять название. Назначать помощников,
                  исключать их и передавать группу по-прежнему будете только вы. Если вас не будет в сети 30 дней, помощник сможет
                  вести группу сам.
                </p>
              )}
              {!person.helper && outdated.length > 0 && (
                <Text tone="warning" data-testid="person-outdated">
                  Помощники есть только в Kot 0.22.0 и новее. У этих людей он старее или Kot ещё не знает, обновились ли они:{' '}
                  {outdated.map(personName).join(', ')}. Пока они не обновятся, новых сообщений группы они не увидят.
                </Text>
              )}
              <Row>
                <Button
                  size="s"
                  data-testid="person-confirm"
                  disabled={busy}
                  onClick={() => run(() => helpInGroup(id, person.address, !person.helper), () => setAsk(null))}
                >
                  {person.helper ? 'Снять' : 'Сделать помощником'}
                </Button>
                <Button variant="soft" size="s" disabled={busy} onClick={() => setAsk(null)}>
                  Отмена
                </Button>
              </Row>
            </>
          )}
          {ask === 'hand' && (
            <>
              <p>
                Передать группу этому человеку? Кто в группе и кто помощник, дальше будет решать он, и вернуть группу вам сможет только
                он. Вы останетесь участником.
              </p>
              <Row>
                <Button size="s" data-testid="person-confirm" disabled={busy} onClick={() => run(() => handGroup(id, person.address), () => setOpen(false))}>
                  Передать
                </Button>
                <Button variant="soft" size="s" disabled={busy} onClick={() => setAsk(null)}>
                  Отмена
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
