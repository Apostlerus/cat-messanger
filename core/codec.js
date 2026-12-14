// Строки, которыми люди обмениваются вручную.
//
//   адрес        ключ личности, 32 байта                              -> 52 знака
//   приглашение  версия 1, ключ чата, ключ шифрования чата, 65 байт    -> 104 знака
//   запрос       метка 2, ключ нового устройства, 33 байта             -> 53 знака
//   ответ        метка 3 или 5, конверт с ключами личной базы, справка -> около 560 знаков
//
// Приглашение — секрет чата: кто его видел, тот может читать переписку.
// Писать в чат он не сможет: для этого нужна личность из списка участников.
//
// Запрос и ответ — это сопряжение второго устройства (core/identity.js). Запрос не секрет.
// Ключи в ответе запечатаны ключом нового устройства: посторонний, увидев ответ, их не прочтёт.
const z32 = require('z32')
const b4a = require('b4a')

const INVITE_VERSION = 1
const PAIR_REQUEST = 2
const PAIR_RESPONSE = 3
// То же, но ключ личной базы уже меняли. Сборки до 0.4.0 такую базу прочли бы неверно и испортили бы
// порядок в ней, поэтому метка другая: они ответят, что строка им не подходит. Сборка 0.4.0 ставила 4
// и нынешних баз не поймёт по той же причине (core/account.js, version)
const PAIR_RESPONSE_RENEWED = 5
const PAIR_RESPONSES = [PAIR_RESPONSE, 4, PAIR_RESPONSE_RENEWED]
// Конверт: два ключа по 32 байта и 48 байт запечатывания (crypto_box_seal)
const SEALED_BYTES = 64 + 48

function clean(text) {
  return String(text || '').replace(/\s+/g, '').toLowerCase()
}

function decode(text) {
  try {
    return z32.decode(clean(text))
  } catch {
    return null
  }
}

function encodeAddress(identityPublicKey) {
  return z32.encode(identityPublicKey)
}

function decodeAddress(text) {
  const key = decode(text)
  if (key === null || key.byteLength !== 32) {
    throw new Error('Это не адрес. Адрес — строка из 52 знаков, её показывает собеседник у себя')
  }
  return key
}

function encodeInvite({ key, encryptionKey }) {
  return z32.encode(b4a.concat([b4a.from([INVITE_VERSION]), key, encryptionKey]))
}

function decodeInvite(text) {
  const raw = decode(text)
  if (raw === null || raw.byteLength !== 65) {
    throw new Error('Это не приглашение. Приглашение — строка из 104 знаков, её выдаёт создатель чата')
  }
  if (raw[0] !== INVITE_VERSION) throw new Error('Приглашение создано другой версией приложения')
  return { key: raw.subarray(1, 33), encryptionKey: raw.subarray(33, 65) }
}

// Запрос на подключение: его показывает новое устройство
function encodePairRequest(devicePublicKey) {
  return z32.encode(b4a.concat([b4a.from([PAIR_REQUEST]), devicePublicKey]))
}

function decodePairRequest(text) {
  const raw = decode(text)
  if (raw === null || raw.byteLength !== 33 || raw[0] !== PAIR_REQUEST) {
    throw new Error('Это не запрос на подключение. Запрос — строка из 53 знаков, её показывает новое устройство')
  }
  return raw.subarray(1, 33)
}

// Ответ на запрос: его выдаёт уже принятое устройство.
// sealed — запечатанные ключи личной базы, proof — справка личности о новом устройстве
function encodePairResponse({ sealed, proof, renewed = false }) {
  return z32.encode(b4a.concat([b4a.from([renewed ? PAIR_RESPONSE_RENEWED : PAIR_RESPONSE]), sealed, proof]))
}

function decodePairResponse(text) {
  const raw = decode(text)
  if (raw === null || raw.byteLength <= 1 + SEALED_BYTES || !PAIR_RESPONSES.includes(raw[0])) {
    throw new Error('Это не ответ на запрос. Ответ — длинная строка, её выдаёт ваше первое устройство в «Моих устройствах»')
  }
  return { sealed: raw.subarray(1, 1 + SEALED_BYTES), proof: raw.subarray(1 + SEALED_BYTES) }
}

module.exports = {
  encodeAddress,
  decodeAddress,
  encodeInvite,
  decodeInvite,
  encodePairRequest,
  decodePairRequest,
  encodePairResponse,
  decodePairResponse,
  SEALED_BYTES
}
