import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { chatPreview, chatTitle, chatWhen, isGroup, unreadLabel, type ChatInfo } from '@/entities/chat'
import { shortAddress } from '@/shared/lib'
import { EmojiText } from '~/shared/emoji'
import { Counter, Icon, Text, useColors } from '~/shared/ui'
import { ChatAvatar } from './ChatAvatar'

// Больше знаков в одну строку не поместится, а раскладывал бы Android весь текст
const LINE = 200

interface Props {
  chat: ChatInfo
  // У чата есть тёзка: рядом с именем дописывается адрес
  twin: boolean
  // «Не беспокоить»: число не выделяется
  quiet: boolean
  onPress: (chat: ChatInfo) => void
  onLongPress: (chat: ChatInfo) => void
}

// Чат в списке: кружок, название со временем, последнее сообщение и число непрочитанных. Чат, о котором просили
// не уведомлять, не выделяется, и число у него серое. «@» — в непрочитанном зовут самого человека
export const ChatRow = memo(function ChatRow({ chat, twin, quiet, onPress, onLongPress }: Props) {
  const c = useColors()
  const line = chatPreview(chat)
  const asked = chat.state === 'invited'
  const fresh = !quiet && chat.waits > 0
  return (
    <Pressable testID="chat-item" accessibilityRole="button" android_ripple={{ color: c.shadow }} onPress={() => onPress(chat)} onLongPress={() => onLongPress(chat)} style={s.row}>
      <ChatAvatar chat={chat} size={54} />
      <View style={s.body}>
        <View style={s.line}>
          {isGroup(chat) && <Icon name="Group" color={c.textMuted} size={18} />}
          <Text testID="chat-title" weight={fresh ? 'bold' : 'medium'} numberOfLines={1} style={s.grow}>
            {chatTitle(chat)}
            {chat.peer !== null && twin && <Text tone="muted"> · {shortAddress(chat.peer)}</Text>}
          </Text>
          <Text size="xs" tone="muted">
            {chatWhen(chat)}
          </Text>
        </View>
        <View style={s.line}>
          <Text size="s" tone={fresh ? 'normal' : 'muted'} numberOfLines={1} style={s.grow}>
            {line.author !== null && <Text size="s" tone="accent">{line.author + ': '}</Text>}
            <EmojiText text={line.text.slice(0, LINE).replace(/\s+/g, ' ')} />
          </Text>
          {asked ? (
            <Counter>1</Counter>
          ) : chat.unread > 0 ? (
            <>
              {chat.called > 0 && (
                <Counter testID="chat-called" quiet={quiet || chat.notify === 'none'}>
                  @
                </Counter>
              )}
              <Counter testID="chat-unread" quiet={quiet || chat.notify !== 'all'}>
                {unreadLabel(chat.unread)}
              </Counter>
            </>
          ) : (
            <>
              {chat.notify !== 'all' && <Icon name="BellOff" color={c.textMuted} size={16} />}
              {chat.pinned !== null && <Icon name="Pin" color={c.textMuted} size={16} />}
            </>
          )}
        </View>
      </View>
    </Pressable>
  )
})

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 8, minHeight: 74 },
  body: { flex: 1, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 24 },
  grow: { flex: 1 }
})
