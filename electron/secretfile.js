// Файлы, зашифрованные защищённым хранилищем системы (safeStorage; в Windows ключ бережёт DPAPI, в Linux — связка
// ключей: GNOME Keyring, KWallet). Прочесть такой файл можно только под той же учётной записью на этом же компьютере.
//
// В Linux связки ключей может и не быть. Electron об этом не предупреждает: говорит, что хранилище есть, и шифрует
// ключом, который одинаков у всех программ на Chromium. Видно это только по самому шифру: он начинается с «v10»
// (со связкой — «v11» и дальше; в Windows «v10» — обычный, настоящий). Открытый секрет в таком файле не лежит
// никогда: сначала человек задаёт код-пароль (electron/lock.js), и в файл идёт уже запертое им.
const { safeStorage } = require('electron')
const fs = require('fs')
const { t } = require('../core/lang')

const available = () => safeStorage.isAsyncEncryptionAvailable()

const isWeak = (data) => process.platform === 'linux' && data.subarray(0, 3).toString('latin1') === 'v10'

// Бережёт ли система ключ на самом деле. Спрашиваем делом: связка могла появиться или пропасть
const strong = async () => !isWeak(await safeStorage.encryptStringAsync('Kot'))

// sealed — текст уже заперт код-паролем: его можно записать и там, где связки ключей нет
async function write(file, text, { sealed = false } = {}) {
  const data = await safeStorage.encryptStringAsync(text)
  if (!sealed && isWeak(data)) throw new Error(t('В системе нет связки ключей: без код-пароля хранить ключ личности негде'))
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
  const data = fs.readFileSync(file)
  let opened
  try {
    opened = await safeStorage.decryptStringAsync(data)
  } catch (err) {
    // Файл зашифрован связкой, а её сейчас нет или её не открыли. Сам файл цел
    if (process.platform !== 'linux') throw err
    const text = t('Связка ключей системы не открылась, а ключ вашей личности зашифрован ею. Откройте связку паролем и запустите Kot ещё раз. Данные целы')
    throw Object.assign(new Error(text), { keyring: true })
  }
  // Система сменила свой ключ: файл пора перешифровать новым
  if (opened.shouldReEncrypt) await write(file, opened.result)
  return opened.result
}

module.exports = { available, strong, read, write }
