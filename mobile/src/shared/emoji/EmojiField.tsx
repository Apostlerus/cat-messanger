import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
import { StyleSheet, TextInput, type TextInputInstance, type TextInputProps } from 'react-native'
import { FieldView, type FieldHandle, type Offered } from '~/shared/native'

export interface EmojiFieldHandle {
  // Курсор — в поле, и клавиатура открыта
  focus: () => void
  // Вставить на место курсора. spaced — отделить пробелами: иначе код «:)» не узнается
  insert: (piece: string, spaced?: boolean) => void
  // Поставить кусок на место [start, end) значения; курсор — за ним
  replace: (start: number, end: number, piece: string) => void
  // Стереть перед курсором знак или картинку целиком
  erase: () => void
  // Убрать клавиатуру, оставив курсор в поле
  hideKeyboard: () => void
}

interface Props extends Omit<TextInputProps, 'value' | 'defaultValue' | 'onChangeText'> {
  ref?: Ref<EmojiFieldHandle>
  value: string
  onChangeText: (text: string) => void
  // В поле вставили картинки: из буфера обмена, гифкой с клавиатуры или перетащили. Это ярлыки, как у выбранных в галерее
  onPictures: (given: Offered) => void
  // Вставить не вышло: почему, словами для человека
  onFail: (text: string) => void
}

// Поле ввода, в котором эмодзи и коды вроде «:)» сразу картинки, как на компьютере. Значение — по-прежнему текст.
// Картинки ставит FieldView.kt: она следит за каждой правкой. Поэтому текст в поле меняют только через неё, а не
// свойством value у TextInput: его React Native кладёт в поле мимо наблюдателей. Место в ряду поле занимает всё
export function EmojiField({ ref, value, onChangeText, onPictures, onFail, ...rest }: Props) {
  const box = useRef<FieldHandle>(null)
  const input = useRef<TextInputInstance>(null)
  const first = useRef(value).current
  // Что в поле сейчас. Значение стало другим не от набора: сообщение взяли править, отправленное ушло
  const shown = useRef(value)
  const put = (text: string) => void box.current?.setText(text)
  useLayoutEffect(() => {
    if (value === shown.current) return
    shown.current = value
    put(value)
  }, [value])
  useImperativeHandle(ref, () => ({
    focus: () => (input.current?.isFocused() === true ? void box.current?.showKeyboard() : input.current?.focus()),
    insert: (piece, spaced = false) => void box.current?.insert(piece, spaced),
    replace: (start, end, piece) => void box.current?.replace(start, end, piece),
    erase: () => void box.current?.erase(),
    hideKeyboard: () => void box.current?.hideKeyboard()
  }))
  return (
    <FieldView
      ref={box}
      style={s.box}
      onPictures={({ nativeEvent }) => onPictures(JSON.parse(nativeEvent.given) as Offered)}
      onFail={({ nativeEvent }) => onFail(nativeEvent.text)}
      // Значение сменилось, пока Android ещё строил поле: так бывает, когда текстом поделились и чат только открывается
      onReady={({ nativeEvent }) => nativeEvent.text !== shown.current && put(shown.current)}
    >
      <TextInput
        ref={input}
        defaultValue={first}
        onChangeText={(text) => {
          shown.current = text
          onChangeText(text)
        }}
        {...rest}
      />
    </FieldView>
  )
}

const s = StyleSheet.create({
  box: { flex: 1 }
})
