// Точка входа окна. Связь с ядром ставится первой: код, общий с компьютером, ищет её сразу при загрузке
import '~/shared/native'
import { registerRootComponent } from 'expo'
import { App } from '~/app/App'
import { startNewYear } from '~/features/new-year'

startNewYear()
registerRootComponent(App)
