// Код-пароль: второй замок на секрете личности, поверх защищённого хранилища системы.
//
// Секрет шифруется ключом, который посчитан из кода. Счёт намеренно тяжёлый (Argon2id, 256 МБ памяти,
// около половины секунды): подбирать код перебором дорого. Сам код и его отпечаток нигде не хранятся,
// верен ли он, видно по тому, открылся ли секрет. Восстановить забытый код нельзя.
//
// Запечатанный секрет — строка JSON. Хранит её, как и открытый секрет, тот, кто запустил ядро.
const sodium = require('sodium-universal')
const b4a = require('b4a')
const { t } = require('./lang')

const VERSION = 1
const MIN_PASSCODE = 4
const MAX_PASSCODE = 128

const OPS = 6
const MEMORY = 256 * 1024 * 1024
// Больше этого при открытии не считаем: испорченный файл не должен занять всю память
const MAX_OPS = 20
const MAX_MEMORY = 1024 * 1024 * 1024

const NONCE = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES
const TAG = sodium.crypto_aead_xchacha20poly1305_ietf_ABYTES
const HEX = /^([0-9a-f]{2})+$/

const hex = (buf) => b4a.toString(buf, 'hex')

// Одни и те же буквы можно набрать разными байтами (ё одним знаком или двумя): приводим к одному виду
const clean = (passcode) => String(passcode).normalize('NFKC')

async function stretch(passcode, { salt, ops, memory }) {
  const key = b4a.alloc(sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES)
  await sodium.crypto_pwhash_async(key, b4a.from(clean(passcode)), salt, ops, memory, sodium.crypto_pwhash_ALG_ARGON2ID13)
  return key
}

function checkPasscode(passcode) {
  const length = [...clean(passcode)].length
  if (length < MIN_PASSCODE) throw new Error(t('Код-пароль слишком короткий: нужно не меньше {minPasscode} знаков', { minPasscode: MIN_PASSCODE }))
  if (length > MAX_PASSCODE) throw new Error(t('Код-пароль слишком длинный: не больше {maxPasscode} знаков', { maxPasscode: MAX_PASSCODE }))
}

// Запечатать секрет кодом
async function sealSecret(secret, passcode) {
  checkPasscode(passcode)
  const salt = b4a.alloc(sodium.crypto_pwhash_SALTBYTES)
  const nonce = b4a.alloc(NONCE)
  sodium.randombytes_buf(salt)
  sodium.randombytes_buf(nonce)
  const key = await stretch(passcode, { salt, ops: OPS, memory: MEMORY })
  const plain = b4a.from(secret)
  const box = b4a.alloc(plain.byteLength + TAG)
  sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(box, plain, null, null, nonce, key)
  sodium.sodium_memzero(key)
  return JSON.stringify({ version: VERSION, kdf: 'argon2id13', ops: OPS, memory: MEMORY, salt: hex(salt), nonce: hex(nonce), box: hex(box) })
}

function parse(sealed) {
  let data = null
  try {
    data = JSON.parse(sealed)
  } catch {}
  const isBytes = (value, size) => typeof value === 'string' && HEX.test(value) && (size === undefined || value.length === size * 2)
  const isCount = (value, max) => Number.isInteger(value) && value > 0 && value <= max
  if (data === null || typeof data !== 'object') throw new Error(t('Запечатанный секрет повреждён'))
  if (data.version !== VERSION || data.kdf !== 'argon2id13') throw new Error(t('Секрет запечатан более новой версией приложения: обновите его'))
  if (
    !isCount(data.ops, MAX_OPS) ||
    !isCount(data.memory, MAX_MEMORY) ||
    !isBytes(data.salt, sodium.crypto_pwhash_SALTBYTES) ||
    !isBytes(data.nonce, NONCE) ||
    !isBytes(data.box) ||
    data.box.length < TAG * 2
  ) {
    throw new Error(t('Запечатанный секрет повреждён'))
  }
  return data
}

// Открыть секрет кодом. Возвращает null, если код не тот
async function unsealSecret(sealed, passcode) {
  const data = parse(sealed)
  const box = b4a.from(data.box, 'hex')
  const key = await stretch(passcode, { salt: b4a.from(data.salt, 'hex'), ops: data.ops, memory: data.memory })
  const plain = b4a.alloc(box.byteLength - TAG)
  try {
    sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(plain, null, box, null, b4a.from(data.nonce, 'hex'), key)
  } catch {
    return null
  } finally {
    sodium.sodium_memzero(key)
  }
  return b4a.toString(plain)
}

module.exports = { sealSecret, unsealSecret, MIN_PASSCODE, MAX_PASSCODE }
