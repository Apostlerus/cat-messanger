// Хранилище этого устройства: список чатов и ленты. В общую базу чата отсюда ничего не попадает.
//
// Это обычная таблица RocksDB: ключ — строка, значение — JSON. В отличие от журнала Hypercore
// записи здесь можно менять и удалять, а пачка изменений записывается целиком или никак.
const RocksDB = require('rocksdb-native')
const b4a = require('b4a')

const decode = (buf) => JSON.parse(b4a.toString(buf))

class LocalDB {
  // valueEncoding — шифр значений (core/vault.js); null — хранить открыто
  constructor(dir, valueEncoding = null) {
    this.db = new RocksDB(dir, { valueEncoding })
  }

  ready() {
    return this.db.ready()
  }

  close() {
    return this.db.close()
  }

  async get(key) {
    const value = await this.db.get(key)
    return value === null ? null : decode(value)
  }

  // Записи с ключами от gte (включая) до lt (не включая), по возрастанию ключа.
  // reverse: по убыванию. limit: не больше стольких
  async range({ gte, lt, reverse = false, limit = -1 }) {
    const out = []
    for await (const { key, value } of this.db.iterator({ gte, lt, reverse, limit })) {
      out.push({ key: b4a.toString(key), value: decode(value) })
    }
    return out
  }

  // Сжимает файлы хранилища: стёртые записи до этого лежат на диске
  compact() {
    return this.db.compactRange()
  }

  // Пачка изменений. Ничего не записано, пока не вызван flush
  batch() {
    const write = this.db.write({ autoDestroy: true })
    let size = 0
    return {
      put(key, value) {
        write.tryPut(key, JSON.stringify(value))
        size++
      },
      del(key) {
        write.tryDelete(key)
        size++
      },
      get size() {
        return size
      },
      async flush() {
        if (size === 0) return write.destroy()
        await write.flush()
      },
      // Отказ от пачки: ничего не записано. Без этого вызова брошенная пачка держит хранилище открытым
      discard() {
        write.destroy()
      }
    }
  }
}

module.exports = LocalDB
