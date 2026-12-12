import { lockRequest } from '@/shared/api'
import { type LockSettings, type SetupState } from '../model/types'

// Задан ли код-пароль и когда приложение блокируется само
export const fetchLock = () => lockRequest<LockSettings>('state')

// Задать код, сменить, убрать. Для двух последних нужен нынешний
export const setPasscode = (passcode: string) => lockRequest<LockSettings>('set', { passcode })
export const changePasscode = (current: string, passcode: string) => lockRequest<LockSettings>('change', { current, passcode })
export const removePasscode = (current: string) => lockRequest<LockSettings>('remove', { current })

export const setAutoLock = (autoLock: number) => lockRequest<LockSettings>('autolock', { autoLock })

// Заблокировать сейчас. Главный процесс при этом загружает страницу заново
export const lockNow = () => lockRequest<LockSettings>('lock')

// С экрана блокировки: открыть кодом или, если код забыт, стереть с устройства личность и переписку
export const unlock = (passcode: string) => lockRequest<SetupState>('unlock', { passcode })
export const eraseDevice = () => lockRequest<SetupState>('erase')
