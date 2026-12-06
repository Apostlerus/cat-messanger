// Подключается первой строкой каждого скрипта, который запускается в Node.
// На Node 20 под Windows нативные модули Holepunch (udx-native, rocksdb-native) роняют процесс
// при загрузке, без сообщения (код 0xC0000005). Проверено в пробе: 20.19.6 падает, 22.21.1 работает.
const major = Number(process.versions.node.split('.')[0])

if (major < 22) {
  console.error('Нужен Node 22 или новее, сейчас ' + process.version + '.')
  console.error('Команды npm run check, check:bare и selftest сами ищут Node 22 (scripts/node22.js).')
  console.error('Напрямую: укажите полный путь к node.exe версии 22 или выполните nvm use 22.')
  process.exit(3)
}
