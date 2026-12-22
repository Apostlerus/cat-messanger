import { useCallback, useEffect, useState } from 'react'
import { fetchChats, fetchTabs, type ChatInfo, type TabLayout } from '@/entities/chat'
import { fetchDevices, type DeviceList } from '@/entities/device'
import { fetchPeers, fetchProfile, type Profile } from '@/entities/viewer'
import { onCoreEvent, reportUnread } from '@/shared/api'

// Всё, что окно знает о мессенджере в целом: кто я, мои чаты, мои устройства, сколько устройств на связи.
// Держит это одно место — страница: оно же решает, когда что перечитать. Сущности состояния не держат
export function useMessenger() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [chats, setChats] = useState<ChatInfo[]>([])
  // Свои вкладки над списком: ядро сообщает о них тем же событием chats
  const [tabs, setTabs] = useState<TabLayout | null>(null)
  const [devices, setDevices] = useState<DeviceList | null>(null)
  const [peers, setPeers] = useState(0)
  // Отказ, после которого окно не может работать как следует: показывается полосой над чатом
  const [fatal, setFatal] = useState<string | null>(null)

  const reloadChats = useCallback(async () => {
    try {
      const [nextChats, nextTabs] = await Promise.all([fetchChats(), fetchTabs()])
      setChats(nextChats)
      setTabs(nextTabs)
    } catch (err) {
      setFatal((err as Error).message)
    }
  }, [])

  // Сколько всего непрочитанного: это число главный процесс ставит в кружок на мануле в трее.
  // Чат без уведомлений в счёт не идёт, а там, где уведомляют «только когда зовут», считаются только такие сообщения.
  // При «Не беспокоить» кружок серый
  const quiet = profile !== null && profile.state === 'dnd'
  useEffect(() => reportUnread(chats.reduce((sum, chat) => sum + (chat.state === 'invited' ? 0 : chat.waits), 0), quiet), [chats, quiet])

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

  return { profile, chats, tabs, devices, peers, fatal, reloadChats }
}
