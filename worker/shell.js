// Новый Electron, который принесло обновление (core/updates.js): разжать его файлы и попробовать, работает ли он
// на этом компьютере. Здесь то, чего нет в Bare: сжатие и запуск программ.
const { spawn } = require('child_process')
const { pipeline } = require('stream')
const zlib = require('zlib')
const path = require('path')
const fs = require('fs')
const os = require('os')

// Столько ждём пробного запуска. Обычно он занимает секунду, но новый файл в 250 МБ сначала прочтёт антивирус
const PROBE_TIME = 90 * 1000

// Перебор сжатых блоков — в перебор разжатых кусков
function unpack(blocks) {
  const out = zlib.createBrotliDecompress()
  pipeline(blocks, out, () => {})
  return out
}

// Запускает собранный в папке dir Electron со скрытым окном (electron/probe.js) и отвечает, удалось ли.
// root — папка resources, где лежит код Kot: проба загружает его модули. Данных Kot она не трогает
function createProbe(root) {
  return async (dir) => {
    const app = path.join(dir, 'resources', 'app')
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kot-probe-'))
    // Вместе с новым Electron встанет и новый код, если он есть
    const code = ['kot.next', 'kot'].map((name) => path.join(root, name)).find((folder) => fs.existsSync(path.join(folder, 'package.json')))
    try {
      fs.mkdirSync(app, { recursive: true })
      fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'kot-probe', main: 'main.js' }))
      fs.copyFileSync(path.join(__dirname, '..', 'electron', 'probe.js'), path.join(app, 'main.js'))
      return await run(path.join(dir, path.basename(process.execPath)), ['--probe-code=' + code, '--probe-data=' + data])
    } catch {
      return false
    } finally {
      const remove = (folder) => fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }).catch(() => {})
      await Promise.all([remove(path.join(dir, 'resources')), remove(data)])
    }
  }
}

function run(exe, args) {
  return new Promise((resolve) => {
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    const child = spawn(exe, args, { stdio: 'ignore', windowsHide: true, env })
    const timer = setTimeout(() => child.kill(), PROBE_TIME)
    const done = (ok) => {
      clearTimeout(timer)
      resolve(ok)
    }
    child.on('error', () => done(false))
    child.on('exit', (code) => done(code === 0))
  })
}

module.exports = { unpack, createProbe }
