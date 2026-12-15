// Запускает скрипт в Node, встроенном в Electron: в той среде, где ядро работает в приложении
// (worker/main.js запускается в utilityProcess Electron).
//
//   node scripts/electronnode.js <скрипт> [аргументы]
//   npm run check:electron              все проверки ядра
//   npm run check:electron -- devices   выборочно
//
// Electron запускается как обычный Node (переменная ELECTRON_RUN_AS_NODE): окна нет, Node и V8 те же,
// что у ядра в приложении. Отличие от Node 22 (npm run check) — другая версия Node и включённая в Electron
// «песочница памяти» V8: в ней нельзя отдавать JavaScript память, выделенную модулем на C++ в обход V8.
const { spawnSync } = require('child_process')

const electron = require('electron') // из Node это путь к electron.exe

const [script, ...rest] = process.argv.slice(2)
if (!script) {
  console.error('Какой скрипт запустить? Пример: node scripts/electronnode.js test/all.js')
  process.exit(3)
}

const result = spawnSync(electron, [script, ...rest], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
process.exit(result.status === null ? 1 : result.status)
