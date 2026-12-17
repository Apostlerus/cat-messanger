import { useCallback, useEffect, useState } from 'react'
import { fetchChats, type ChatInfo } from '@/entities/chat'
import { fetchDevices, type DeviceList } from '@/entities/device'
import { fetchPeers, fetchProfile, type Profile } from '@/entities/viewer'
import { onCoreEvent, reportUnread } from '@/shared/api'

// Всё, что окно знает о мессенджере в целом: кто я, мои чаты, мои устройства, сколько устройств на связи.
// Держит это одно место — страница: оно же решает, когда что перечитать. Сущности состояния не держат
export function useMessenger() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [chats, setChats] = useState<ChatInfo[]>([])
  const [devices, setDevices] = useState<DeviceList | null>(null)
  const [peers, setPeers] = useState(0)
  // Отказ, после которого окно не может работать как следует: показывается полосой над чатом
  const [fatal, setFatal] = useState<string | null>(null)

  const reloadChats = useCallback(async () => {
    try {
      setChats(await fetchChats())
    } catch (err) {
      setFatal((err as Error).message)
    }
  }, [])

  // Сколько всего непрочитанного: по этому числу главный процесс ставит точку на мануле в трее
  useEffect(() => reportUnread(chats.reduce((sum, chat) => sum + chat.unread, 0)), [chats])

  // Список устройств и профиль меняются вместе: своё имя, имя устройства, отзыв. Аватарку и состояние
  // ядро сообщает отдельно (profile), но перечитать их проще так же
  const reloadDevices = useCallback(async () => {
    try {
      const [nextProfile, nextDevices] = await Promise.all([fetchProfile(), fetchDevices()])
      setProfile(nextProfile)
      setDevices(nextDevices)
    } catch (err) {
      setFatal((err as Error).message)
    }
  }, [])

  useEffect(() => {
    // Подписка раньше первого чтения: изменение между ними не потеряется
    const off = onCoreEvent((message) => {
      if (message.event === 'chats') reloadChats()
      else if (message.event === 'devices' || message.event === 'profile') reloadDevices()
      else if (message.event === 'peers') setPeers(message.data.count)
      else if (message.event === 'fatal') setFatal(message.data.text)
    })
    fetchPeers().then(
      (value) => setPeers(value.count),
      () => {}
    )
    reloadChats()
    reloadDevices()
    return off
  }, [reloadChats, reloadDevices])

  return { profile, chats, devices, peers, fatal, reloadChats }
}
