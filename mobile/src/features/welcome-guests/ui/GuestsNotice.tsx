import { View } from 'react-native'
import { acceptGuest, askNote, cancelAsk, declineGuest, guestName, guestNote, useGuests, type Ask, type Guest } from '@/entities/guest'
import { t } from '@/shared/lang'
import { shortAddress, useAction } from '@/shared/lib'
import { Button, ErrorText, Notice, Row, Text } from '~/shared/ui'

// Больше просьб разом не показываем: под ними должен остаться виден список чатов
const MANY = 2

// Над списком чатов: кто просит о чате по нашему приглашению и кого просим мы
export function GuestsNotice() {
  const state = useGuests()
  if (state === null) return null
  const { guests, asks } = state
  return (
    <>
      {guests.length > 0 && (
        <Notice tone="accent" testID="guests">
          {guests.slice(0, MANY).map((guest) => (
            <GuestLine key={guest.address} guest={guest} />
          ))}
          <More count={guests.length - MANY} />
        </Notice>
      )}
      {asks.length > 0 && (
        <Notice testID="asks">
          {asks.slice(0, MANY).map((ask) => (
            <AskLine key={ask.address} ask={ask} />
          ))}
          <More count={asks.length - MANY} />
        </Notice>
      )}
    </>
  )
}

const More = ({ count }: { count: number }) =>
  count <= 0 ? null : (
    <Text size="s" tone="muted">
      {t('И ещё {count}', { count })}
    </Text>
  )

function GuestLine({ guest }: { guest: Guest }) {
  const { busy, error, run } = useAction()
  return (
    <View testID="guest">
      <Text weight="bold" testID="guest-name">
        {t('{guestName} хочет написать вам', { guestName: guestName(guest) })}
      </Text>
      <Text size="s" tone="muted">
        {guestNote(guest)}
      </Text>
      <Row>
        <Button testID="guest-accept" disabled={busy} onPress={() => run(() => acceptGuest(guest.address))}>
          {t('Принять')}
        </Button>
        <Button variant="soft" testID="guest-decline" disabled={busy} onPress={() => run(() => declineGuest(guest.address))}>
          {t('Отклонить')}
        </Button>
      </Row>
      {error !== null && <ErrorText testID="guest-error">{error}</ErrorText>}
    </View>
  )
}

function AskLine({ ask }: { ask: Ask }) {
  const { busy, error, run } = useAction()
  return (
    <View testID="ask">
      <Text weight="medium">{t('Ждём ответа: {address}', { address: shortAddress(ask.address) })}</Text>
      <Text size="s" tone="muted" testID="ask-note">
        {askNote(ask)}
      </Text>
      <Row>
        <Button variant="soft" testID="ask-cancel" disabled={busy} onPress={() => run(() => cancelAsk(ask.address))}>
          {t('Убрать просьбу')}
        </Button>
      </Row>
      {error !== null && <ErrorText>{error}</ErrorText>}
    </View>
  )
}
