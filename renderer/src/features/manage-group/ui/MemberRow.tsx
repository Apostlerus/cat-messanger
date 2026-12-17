import { useState } from 'react'
import { handGroup, personPresence, removeFromGroup, type GroupPerson } from '@/entities/chat'
import { CopyButton } from '@/shared/clipboard'
import { shortAddress, useAction } from '@/shared/lib'
import { Badge, Button, Code, ErrorText, Row, Text } from '@/shared/ui'
import { PersonLine } from './PersonLine'

interface Props {
  id: string
  person: GroupPerson
  // Можно ли исключить его или передать ему группу
  canManage: boolean
}

// Участник группы. Нажатие раскрывает его профиль: на связи ли, строку о себе, адрес, а у того, кто группу ведёт, — ещё и действия с вопросом «точно?»
export function MemberRow({ id, person, canManage }: Props) {
  const [open, setOpen] = useState(false)
  const [ask, setAsk] = useState<'hand' | 'remove' | null>(null)
  const { busy, error, run } = useAction()
  // У человека без имени адрес уже стоит вместо имени
  const named = person.contactName !== '' || person.name !== ''
  const hint = [person.me ? 'это вы' : '', named ? shortAddress(person.address) : '', person.joined ? '' : 'ключ группы ещё не получен'].filter((part) => part !== '').join(' · ')

  return (
    <PersonLine
      data-testid="group-person"
      data-state={person.admin ? 'admin' : 'member'}
      person={person}
      hint={hint}
      trailing={person.admin && <Badge>ведёт группу</Badge>}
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
              {canManage && (
                <>
                  <Button variant="soft" size="s" data-testid="person-hand" disabled={!person.joined} onClick={() => setAsk('hand')}>
                    Передать группу
                  </Button>
                  <Button variant="dangerOutline" size="s" data-testid="person-remove" onClick={() => setAsk('remove')}>
                    Исключить
                  </Button>
                </>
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
          {ask === 'hand' && (
            <>
              <p>
                Передать группу этому человеку? Звать, исключать и переименовывать сможет только он, и вернуть группу вам — тоже
                только он. Вы останетесь участником.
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
