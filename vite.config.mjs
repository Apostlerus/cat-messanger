// Сборка окна: renderer/src -> renderer/dist. Electron открывает dist/index.html с диска,
// поэтому пути в собранной странице относительные (base: './').
//
// Код окна разложен по слоям Feature-Sliced Design; срезы импортируют друг друга через «@/»
// (это renderer/src). Страница renderer/kit.html — витрина UI kit для разработки (npm run kit):
// в сборку приложения она не входит, собирается только index.html.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'renderer',
  base: './',
  plugins: [react()],
  resolve: {
    // @docs — документы проекта: окно берёт из docs/release-notes.md заметки о выпусках
    alias: {
      '@docs': fileURLToPath(new URL('./docs', import.meta.url)),
      '@': fileURLToPath(new URL('./renderer/src', import.meta.url))
    }
  },
  css: {
    modules: {
      // Имя класса читается глазами: файл, класс и короткий хвост, чтобы одноимённые файлы разных срезов не столкнулись
      generateScopedName: '[name]_[local]_[hash:base64:4]'
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  },
  logLevel: 'warn'
})
