// Рисунки стикеров и реакций. Списки (files.ts) пишет scripts/phoneart.js, берёт их общий с компьютером код
// (renderer/src/entities/message/config/files.native.ts)
import { type ImageSourcePropType } from 'react-native'

// Где у компьютера адрес рисунка, у телефона номер картинки в приложении: для <Image> его называют так
export const art = (url: string) => url as unknown as ImageSourcePropType
