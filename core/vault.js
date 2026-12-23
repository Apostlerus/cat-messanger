// Шифрование папки ядра.
//
// Ключ один, он выведен из зерна ключа устройства (core/identity.js), поэтому лежит там же, где секрет
// личности: в защищённом хранилище системы и, если человек его задал, под код-паролем. На диске ключа нет.
//
// Шифруются значения записей RocksDB: и журналы (Corestore), и хранилище устройства (core/localdb.js).
// Модули Holepunch об этом не знают: RocksDB пропускает каждое значение через подставленную кодировку.
// Имена записей остаются открытыми: по ним RocksDB держит порядок. В них нет ни текста, ни имён людей: номера,
// случайные имена чатов, хэши и открытые ключи личностей собеседников (people/<личность> в core/profiles.js). Кто
// знает адрес человека, тот по папке поймёт, переписывались ли с ним с этого устройства. Видно и то, сколько записей,
// какого они размера и когда менялись.
//
// В папке storage:
//   sealed/key.json   проверка ключа: чужой ключ распознаётся сразу, до открытия хранилищ
//   sealed/cores/     журналы
//   sealed/local/     хранилище устройства
//
// До 12.12.2026 журналы и хранилище лежали открыто, прямо в storage. Такие данные шифруются при первом
// запуске: см. moveOpenData.
const path = require('path')
const fs = require('fs')
const CorestoreStorage = require('hypercore-storage')
const sodium = require('sodium-universal')
const b4a = require('b4a')
const LocalDB = require('./localdb')
const { t } = require('./lang')

const VERSION = 1
const CHECK_TEXT = b4a.from('kot/storage/check')
const NONCE = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES
const EXTRA = NONCE + sodium.crypto_aead_xchacha20poly1305_ietf_ABYTES

const FOLDERS = ['cores', 'local']
// Метка «открытые данные уже перенесены, их осталось стереть»
const LEFTOVER = 'open-data-left'
// Сколько копировать за одну запись в хранилище
const COPY_BYTES = 4 * 1024 * 1024
const COPY_COUNT = 1024

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Кодировка значений для RocksDB: случайное начало (24 байта), шифр, отпечаток (16 байт)
function sealedValues(key) {
  const bytes = (value) => (value === null ? b4a.alloc(0) : typeof value === 'string' ? b4a.from(value) : value)
  return {
    preencode(state, value) {
      state.end += EXTRA + bytes(value).byteLength
    },
    encode(state, value) {
      const plain = bytes(value)
      const end = state.start + EXTRA + plain.byteLength
      const nonce = state.buffer.subarray(state.start, state.start + NONCE)
      sodium.randombytes_buf(nonce)
      sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(state.buffer.subarray(state.start + NONCE, end), plain, null, null, nonce, key)
      state.start = end
    },
    decode(state) {
      const nonce = state.buffer.subarray(state.start, state.start + NONCE)
      const cipher = state.buffer.subarray(state.start + NONCE, state.end)
      const plain = b4a.allocUnsafeSlow(state.end - state.start - EXTRA)
      sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(plain, null, cipher, null, nonce, key)
      state.start = state.end
      return plain
    }
  }
}

// ------------------------------------------------------------------ проверка ключа

// Без неё чужой ключ обнаружился бы при первом чтении, внутри RocksDB, и уронил бы процесс
function writeCheck(dir, key) {
  const values = sealedValues(key)
  const state = { start: 0, end: 0, buffer: null }
  values.preencode(state, CHECK_TEXT)
  state.buffer = b4a.alloc(state.end)
  values.encode(state, CHECK_TEXT)
  fs.writeFileSync(path.join(dir, 'key.json'), JSON.stringify({ version: VERSION, check: b4a.toString(state.buffer, 'hex') }))
}

function verifyCheck(dir, key) {
  let data = null
  try {
    data = JSON.parse(b4a.toString(fs.readFileSync(path.join(dir, 'key.json'))))
  } catch {}
  if (data === null || typeof data.check !== 'string') throw new Error(t('Данные на этом устройстве повреждены: нет проверки ключа'))
  if (data.version !== VERSION) throw new Error(t('Данные записаны более новой версией приложения: обновите его'))
  const buffer = b4a.from(data.check, 'hex')
  let same = false
  try {
    same = b4a.equals(sealedValues(key).decode({ start: 0, end: buffer.byteLength, buffer }), CHECK_TEXT)
  } catch {}
  if (!same) throw new Error(t('Данные на этом устройстве зашифрованы ключом другой личности'))
}

// ------------------------------------------------------------------ файлы

// Под Windows папку на мгновение может держать антивирус: пробуем несколько раз
async function patiently(action) {
  for (let i = 0; ; i++) {
    try {
      return action()
    } catch (err) {
      if (i === 20 || !['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(err.code)) throw err
      await sleep(100)
    }
  }
}

const remove = (target) => patiently(() => fs.rmSync(target, { recursive: true, force: true }))

// Перед удалением файлы забиваются нулями: после простого удаления их содержимое достала бы любая
// программа восстановления. На SSD накопитель может хранить прежние копии сам, до них отсюда не добраться
function fillWithZeros(target) {
  const zeros = b4a.alloc(1024 * 1024)
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name)
    if (entry.isDirectory()) {
      fillWithZeros(full)
      continue
    }
    const size = fs.statSync(full).size
    const fd = fs.openSync(full, 'r+')
    try {
      for (let at = 0; at < size; at += zeros.byteLength) fs.writeSync(fd, zeros, 0, Math.min(zeros.byteLength, size - at), at)
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
  }
}

// ------------------------------------------------------------------ перенос открытых данных

async function copyAll(from, to) {
  let batch = null
  let bytes = 0
  let count = 0
  for await (const { key, value } of from.iterator({})) {
    if (batch === null) batch = to.write({ autoDestroy: true })
    batch.tryPut(key, value)
    bytes += key.byteLength + value.byteLength
    if (++count < COPY_COUNT && bytes < COPY_BYTES) continue
    await batch.flush()
    batch = null
    bytes = count = 0
  }
  if (batch !== null) await batch.flush()
  // Дождаться диска: сразу после переноса открытые данные будут стёрты
  await to.flush()
}

// Одинаковы ли два хранилища: те же записи с теми же значениями
async function same(a, b) {
  const right = b.iterator({})[Symbol.asyncIterator]()
  for await (const { key, value } of a.iterator({})) {
    const other = await right.next()
    if (other.done || !b4a.equals(other.value.key, key) || !b4a.equals(other.value.value, value)) {
      if (!other.done) await right.return()
      return false
    }
  }
  return (await right.next()).done === true
}

// Открывает папку как есть, не разбирая содержимого: для копирования нужны только записи
async function openRaw(name, dir, encoding) {
  const owner = name === 'cores' ? new CorestoreStorage(dir, { valueEncoding: encoding }) : new LocalDB(dir, encoding)
  try {
    await owner.db.ready()
  } catch (err) {
    await owner.close().catch(() => {})
    throw err
  }
  return owner
}

// Открытые данные копируются в новую папку уже зашифрованными, копия сверяется с ними целиком.
// Прежние данные при этом не меняются: если перенос оборвётся, следующий запуск начнёт его сначала
async function moveOpenData(storage, target, encoding) {
  let moved = false
  for (const name of FOLDERS) {
    const source = path.join(storage, name)
    if (!fs.existsSync(source)) continue
    moved = true
    const from = await openRaw(name, source, null)
    try {
      let to = await openRaw(name, path.join(target, name), encoding)
      try {
        await copyAll(from.db, to.db)
      } finally {
        await to.close()
      }
      // Сверяется то, что прочитано с диска заново
      to = await openRaw(name, path.join(target, name), encoding)
      try {
        if (!(await same(from.db, to.db))) throw new Error(t('Не удалось зашифровать данные: копия не сошлась с ними. Прежние данные целы'))
      } finally {
        await to.close()
      }
    } finally {
      await from.close()
    }
  }
  return moved
}

// ------------------------------------------------------------------ открытие

// Готовит папку ядра и возвращает её хранилища: cores — для Corestore, local — LocalDB.
// Новая папка собирается рядом и получает своё имя одним переименованием: половины папки не бывает.
// onwarning — что-то пошло не так, но работать можно
async function openVault(storage, key, { onwarning = () => {} } = {}) {
  const encoding = sealedValues(key)
  const dir = path.join(storage, 'sealed')
  const draft = path.join(storage, 'sealed.new')

  fs.mkdirSync(storage, { recursive: true })
  if (!fs.existsSync(dir)) {
    await remove(draft)
    fs.mkdirSync(draft)
    writeCheck(draft, key)
    if (await moveOpenData(storage, draft, encoding)) fs.writeFileSync(path.join(draft, LEFTOVER), '')
    await patiently(() => fs.renameSync(draft, dir))
  }
  verifyCheck(dir, key)

  // Прежние открытые данные стираются только после переноса. Не вышло — в следующий запуск
  if (fs.existsSync(path.join(dir, LEFTOVER))) {
    try {
      for (const name of FOLDERS) {
        const open = path.join(storage, name)
        if (!fs.existsSync(open)) continue
        fillWithZeros(open)
        await remove(open)
      }
      await remove(path.join(dir, LEFTOVER))
    } catch (err) {
      onwarning('прежние незашифрованные данные стереть не удалось, попробуем при следующем запуске: ' + err.message)
    }
  }

  return {
    cores: new CorestoreStorage(path.join(dir, 'cores'), { valueEncoding: encoding }),
    local: new LocalDB(path.join(dir, 'local'), encoding)
  }
}

module.exports = { openVault, sealedValues }
