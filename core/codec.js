// Строки, которыми люди обмениваются вручную.
//
//   адрес        ключ личности, 32 байта                              -> 52 знака
//   приглашение  версия 1, ключ чата, ключ шифрования чата, 65 байт    -> 104 знака
//   приглашение в Kot  метка 6, адрес хозяина, секрет, 65 байт         -> 104 знака
//   запрос       метка 2, ключ нового устройства, 33 байта             -> 53 знака
//   ответ        метка 3 или 5, конверт с ключами личной базы, справка -> около 560 знаков
//
// Приглашение — секрет чата: кто его видел, тот может читать переписку.
// Писать в чат он не сможет: для этого нужна личность из списка участников.
//
// Приглашение в Kot — одно на всех (core/guests.js). Ключей переписки в нём нет: кто его видел, может только попросить
// о чате. Его рассылают сообщением со словами вокруг, поэтому приглашение находим и внутри текста.
//
// Запрос и ответ — это сопряжение второго устройства (core/identity.js). Запрос не секрет.
// Ключи в ответе запечатаны ключом нового устройства: посторонний, увидев ответ, их не прочтёт.
const z32 = require('z32')
const b4a = require('b4a')
const { t } = require('./lang')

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
// Метки 1–5 заняты. Сборки до 0.25.0 отвечают на эту, что приглашение создано другой версией приложения
const OPEN_INVITE = 6
const INVITE_BYTES = 65
// Приглашение среди прочих слов: ровно столько знаков азбуки z32 подряд
const INVITE_IN_TEXT = /(?<![a-z0-9])[ybndrfg8ejkmcpqxot1uwisza345h769]{104}(?![a-z0-9])/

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
  if (key !== null && key.byteLength === INVITE_BYTES) {
    throw new Error(t('Это приглашение, а не адрес. Его вставляют в «Войти по приглашению»'))
  }
  if (key === null || key.byteLength !== 32) {
    throw new Error(t('Это не адрес. Адрес — строка из 52 знаков, её показывает собеседник у себя'))
  }
  return key
}

function encodeInvite({ key, encryptionKey }) {
  return z32.encode(b4a.concat([b4a.from([INVITE_VERSION]), key, encryptionKey]))
}

function encodeOpenInvite({ identity, secret }) {
  return z32.encode(b4a.concat([b4a.from([OPEN_INVITE]), identity, secret]))
}

// Приглашение в чат: { open: false, key, encryptionKey } — или в Kot: { open: true, identity, secret }
function decodeInvite(text) {
  let raw = decode(text)
  if (raw === null || raw.byteLength !== INVITE_BYTES) {
    const inside = INVITE_IN_TEXT.exec(String(text || '').toLowerCase())
    raw = inside === null ? null : decode(inside[0])
  }
  if (raw === null) {
    throw new Error(t('Это не приглашение. Приглашение — строка из 104 знаков, её выдаёт тот, кто вас зовёт'))
  }
  const [first, second] = [raw.subarray(1, 33), raw.subarray(33, INVITE_BYTES)]
  if (raw[0] === OPEN_INVITE) return { open: true, identity: first, secret: second }
  if (raw[0] !== INVITE_VERSION) throw new Error(t('Приглашение создано другой версией приложения'))
  return { open: false, key: first, encryptionKey: second }
}

// Запрос на подключение: его показывает новое устройство
function encodePairRequest(devicePublicKey) {
  return z32.encode(b4a.concat([b4a.from([PAIR_REQUEST]), devicePublicKey]))
}

function decodePairRequest(text) {
  const raw = decode(text)
  if (raw === null || raw.byteLength !== 33 || raw[0] !== PAIR_REQUEST) {
    throw new Error(t('Это не запрос на подключение. Запрос — строка из 53 знаков, её показывает новое устройство'))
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
    throw new Error(t('Это не ответ на запрос. Ответ — длинная строка, её выдаёт ваше первое устройство в «Моих устройствах»'))
  }
  return { sealed: raw.subarray(1, 1 + SEALED_BYTES), proof: raw.subarray(1 + SEALED_BYTES) }
}

module.exports = {
  encodeAddress,
  decodeAddress,
  encodeInvite,
  encodeOpenInvite,
  decodeInvite,
  encodePairRequest,
  decodePairRequest,
  encodePairResponse,
  decodePairResponse,
  SEALED_BYTES
}
