import { useEffect, useState } from 'react'
import { LockPage } from '@/pages/lock'
import { MessengerPage } from '@/pages/messenger'
import { SetupPage } from '@/pages/setup'
import { fetchSetupState, type SetupState } from '@/entities/identity'
import { appInfo, type AppInfo } from '@/shared/api'
import { t } from '@/shared/lang'
import { Middle, Pill, Wallpaper } from '@/shared/ui'
import s from './App.module.css'

// Сначала выясняем, есть ли на устройстве личность и не под замком ли она. Личности нет — показываем первый запуск
export function App() {
  const [info, setInfo] = useState<AppInfo>({ name: '', version: '' })
  const [setup, setSetup] = useState<SetupState | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)

  useEffect(() => {
    appInfo().then((value) => {
      setInfo(value)
      document.title = 'Kot: ' + value.name
    })
    fetchSetupState().then(setSetup, (err) => setFatal(err.message))
  }, [])

  if (setup === null) {
    return (
      <Wallpaper page data-testid="starting">
        <Middle>
          <Pill as="p" weight="normal" size={fatal === null ? 's' : 'm'} className={fatal === null ? undefined : s.fatal}>
            {fatal ?? t('Запуск…')}
          </Pill>
        </Middle>
      </Wallpaper>
    )
  }
  if (setup.stage === 'locked') return <LockPage state={setup} onState={setSetup} />
  if (setup.stage !== 'ready') return <SetupPage state={setup} onState={setSetup} />
  return <MessengerPage info={info} />
}
