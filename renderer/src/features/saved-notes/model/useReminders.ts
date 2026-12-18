import { useEffect, useState } from 'react'
import { fetchReminders, type DueReminder } from '@/entities/message'
import { onCoreEvent } from '@/shared/api'

// Сработавшие напоминания, раньше наступившие первыми. Считает их ядро (core/reminders.js): окно только показывает
export function useReminders(): DueReminder[] {
  const [due, setDue] = useState<DueReminder[]>([])
  useEffect(() => {
    // Подписка раньше первого чтения: то, что сработает между ними, не потеряется
    let told = false
    const off = onCoreEvent((message) => {
      if (message.event !== 'reminders') return
      told = true
      setDue(message.data.due)
    })
    fetchReminders().then(
      (state) => {
        if (!told) setDue(state.due)
      },
      () => {}
    )
    return off
  }, [])
  return due
}
