// Файлы для страницы загрузки: npm run installers. Результат — out/installers/<версия>
//
// Целиком Kot нужен только новому человеку, дальше он обновляется сам. Поэтому файлы на странице меняют, когда захочется,
// а не с каждым выпуском. Сборки берутся готовые, из последнего npm run release: на странице должно лежать то же самое,
// что ушло людям.
//
// Выкладывает файлы человек. Рядом с ними лежит «Открыть форму.html»: по нему браузер открывает форму GitHub, в которой
// всё уже написано. Ссылка на неё длиной в пять тысяч знаков, в терминале такую не нажать
const { spawnSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { createWindowsInstaller } = require('electron-winstaller')
const forge = require('../forge.config')
const { ROOT, readPackage, Refusal, refuse } = require('./release/common')

// Эта же страница стоит в приглашении: KOT_PAGE в renderer/src/entities/guest/lib/text.ts
const PAGE = 'https://github.com/Apostlerus/cat-messanger/releases'
const OUT = path.join(ROOT, 'out')

const { version } = readPackage()
const FILES = {
  windows: 'Kot-Setup-' + version + '.exe',
  linux: 'kot_' + version + '_amd64.deb',
  phone: 'Kot-' + version + '.apk'
}
const FORM = 'Открыть форму.html'

// Сборка той ли версии: номер в package.json могли уже поднять для следующего выпуска
function builtFor(system) {
  const dir = path.join(OUT, 'Kot-' + system + '-x64')
  const code = path.join(dir, 'resources', 'kot', 'package.json')
  const built = fs.existsSync(code) ? JSON.parse(fs.readFileSync(code, 'utf8')).version : null
  if (built !== version) refuse('В ' + dir + (built === null ? ' нет сборки' : ' лежит ' + built) + ', а в package.json ' + version + '. Сначала: npm run release')
  return dir
}

async function windows(to) {
  const { config } = forge.makers.find(({ name }) => name === '@electron-forge/maker-squirrel')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kot-installer-'))
  try {
    // Сборщик установщика дописывает в папку программы свой файл, поэтому получает копию
    const app = path.join(work, 'app')
    fs.cpSync(builtFor('win32'), app, { recursive: true })
    await createWindowsInstaller({ ...config, appDirectory: app, outputDirectory: path.join(work, 'out') })
    fs.copyFileSync(path.join(work, 'out', config.setupExe), path.join(to, FILES.windows))
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

function linux(to) {
  builtFor('linux')
  const { status } = spawnSync(process.execPath, [path.join(__dirname, 'deb.js')], { stdio: 'inherit' })
  if (status !== 0) refuse('Установщик для Linux не собрался')
  fs.copyFileSync(path.join(OUT, 'make', 'deb', FILES.linux), path.join(to, FILES.linux))
}

function phone(to) {
  const apk = path.join(OUT, 'android', FILES.phone)
  if (!fs.existsSync(apk)) refuse('Нет ' + apk + ': эта версия вышла без телефона')
  fs.copyFileSync(apk, path.join(to, FILES.phone))
}

// Что написать на странице: по-русски и по-английски
function pageText() {
  const file = (name) => '[' + name + '](' + PAGE + '/download/v' + version + '/' + name + ')'
  return `Мессенджер, в котором сообщения и звонки идут напрямую между устройствами и зашифрованы. Скачать нужно один раз, дальше Kot обновляется сам.

- **Windows 10 и 11:** ${file(FILES.windows)}
- **Android 10 и новее:** ${file(FILES.phone)}
- **Ubuntu, Mint, Debian:** ${file(FILES.linux)}

**Вас пригласили?** В Kot выберите «Войти по приглашению» и вставьте сообщение с приглашением целиком.

**Если система предупреждает.** У Kot нет платной подписи, поэтому его не знают ни Windows, ни Google.
- Windows: если браузер сомневается в файле, всё равно сохраните его. В окне «Windows защитила ваш компьютер» нажмите «Подробнее» → «Выполнить в любом случае», брандмауэру ответьте «Разрешить».
- Android: разрешите установку из этого источника. В окне Play Защиты нажмите «Подробнее» → «Установить без проверки».

---

A messenger where messages and calls go directly between devices, encrypted. Download it once, then Kot updates itself.

- **Windows 10 and 11:** ${file(FILES.windows)}
- **Android 10 and later:** ${file(FILES.phone)}
- **Ubuntu, Mint, Debian:** ${file(FILES.linux)}

**Got an invitation?** In Kot choose “Join with an invite” and paste the whole message.

**If the system warns you.** Kot has no paid signature, so neither Windows nor Google knows it.
- Windows: if the browser doubts the file, keep it anyway. In the “Windows protected your PC” window click “More info” → “Run anyway”, and allow Kot in the firewall.
- Android: allow installs from this source. In the Play Protect window tap “More details” → “Install without scanning”.
`
}

function form(to) {
  const link = PAGE + '/new?' + new URLSearchParams({ tag: 'v' + version, title: 'Kot ' + version, body: pageText() })
  const safe = link.replace(/&/g, '&amp;')
  fs.writeFileSync(
    path.join(to, FORM),
    `<!doctype html>
<meta charset="utf-8">
<title>Kot ${version}: страница загрузки</title>
<meta http-equiv="refresh" content="0; url=${safe}">
<p><a href="${safe}">Открыть форму на GitHub</a></p>
`
  )
}

async function main() {
  const to = path.join(OUT, 'installers', version)
  fs.rmSync(to, { recursive: true, force: true })
  fs.mkdirSync(to, { recursive: true })
  // Сначала то, что может не найтись: иначе об этом узнаешь через пару минут
  phone(to)
  linux(to)
  console.log('Собираю установщик для Windows: это около минуты…')
  await windows(to)
  form(to)

  console.log('\nГотово: ' + to)
  for (const name of Object.values(FILES)) console.log('  ' + name.padEnd(28) + Math.round(fs.statSync(path.join(to, name)).size / (1024 * 1024)) + ' МБ')
  console.log(`
Как выложить:
1. Откройте оттуда же «${FORM}»: форма на GitHub уже заполнена.
2. Перетащите в неё эти три файла и дождитесь, пока загрузятся.
3. Нажмите «Publish release».`)
}

main().catch((err) => {
  console.error(err instanceof Refusal ? '\n' + err.message : err)
  process.exit(1)
})
