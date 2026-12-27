import { useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// Сколько места по ширине на самом деле. Когда телефон лежит, кнопки Android и вырез под камеру стоят сбоку, и страница
// с панелью снизу туда не заходят (Sides, Sheet): сетка, посчитанная по всему окну, потеряла бы крайний столбец
export function useFreeWidth() {
  const { width } = useWindowDimensions()
  const { left, right } = useSafeAreaInsets()
  return width - left - right
}
