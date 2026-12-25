// Точка входа окна приложения.
//
// UI kit подключается первым: вместе с ним приходят токены оформления и основа страницы,
// а стили срезов встают в собранной странице после них и потому могут их дополнять
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startNewYear } from '@/features/new-year'
import { applyTheme, applyWallpaper, currentTheme } from '@/shared/ui'
import { App } from './App'

// Тема ставится до первой отрисовки, иначе окно мигнёт чужими цветами
applyTheme(currentTheme())
applyWallpaper()
startNewYear()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
