import { type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context'
import { callStatus, useNow } from '@/widgets/call'
import { type GoingCall } from '@/entities/call'
import { chatTitle, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { declineOffer, joinTalk, useCall, type PhoneCall } from '~/entities/call'
import { useKot } from '~/entities/messenger'
import { Button, Icon, IconButton, Notice, Row, Text, useColors } from '~/shared/ui'
import { callTitle } from '../lib/title'

// Полоса звонка над экранами. Место под часами телефона занимает она, поэтому экраны под ней его уже не оставляют
export function CallTop({ children }: { children: ReactNode }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { state, present, open, setOpen } = useCall()
  const { chats } = useKot()
  const offer = state?.offer ?? null
  const chat = offer === null ? null : (chats.find(({ id }) => id === offer.chatId) ?? null)
  const bar = present && !open && state !== null ? <Going state={state} chats={chats} onOpen={() => setOpen(true)} /> : offer !== null && chat !== null ? <Offer chat={chat} offer={offer} /> : null
  return (
    <View style={s.fill}>
      {bar !== null && <View style={{ paddingTop: insets.top, backgroundColor: c.bg }}>{bar}</View>}
      <SafeAreaInsetsContext.Provider value={bar === null ? insets : { ...insets, top: 0 }}>
        <View style={s.fill}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  )
}

function Going({ state, chats, onOpen }: { state: PhoneCall; chats: ChatInfo[]; onOpen: () => void }) {
  const c = useColors()
  const now = useNow(state.since)
  return (
    <Pressable testID="call-bar" accessibilityRole="button" accessibilityLabel={t('Вернуться к звонку')} android_ripple={{ color: c.shadow }} onPress={onOpen}>
      <Notice tone="accent">
        <View style={s.going}>
          <Icon name="Phone" color={c.accent} size={20} />
          <Text weight="medium" tone="accent" numberOfLines={1} style={s.fill}>
            {callTitle(state, chats)}
          </Text>
          <Text size="s" tone="accent" testID="call-bar-status">
            {callStatus(state, now)}
          </Text>
        </View>
      </Notice>
    </Pressable>
  )
}

// Групповой звонок идёт без нас: звонили, пока Kot был закрыт, или связь пропала. Войти можно самому
function Offer({ chat, offer }: { chat: ChatInfo; offer: GoingCall }) {
  return (
    <Notice tone="accent" testID="call-offer">
      <Text weight="bold" numberOfLines={1}>
        {chatTitle(chat)}
      </Text>
      <Text size="s">{chat.group !== null ? t('Идёт звонок в группе, вас ждут') : t('Идёт групповой звонок, вас ждут')}</Text>
      <Row>
        <Button testID="call-offer-join" onPress={() => void joinTalk(offer)}>
          {t('Войти')}
        </Button>
        <IconButton name="Close" label={t('Закрыть')} testID="call-offer-close" onPress={() => void declineOffer()} />
      </Row>
    </Notice>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  going: { flexDirection: 'row', alignItems: 'center', gap: 10 }
})
