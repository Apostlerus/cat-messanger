import { useEffect, useState } from 'react'
import { Keyboard } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// Сколько места внизу экрана занимают кнопки Android. Пока открыта клавиатура — нисколько: она стоит поверх них, и
// KeyboardAvoidingView уже поднял всё над ней. Иначе между полем ввода и клавиатурой оставалась бы пустая полоса.
// always — считать их и тогда
export function useBottomInset(always = false) {
  const { bottom } = useSafeAreaInsets()
  const [open, setOpen] = useState(() => Keyboard.isVisible())
  useEffect(() => {
    const events = [Keyboard.addListener('keyboardDidShow', () => setOpen(true)), Keyboard.addListener('keyboardDidHide', () => setOpen(false))]
    return () => events.forEach((one) => one.remove())
  }, [])
  return open && !always ? 0 : bottom
}
