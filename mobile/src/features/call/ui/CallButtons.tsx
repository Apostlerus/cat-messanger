import { useState } from 'react'
import { canCallIn, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { joinTalk, roomTalk, startTalk, useCall } from '~/entities/call'
import { IconButton } from '~/shared/ui'
import { RoomCallSheet } from './RoomCallSheet'

interface Props {
  chat: ChatInfo
  // Само устройство отозвано
  revoked: boolean
  onError: (text: string) => void
}

// Позвонить из шапки чата: голосом или с видео. В группе: если звонок в ней уже идёт, входим в него, иначе выбираем,
// кого позвать; камеру там включают в разговоре
export function CallButtons({ chat, revoked, onError }: Props) {
  const { state, calling } = useCall()
  const [choosing, setChoosing] = useState(false)
  if (!canCallIn(chat, revoked, calling)) return null
  const fail = (err: Error) => onError(err.message)
  if (chat.group === null) {
    return (
      <>
        <IconButton name="Phone" size={44} label={t('Позвонить')} testID="call-button" onPress={() => void startTalk(chat.id, false).catch(fail)} />
        <IconButton name="Camera" size={44} label={t('Позвонить с видео')} testID="video-call-button" onPress={() => void startTalk(chat.id, true).catch(fail)} />
      </>
    )
  }
  const going = state?.going.find(({ chatId }) => chatId === chat.id)
  return (
    <>
      <IconButton name="Phone" size={44} label={t('Позвонить')} testID="call-button" onPress={() => (going === undefined ? setChoosing(true) : void joinTalk(going).catch(fail))} />
      {choosing && <RoomCallSheet chat={chat} present={[]} adding={false} onCall={(people) => roomTalk(chat.id, people)} onClose={() => setChoosing(false)} />}
    </>
  )
}
