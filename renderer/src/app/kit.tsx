// Точка входа витрины UI kit (renderer/kit.html, npm run kit). В сборку приложения не входит
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { applyTheme, currentTheme } from '@/shared/ui'
import { UiKitPage } from '@/pages/ui-kit'

applyTheme(currentTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UiKitPage />
  </StrictMode>
)
