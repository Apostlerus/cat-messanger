// Файлы, зашифрованные хранилищем ключей Android (Android Keystore). Ключ лежит в защищённой части телефона,
// достать его оттуда нельзя никому, даже самому Kot: шифрует и расшифровывает приложение Android
// (mobile/modules/kot-core), сюда приходит готовое. Прочесть такой файл можно только в Kot и только на этом телефоне.
//
// На компьютере то же делает electron/secretfile.js.
const fs = require('fs')
const b4a = require('b4a')

// ask — просьба к приложению Android: seal — зашифровать текст, open — расшифровать. Шифр идёт строкой base64
function createStore(ask) {
  async function write(file, text) {
    const data = b4a.from(await ask('seal', { text }), 'base64')
    // Сначала во временный файл, и только когда он целиком на диске — на место прежнего: если запись
    // оборвётся, испорченного секрета не останется. Вместе с ним пропали бы все данные: они зашифрованы им
    const tmp = file + '.tmp'
    const fd = fs.openSync(tmp, 'w')
    try {
      fs.writeSync(fd, data)
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(tmp, file)
  }

  const read = (file) => ask('open', { data: b4a.toString(fs.readFileSync(file), 'base64') })

  // Хранилище ключей есть в каждом телефоне: связка, которой может не быть, бывает только в Linux
  const strong = async () => true

  return { read, write, strong }
}

module.exports = { createStore }
