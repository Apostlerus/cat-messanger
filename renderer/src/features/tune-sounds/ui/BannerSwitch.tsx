import { useEffect, useState } from 'react'
import { noticesRequest } from '@/shared/api'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ErrorText, SwitchItem } from '@/shared/ui'

// Уведомления системы о новых сообщениях. Выключатель помнит главный процесс, на этом устройстве (electron/notices.js)
export function BannerSwitch() {
  const [on, setOn] = useState<boolean | null>(null)
  const { busy, error, run } = useAction()
  useEffect(() => {
    void run(async () => setOn((await noticesRequest<{ on: boolean }>('state')).on))
    // Один раз, когда раздел открыли
  }, [])
  return (
    <>
      <SwitchItem
        label={t('Показывать уведомления о сообщениях')}
        hint={t('Всплывают в углу экрана, пока вы не смотрите в окно Kot. При «Не беспокоить» их нет, а под замком в них не видно, кто и что написал. О чём уведомлять в отдельном чате — правой кнопкой по нему в списке.')}
        checked={on !== false}
        disabled={busy || on === null}
        data-testid="banners-switch"
        onChange={(checked) => run(async () => setOn((await noticesRequest<{ on: boolean }>('set', { on: checked })).on))}
      />
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
    </>
  )
}
