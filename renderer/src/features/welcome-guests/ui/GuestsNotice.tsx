import { acceptGuest, askNote, cancelAsk, declineGuest, guestName, guestNote, useGuests, type Ask, type Guest } from '@/entities/guest'
import { t } from '@/shared/lang'
import { shortAddress, useAction } from '@/shared/lib'
import { Button, ErrorText, Notice, Row, Text } from '@/shared/ui'
import s from './GuestsNotice.module.css'

// Больше просьб разом не показываем: под ними должен остаться виден список чатов
const MANY = 3

interface Props {
  // Гость принят: его чат можно открыть
  onAccepted: (id: string) => void
}

// Над списком чатов: кто просит о чате по нашему приглашению и кого просим мы
export function GuestsNotice({ onAccepted }: Props) {
  const state = useGuests()
  if (state === null) return null
  const { guests, asks } = state
  return (
    <>
      {guests.length > 0 && (
        <Notice as="section" tone="accent" className={s.root} data-testid="guests" data-count={guests.length}>
          {guests.slice(0, MANY).map((guest) => (
            <GuestLine key={guest.address} guest={guest} onAccepted={onAccepted} />
          ))}
          {guests.length > MANY && (
            <Text tone="muted" size="s" data-testid="guests-more">
              {t('И ещё {count}', { count: guests.length - MANY })}
            </Text>
          )}
        </Notice>
      )}
      {asks.length > 0 && (
        <Notice as="section" className={s.root} data-testid="asks" data-count={asks.length}>
          {asks.slice(0, MANY).map((ask) => (
            <AskLine key={ask.address} ask={ask} />
          ))}
          {asks.length > MANY && (
            <Text tone="muted" size="s">
              {t('И ещё {count}', { count: asks.length - MANY })}
            </Text>
          )}
        </Notice>
      )}
    </>
  )
}

function GuestLine({ guest, onAccepted }: { guest: Guest; onAccepted: (id: string) => void }) {
  const { busy, error, run } = useAction()
  return (
    <div className={s.one} data-testid="guest" data-address={guest.address}>
      <Text weight="bold" data-testid="guest-name">
        {t('{guestName} хочет написать вам', { guestName: guestName(guest) })}
      </Text>
      <Text tone="muted" size="s">
        {guestNote(guest)}
      </Text>
      <Row>
        <Button size="s" data-testid="guest-accept" disabled={busy} onClick={() => run(() => acceptGuest(guest.address), ({ id }) => onAccepted(id))}>
          {t('Принять')}
        </Button>
        <Button size="s" variant="soft" data-testid="guest-decline" disabled={busy} onClick={() => run(() => declineGuest(guest.address))}>
          {t('Отклонить')}
        </Button>
      </Row>
      {error !== null && <ErrorText data-testid="guest-error">{error}</ErrorText>}
    </div>
  )
}

function AskLine({ ask }: { ask: Ask }) {
  const { busy, error, run } = useAction()
  return (
    <div className={s.one} data-testid="ask" data-told={ask.told}>
      <Text weight="medium">{t('Ждём ответа: {address}', { address: shortAddress(ask.address) })}</Text>
      <Text tone="muted" size="s" data-testid="ask-note">
        {askNote(ask)}
      </Text>
      <Row>
        <Button size="s" variant="soft" data-testid="ask-cancel" disabled={busy} onClick={() => run(() => cancelAsk(ask.address))}>
          {t('Убрать просьбу')}
        </Button>
      </Row>
      {error !== null && <ErrorText>{error}</ErrorText>}
    </div>
  )
}
