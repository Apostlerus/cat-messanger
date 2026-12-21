import { updateRequest } from '@/shared/api'
import { type UpdateInfo } from '../model/types'

export const fetchUpdate = () => updateRequest<UpdateInfo>('state')

// Приложение закроется и откроется уже новой версией. На телефоне её ставит Android, а открывает потом человек
export const restartToUpdate = () => updateRequest<null>('restart')

// Пропустить готовую версию: при запуске она не встанет, и о ней не напоминают
export const skipUpdate = () => updateRequest<UpdateInfo>('skip')

// Всё-таки поставить пропущенную
export const unskipUpdate = () => updateRequest<UpdateInfo>('unskip')

// Посмотреть, нет ли новой версии, прямо сейчас
export const checkUpdate = () => updateRequest<UpdateInfo>('check')

// Телефон: скачать, не дожидаясь Wi-Fi
export const downloadUpdate = () => updateRequest<UpdateInfo>('fetch')

// Телефон: открыть настройки Android, где Kot разрешают ставить приложения
export const allowUpdate = () => updateRequest<UpdateInfo>('allow')
