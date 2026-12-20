// С какой скоростью слушают голосовые: нажатие на скорость переходит к следующей
export const SPEEDS = [1, 1.5, 2]
export const speedText = (value: number) => String(value).replace('.', ',') + '×'
