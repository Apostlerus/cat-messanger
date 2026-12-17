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
    emptyOutDir: true,
    // Порог 500 КБ — для сайтов, которые качают код по сети при каждом открытии. Kot читает окно с диска,
    // и один файл в 0,5–1 МБ ему не мешает. Предупреждение остаётся, если код вырастет больше 1,5 МБ
    chunkSizeWarningLimit: 1500
  },
  logLevel: 'warn'
})
