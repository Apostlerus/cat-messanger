import { qrModules } from '@/shared/qr'

// Клетки кода строками из 0 и 1: так картинку с кодом рисует Kotlin (Qr.kt)
export const qrRows = (text: string) => qrModules(text).map((row) => row.map((dark) => (dark ? '1' : '0')).join(''))
