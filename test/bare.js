// Те же проверки ядра, но внутри Bare. С версии 0.8.1 ядро в приложении работает в Node внутри Electron
// (его проверяет npm run check:electron), а не в Bare. Эта проверка держит ядро совместимым с Bare:
// Bare — среда Holepunch для телефонов (Bare Kit), и туда ядро должно переезжать без переделки.
// Процесс Bare запускается через bare-sidecar, как его запускало приложение до 0.8.1.
//
// Запуск: npm run check:bare
// Выборочно: npm run check:bare -- devices
require('../core/guard')
const path = require('path')
const Sidecar = require('bare-sidecar')

const args = process.argv.slice(2)
const sidecar = new Sidecar(path.join(__dirname, 'all.js'), args, { stdio: 'inherit' })

sidecar.on('exit', (code) => process.exit(code === null ? 1 : code))
sidecar.on('error', (err) => {
  console.error('Процесс Bare не запустился:', err.message)
  process.exit(2)
})
sidecar.resume()
