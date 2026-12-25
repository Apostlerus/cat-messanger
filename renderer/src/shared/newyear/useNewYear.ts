import { useSyncExternalStore } from 'react'
import { newYear, watchNewYear } from './season'

// Идёт ли новогоднее оформление и что в нём включено
export const useNewYear = () => useSyncExternalStore(watchNewYear, newYear)
