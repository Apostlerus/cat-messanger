// Сборка приложения для раздачи (Electron Forge).
//   npm run package   папка с приложением: out/Kot-win32-x64/Kot.exe
//   npm run make      из неё же установщик Setup.exe и zip: out/make/
//   npm run package:linux   то же для Linux: out/Kot-linux-x64/Kot. Собирается здесь же, в Windows
//   npm run make:linux      из неё установщик .deb (scripts/deb.js): out/make/deb/
// Только x64. Подписи у сборки нет.
const path = require('path')
const fs = require('fs')
const pkg = require('./package.json')

// В сборку идёт только то, что нужно для работы. Проверок, документов, исходников окна и данных в ней нет
const KEEP = ['/package.json', '/electron', '/worker', '/core', '/renderer/dist', '/build/icon.ico', '/build/icon.png', '/build/tray.ico', '/build/tray.png', '/build/tray', '/node_modules']

// Сборщик спрашивает про каждый файл и папку проекта: пропустить? Путь начинается с «/»
function ignore(file) {
  if (file === '') return false
  // Записи с точки в node_modules — не модули, а служебное: запускалки инструментов (.bin), список
  // установленных пакетов (.package-lock.json), кэш сервера разработки Vite (.vite, появляется после
  // npm run kit). Приложению они не нужны
  if (file.includes('/node_modules/.')) return true
  return !KEEP.some((keep) => file === keep || file.startsWith(keep + '/') || keep.startsWith(file + '/'))
}

// Модули Holepunch несут готовые сборки под все системы сразу (папки prebuilds/<система>-<процессор>),
// и в папке каждой системы — по два файла: *.node для Node и *.bare для Bare. Ядро в приложении работает
// в Node, встроенном в Electron (worker/main.js), поэтому остаются только *.node своей системы
function prunePrebuilds(dir, wanted) {
  let removed = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const full = path.join(dir, entry.name)
    if (entry.name !== 'prebuilds') {
      removed += prunePrebuilds(full, wanted)
      continue
    }
    for (const target of fs.readdirSync(full, { withFileTypes: true })) {
      const folder = path.join(full, target.name)
      if (target.name !== wanted) {
        fs.rmSync(folder, { recursive: true, force: true })
        removed++
        continue
      }
      for (const file of fs.readdirSync(folder)) {
        if (!file.endsWith('.bare')) continue
        fs.rmSync(path.join(folder, file), { force: true })
        removed++
      }
    }
  }
  return removed
}

// Значки: Windows нужны .ico, остальным — .png
function pruneIcons(dir, platform) {
  const extra = platform === 'win32' ? '.png' : '.ico'
  for (const name of fs.readdirSync(dir, { recursive: true })) if (name.endsWith(extra)) fs.rmSync(path.join(dir, name))
}

// Код приложения сборщик кладёт в resources/app. Переносим его в resources/kot, а на его место ставим
// запускатель (launcher/main.js): он меняется только вместе со всей сборкой и умеет подменять папку kot
function addLauncher(buildPath) {
  fs.renameSync(buildPath, path.join(buildPath, '..', 'kot'))
  fs.mkdirSync(buildPath)
  fs.copyFileSync(path.join(__dirname, 'launcher', 'main.js'), path.join(buildPath, 'main.js'))
  const { name, productName, version } = pkg
  // desktopName: по нему рабочий стол Linux связывает окно со значком в меню программ
  fs.writeFileSync(path.join(buildPath, 'package.json'), JSON.stringify({ name, productName, version, desktopName: 'kot.desktop', main: 'main.js' }, null, 2))
}

module.exports = {
  packagerConfig: {
    name: pkg.productName,
    executableName: pkg.productName,
    icon: 'build/icon',
    // Без архива asar: запускатель подменяет папку resources/kot целиком (launcher/main.js),
    // а модули *.node всё равно должны лежать на диске обычными файлами
    asar: false,
    prune: true,
    ignore,
    appCopyright: 'Kot',
    win32metadata: {
      CompanyName: 'Kot',
      ProductName: pkg.productName,
      FileDescription: pkg.productName
    }
  },

  // Ничего не пересобираем под Electron: и свой модуль рамки (electron/edge.node, его собирает npm run edge), и готовые
  // сборки *.node, которые модули Holepunch несут с собой, написаны на Node-API и подходят к Node внутри Electron
  rebuildConfig: { onlyModules: [] },

  hooks: {
    packageAfterPrune: async (config, buildPath, electronVersion, platform, arch) => {
      const removed = prunePrebuilds(path.join(buildPath, 'node_modules'), platform + '-' + arch)
      console.log('\n  убрано готовых сборок под другие системы и под Bare: ' + removed)
      pruneIcons(path.join(buildPath, 'build'), platform)
      // Рамка окна — только для Windows
      if (platform !== 'win32') fs.rmSync(path.join(buildPath, 'electron', 'edge.node'), { force: true })
      addLauncher(buildPath)
      if (!pkg.releaseKey) console.log('  ВНИМАНИЕ: ключа выпуска нет (npm run release:key), обновляться по сети эта сборка не будет')
    }
  },

  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      platforms: ['win32'],
      config: {
        // Имя пакета: по нему названа папка программы в %LOCALAPPDATA%. Дефис в нём недопустим
        name: pkg.name.replace(/-/g, '_'),
        title: pkg.productName,
        // Автор в сведениях об установленной программе и имя папки в меню «Пуск»
        authors: 'Kot',
        description: 'Kot: децентрализованный мессенджер',
        exe: pkg.productName + '.exe',
        setupExe: pkg.productName + '-Setup-' + pkg.version + '.exe',
        setupIcon: path.join(__dirname, 'build', 'icon.ico'),
        // Значок для списка установленных программ установщик берёт только по адресу и по умолчанию
        // скачивает с GitHub значок Electron. Здесь адрес, по которому ничего нет и за которым не надо
        // идти в сеть: значок кладёт само приложение при установке (electron/main.js, programIcon)
        iconUrl: 'file:///kot-icon-is-set-by-the-app/icon.ico',
        // Тексты лицензий Chromium сборщик установщика сам не берёт, а раздавать программу без них нельзя
        additionalFiles: [{ src: 'LICENSES.chromium.html', target: 'lib\\net45' }],
        noMsi: true
      }
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['win32']
    }
  ]
}
