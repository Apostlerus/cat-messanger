// Файлы, зашифрованные защищённым хранилищем системы (safeStorage; в Windows ключ бережёт DPAPI).
// Прочесть такой файл можно только под той же учётной записью на этом же компьютере.
const { safeStorage } = require('electron')
const fs = require('fs')

const available = () => safeStorage.isAsyncEncryptionAvailable()

async function write(file, text) {
  const data = await safeStorage.encryptStringAsync(text)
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

async function read(file) {
  const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(fs.readFileSync(file))
  // Система сменила свой ключ: файл пора перешифровать новым
  if (shouldReEncrypt) await write(file, result)
  return result
}

module.exports = { available, read, write }
