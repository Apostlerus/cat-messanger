// Набран ли код-пароль целиком: в нём столько же знаков, сколько в заданном. Тогда его проверяют сразу, без кнопки.
// length — сколько их должно быть; null — неизвестно, и проверка ждёт кнопки. Считаем так же, как electron/lock.js
export const isWhole = (passcode: string, length: number | null | undefined) => typeof length === 'number' && [...passcode.normalize('NFKC')].length === length
