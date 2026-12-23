// Личность и устройство.
//
// Личность — это ключ, выведенный из фразы (mnemonic). Устройство — отдельная пара ключей.
// Личность один раз подписывает справку «это моё устройство»; дальше устройство подписывает
// справки для чатов само, фраза для этого не нужна.
//
// Второму устройству справку выдаёт уже принятое устройство: в справке получается цепочка
// «личность -> первое устройство -> второе». Фраза на второе устройство не попадает.
//
// Секрет — одна строка JSON. Ядро эту строку только создаёт и разбирает. Хранит её тот,
// кто запустил ядро: в приложении это главный процесс Electron (защищённое хранилище системы).
//   версия 1  первое устройство: фраза, зерно ключа устройства, справка
//   версия 2  подключённое устройство: зерно ключа устройства, справка, ключи личной базы
const IdentityKey = require('keet-identity-key')
const crypto = require('hypercore-crypto')
const sodium = require('sodium-universal')
const b4a = require('b4a')
const codec = require('./codec')
const { t } = require('./lang')

const FIRST_DEVICE = 1
const PAIRED_DEVICE = 2
const PENDING_VERSION = 1

const [NS_STORAGE] = crypto.namespace('kot/storage', 1)

const hex = (buf) => b4a.toString(buf, 'hex')
const unhex = (str) => b4a.from(str, 'hex')

// Новая личность и её первое устройство. Вызывается один раз, при первом запуске
async function createSecret() {
  const mnemonic = IdentityKey.generateMnemonic()
  const identity = await IdentityKey.from({ mnemonic })
  const seed = crypto.randomBytes(32)
  const keyPair = crypto.keyPair(seed)
  // В справке стоит время создания, поэтому она делается один раз и хранится:
  // при повторном создании байты справки были бы другими
  const proof = await identity.bootstrap(keyPair.publicKey)
  identity.clear()
  return JSON.stringify({
    version: FIRST_DEVICE,
    mnemonic,
    deviceSeed: hex(seed),
    deviceProof: hex(proof)
  })
}

// Ключ, которым на этом устройстве зашифрована папка ядра (core/vault.js). Выведен из зерна ключа устройства:
// отдельно его хранить не нужно, а кто открыл секрет личности, тот может открыть и данные
function storageKey(deviceSeed) {
  const key = b4a.alloc(32)
  sodium.crypto_generichash(key, NS_STORAGE, deviceSeed)
  return key
}

function parse(text, what) {
  try {
    const data = JSON.parse(text)
    if (data && typeof data === 'object') return data
  } catch {}
  throw new Error(t('{what}: это не JSON', { what }))
}

// Разбирает секрет и проверяет, что справка действительно связывает устройство с личностью
function openSecret(secret) {
  const data = parse(secret, t('Секрет личности повреждён'))
  if (data.version !== FIRST_DEVICE && data.version !== PAIRED_DEVICE) {
    throw new Error(t('Секрет личности неизвестной версии'))
  }

  const keyPair = crypto.keyPair(unhex(data.deviceSeed))
  const proof = unhex(data.deviceProof)
  const info = IdentityKey.verify(proof, null, { expectedDevice: keyPair.publicKey })
  if (info === null) throw new Error(t('Секрет личности повреждён: справка устройства не сходится'))

  return {
    identityPublicKey: info.identityPublicKey,
    // Этого достаточно, чтобы входить в чаты и писать
    device: { keyPair, proof },
    storageKey: storageKey(unhex(data.deviceSeed)),
    // Ключи личной базы, полученные при подключении. У первого устройства их в секрете нет:
    // оно создаёт личную базу само
    account: data.account ? { key: unhex(data.account.key), encryptionKey: unhex(data.account.encryptionKey) } : null
  }
}

// ---------------------------------------------------------------------------
// Сопряжение: подключение ещё одного устройства к той же личности.
//
//   новое устройство     createPairing() -> заготовка; pairingRequest(заготовка) -> запрос
//   принятое устройство  attestPairing(устройство, запрос, ключи личной базы) -> ответ
//   новое устройство     finishPairing(заготовка, ответ) -> секрет
//
// Запрос и ответ люди переносят между устройствами сами, как адрес и приглашение.

// Ключ подписи устройства (Ed25519), пересчитанный в ключ для конверта (X25519)
function boxKeys(keyPair) {
  const publicKey = b4a.alloc(sodium.crypto_box_PUBLICKEYBYTES)
  sodium.crypto_sign_ed25519_pk_to_curve25519(publicKey, keyPair.publicKey)
  if (!keyPair.secretKey) return { publicKey, secretKey: null }
  const secretKey = b4a.alloc(sodium.crypto_box_SECRETKEYBYTES)
  sodium.crypto_sign_ed25519_sk_to_curve25519(secretKey, keyPair.secretKey)
  return { publicKey, secretKey }
}

// Заготовка нового устройства: его ключ, справки пока нет. Хранится так же, как секрет
function createPairing() {
  return JSON.stringify({ version: PENDING_VERSION, deviceSeed: hex(crypto.randomBytes(32)) })
}

function openPairing(pending) {
  const data = parse(pending, t('Заготовка устройства повреждена'))
  if (data.version !== PENDING_VERSION) throw new Error(t('Заготовка устройства неизвестной версии'))
  return crypto.keyPair(unhex(data.deviceSeed))
}

// Запрос на подключение: открытый ключ нового устройства. Не секрет
function pairingRequest(pending) {
  return codec.encodePairRequest(openPairing(pending).publicKey)
}

// Ответ принятого устройства: справка новому устройству и ключи личной базы.
// Ключи запечатаны ключом нового устройства, открыть конверт может только оно.
//   device   { keyPair, proof } принятого устройства
//   account  { key, encryptionKey, renewed } личной базы; renewed — её ключ уже меняли (core/account.js)
function attestPairing(device, request, account) {
  const publicKey = codec.decodePairRequest(request)
  if (b4a.equals(publicKey, device.keyPair.publicKey)) throw new Error(t('Это запрос с этого же устройства'))

  let proof = null
  let box = null
  try {
    proof = IdentityKey.attestDevice(publicKey, device.keyPair, device.proof)
    box = boxKeys({ publicKey })
  } catch {
    throw new Error(t('В запросе не ключ устройства: строка повреждена'))
  }
  const keys = b4a.concat([account.key, account.encryptionKey])
  const sealed = b4a.alloc(keys.byteLength + sodium.crypto_box_SEALBYTES)
  sodium.crypto_box_seal(sealed, keys, box.publicKey)
  return codec.encodePairResponse({ sealed, proof, renewed: account.renewed === true })
}

// Новое устройство проверяет ответ и собирает из него свой секрет
function finishPairing(pending, response) {
  const keyPair = openPairing(pending)
  const { sealed, proof } = codec.decodePairResponse(response)

  let info = null
  try {
    info = IdentityKey.verify(proof, null, { expectedDevice: keyPair.publicKey })
  } catch {}
  const box = boxKeys(keyPair)
  const keys = b4a.alloc(sealed.byteLength - sodium.crypto_box_SEALBYTES)
  if (info === null || !sodium.crypto_box_seal_open(keys, sealed, box.publicKey, box.secretKey)) {
    throw new Error(t('Ответ не подходит: он выдан на запрос другого устройства или повреждён при копировании'))
  }

  const data = parse(pending, t('Заготовка устройства повреждена'))
  return JSON.stringify({
    version: PAIRED_DEVICE,
    deviceSeed: data.deviceSeed,
    deviceProof: hex(proof),
    account: { key: hex(keys.subarray(0, 32)), encryptionKey: hex(keys.subarray(32, 64)) }
  })
}

module.exports = { createSecret, openSecret, createPairing, pairingRequest, attestPairing, finishPairing }
