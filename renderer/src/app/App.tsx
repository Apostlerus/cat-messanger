import { useEffect, useState } from 'react'
import { MessengerPage } from '@/pages/messenger'
import { SetupPage } from '@/pages/setup'
import { fetchSetupState, type SetupState } from '@/entities/identity'
import { appInfo, type AppInfo } from '@/shared/api'
import { Pill, Wallpaper } from '@/shared/ui'
import s from './App.module.css'

// Сначала выясняем, есть ли на устройстве личность. Если нет, показываем первый запуск
export function App() {
  const [info, setInfo] = useState<AppInfo>({ name: '', version: '' })
  const [setup, setSetup] = useState<SetupState | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)

  useEffect(() => {
    appInfo().then((value) => {
      setInfo(value)
      document.title = 'Messenger: ' + value.name
    })
    fetchSetupState().then(setSetup, (err) => setFatal(err.message))
  }, [])

  if (setup === null) {
    return (
      <Wallpaper centered data-testid="starting">
        <Pill as="p" weight="normal" size={fatal === null ? 's' : 'm'} className={fatal === null ? undefined : s.fatal}>
          {fatal ?? 'Запуск…'}
        </Pill>
      </Wallpaper>
    )
  }
  if (setup.stage !== 'ready') return <SetupPage state={setup} onState={setSetup} />
  return <MessengerPage info={info} />
}
