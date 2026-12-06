// Те же проверки ядра, но внутри Bare — в той среде, где ядро работает в приложении.
// Процесс Bare запускается так же, как его запускает приложение: через bare-sidecar.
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
