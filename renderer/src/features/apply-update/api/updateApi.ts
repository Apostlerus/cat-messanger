import { updateRequest } from '@/shared/api'
import { type UpdateInfo } from '../model/types'

export const fetchUpdate = () => updateRequest<UpdateInfo>('state')

// Приложение закроется и откроется уже новой версией
export const restartToUpdate = () => updateRequest<null>('restart')
