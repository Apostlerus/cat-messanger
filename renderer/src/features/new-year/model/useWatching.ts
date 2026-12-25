import { useSyncExternalStore } from 'react'
import { isWatching, onWatching } from '@/shared/lib'

// Смотрит ли человек в окно Kot
export const useWatching = () => useSyncExternalStore(onWatching, isWatching)
