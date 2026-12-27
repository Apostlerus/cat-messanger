import { useState } from 'react'
import { revokeDevice, type DeviceInfo } from '@/entities/device'
import { t } from '@/shared/lang'
import { formatDevices, useAction } from '@/shared/lib'

// Отзыв своего устройства: вопрос «точно?», что в нём отмечено и сам отзыв. Если через отзываемое подключены другие,
// человек отмечает среди них свои: остальные отзываются вместе с ним. Сами по себе они не отмечены: если устройство
// украли, вор мог подключить через него своё
export function useRevoke(device: DeviceInfo, connected: DeviceInfo[]) {
  const [asking, setAsking] = useState(false)
  const [own, setOwn] = useState<string[]>([])
  const { busy, error, run } = useAction()

  const keys = connected.map((other) => other.device)
  const others = keys.filter((key) => !own.includes(key))
  return {
    asking,
    busy,
    error,
    question: t('Отозвать «{name}»? Писать от вашего имени оно больше не сможет, а ключи всех чатов сменятся: новых сообщений оно не прочтёт. То, что на нём уже есть, на нём и останется. Вернуть его можно будет только новым подключением.', { name: device.name }),
    // Подключённые через отзываемое; пусто — спрашивать не о ком
    choice: connected.map((other) => ({
      key: other.device,
      name: other.name,
      own: own.includes(other.device),
      hint: t('ключ {key}{note}', { key: other.device.slice(0, 8), note: own.includes(other.device) ? t(' · моё, останется') : t(' · будет отозвано') })
    })),
    choiceNote: t('Через него подключены и другие устройства. Отметьте свои: неотмеченные будут отозваны вместе с ним. Если устройство украли, через него могли подключить чужое.'),
    label: others.length === 0 ? t('Отозвать') : t('Отозвать {devices}', { devices: formatDevices(others.length + 1) }),
    ask: () => {
      setOwn([])
      setAsking(true)
    },
    cancel: () => setAsking(false),
    mark: (key: string, mine: boolean) => setOwn((marked) => (mine ? [...marked, key] : marked.filter((other) => other !== key))),
    submit: () =>
      run(
        () =>
          revokeDevice(
            device.device,
            keys.filter((key) => own.includes(key)),
            others
          ),
        () => setAsking(false)
      )
  }
}
