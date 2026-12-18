// Пробный запуск нового Electron, прежде чем поставить его на место прежнего (worker/shell.js).
// Открывает скрытое окно, загружает модули ядра Kot и выходит: код 0 — всё работает.
// Сеть не трогает, папка данных своя, временная.
const { app, BrowserWindow } = require('electron')
const path = require('path')

const value = (name) => (process.argv.find((arg) => arg.startsWith(name + '=')) || '').slice(name.length + 1)

// Без этого Electron показал бы человеку окно с ошибкой
process.on('uncaughtException', () => app.exit(3))
process.on('unhandledRejection', () => app.exit(3))

app.setPath('userData', value('--probe-data'))
app.whenReady().then(async () => {
  require(path.join(value('--probe-code'), 'core', 'messenger.js'))
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await win.loadURL('data:text/html,<title>Kot</title>')
  app.exit((await win.webContents.executeJavaScript('document.title')) === 'Kot' ? 0 : 4)
})
