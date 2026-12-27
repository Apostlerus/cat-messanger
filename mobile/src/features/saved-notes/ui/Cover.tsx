import { type ReactNode } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import { useBack } from '~/shared/nav'
import { Page } from '~/shared/ui'

// То, что закрыто экраном целиком, не рисуется. Его всё равно не видно, а Android 10 рисовал часть верхнего экрана под
// нижним: пропадали шапка и первая надпись
export const COVERED: ViewStyle = { opacity: 0 }

interface Props {
  title: string
  // Поверх этого экрана открыт ещё один
  covered?: boolean
  onClose: () => void
  children: ReactNode
  testID: string
}

// Экран поверх чата. В переходы между экранами он не попадает: чат под ним ждёт ответа, а в том, что здесь набрано,
// бывает пароль
export function Cover({ title, covered = false, onClose, children, testID }: Props) {
  useBack(true, onClose)
  return (
    <View style={[StyleSheet.absoluteFill, covered && COVERED]} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
      <Page title={title} onBack={onClose} testID={testID}>
        {children}
      </Page>
    </View>
  )
}
