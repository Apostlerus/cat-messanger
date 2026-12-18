import { setupRequest } from '@/shared/api'
import { type SetupState } from '../model/types'

// Есть ли на устройстве личность и на каком шаге первый запуск
export const fetchSetupState = () => setupRequest<SetupState>('state')

// Код-пароль раньше личности: там, где система ключи не хранит
export const setFirstPasscode = (passcode: string) => setupRequest<SetupState>('passcode', { passcode })

// Новая личность: новый адрес и ключ
export const createIdentity = () => setupRequest<SetupState>('create')

// Подключение к личности, которая уже есть на другом устройстве: начать, закончить ответом того устройства, отменить
export const startPairing = () => setupRequest<SetupState>('pair')
export const finishPairing = (response: string) => setupRequest<SetupState>('finish', { response })
export const cancelPairing = () => setupRequest<SetupState>('cancel')
