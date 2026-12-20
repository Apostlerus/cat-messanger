import { type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useBack } from '~/shared/nav'
import { Page } from '~/shared/ui'

// Экран поверх чата. В переходы между экранами он не попадает: чат под ним ждёт ответа, а в том, что здесь набрано,
// бывает пароль
export function Cover({ title, onClose, children, testID }: { title: string; onClose: () => void; children: ReactNode; testID: string }) {
  useBack(true, onClose)
  return (
    <View style={StyleSheet.absoluteFill}>
      <Page title={title} onBack={onClose} testID={testID}>
        {children}
      </Page>
    </View>
  )
}
