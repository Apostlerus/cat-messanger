// Kot для Android: упаковать ядро, создать проект и собрать приложение.
//
//   node scripts/android.js core      ядро Kot одним файлом для движка Bare и его библиотеки
//   node scripts/android.js project   папка mobile/android из mobile/app.config.js
//   node scripts/android.js key [файл]   один раз: ключ подписи Kot. Пароль спросит keytool
//   node scripts/android.js apk       всё вместе и файл APK для телефонов: out/android/Kot-<версия>.apk, подписанный
//                                     ключом Kot (scripts/release/apkkey.js). Это же npm run apk
//   node scripts/android.js test      то же для проверок (scripts/androidtest.js): out/android/Kot-test.apk
//   node scripts/android.js test 0.99.0   и вторая сборка, с этой версией: её Kot получает как обновление
//   node scripts/android.js run <команда…>   запустить что угодно с тем же окружением (adb, gradlew, expo)
//
// Инструменты лежат в F:\android (своё место — переменная KOT_ANDROID):
//   jdk17     Java, sdk — Android SDK с NDK, gradle — то, что скачивает сама сборка, user — настройки и эмулятор.
// Прежний Android SDK в профиле пользователя сборка не трогает.
const { spawnSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const { writeSounds } = require('./phonesounds')
const { ROOT, inProject, readPackage, Refusal, refuse } = require('./release/common')
const { ANDROID: HOME, KEYTOOL, ALIAS, PASSWORD, usual, findApkKey, openApkKey } = require('./release/apkkey')

const MOBILE = path.join(ROOT, 'mobile')
const MODULE = path.join(MOBILE, 'modules', 'kot-core', 'android', 'src', 'main')
// Телефоны и эмулятор: имя у Bare -> имя у Android
const ABIS = { 'android-arm64': 'arm64-v8a', 'android-x64': 'x86_64' }

const env = {
  ...process.env,
  JAVA_HOME: path.join(HOME, 'jdk17'),
  ANDROID_HOME: path.join(HOME, 'sdk'),
  ANDROID_SDK_ROOT: path.join(HOME, 'sdk'),
  ANDROID_USER_HOME: path.join(HOME, 'user'),
  ANDROID_AVD_HOME: path.join(HOME, 'user', 'avd'),
  GRADLE_USER_HOME: path.join(HOME, 'gradle'),
  EXPO_NO_TELEMETRY: '1',
  NODE_ENV: 'production'
}
// Сборка сама запускает node из PATH: там должен быть тот же Node 22
const pathName = Object.keys(env).find((name) => name.toUpperCase() === 'PATH')
env[pathName] = [path.dirname(process.execPath), path.join(env.JAVA_HOME, 'bin'), path.join(env.ANDROID_HOME, 'platform-tools'), path.join(env.ANDROID_HOME, 'emulator'), env[pathName]].join(path.delimiter)
// Java не знает о прокси из переменных окружения
const proxy = /^http:\/\/([^:/]+):(\d+)/.exec(process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '')
if (proxy !== null) {
  const [, host, port] = proxy
  env.JAVA_TOOL_OPTIONS = ['http', 'https'].map((kind) => `-D${kind}.proxyHost=${host} -D${kind}.proxyPort=${port}`).join(' ') + ' -Dhttp.nonProxyHosts=localhost|127.0.0.1'
}

function run(command, args, cwd = ROOT, extra = {}) {
  const shell = /\.(bat|cmd)$/.test(command)
  // Через cmd.exe аргументы идут одной строкой: путь с пробелами берётся в кавычки
  const quoted = shell ? args.map((arg) => (/[\s&()^]/.test(arg) ? `"${arg}"` : arg)) : args
  const result = spawnSync(shell ? `"${command}"` : command, quoted, { cwd, env: { ...env, ...extra }, stdio: 'inherit', shell })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status === null ? 1 : result.status)
}
const node = (script, args, cwd) => run(process.execPath, [script, ...args], cwd)

// Ядро одним файлом. Библиотеки на C++ в него не входят: Android загружает их сам, из самого APK, по имени
function core() {
  const assets = path.join(MODULE, 'assets')
  const libs = path.join(MODULE, 'jniLibs')
  for (const dir of [assets, libs]) {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(dir, { recursive: true })
  }
  const hosts = Object.keys(ABIS).flatMap((host) => ['--host', host])
  node(path.join(ROOT, 'node_modules', 'bare-pack', 'bin.js'), ['--linked', ...hosts, '--out', path.join(assets, 'kot.bundle'), path.join(ROOT, 'phone', 'main.js')])
  node(path.join(ROOT, 'node_modules', 'bare-link', 'bin.js'), [...hosts, '--out', libs, path.join(ROOT, 'phone', 'main.js')])
  // Рисунки эмодзи: рисует их EmojiArt.kt
  fs.cpSync(path.join(MOBILE, 'modules', 'kot-core', 'emoji'), path.join(assets, 'emoji'), { recursive: true })
  // Звуки Kot: уведомление и звонок играет сам Android (Sounds.kt)
  writeSounds(path.join(MODULE, 'res', 'raw'))
  // Лицензии сторонних частей едут вместе с программой
  fs.cpSync(path.join(MOBILE, 'licenses'), path.join(assets, 'licenses'), { recursive: true })
  fs.cpSync(path.join(ROOT, 'renderer', 'public', 'licenses'), path.join(assets, 'licenses', 'window'), { recursive: true })
  const size = (file) => (fs.statSync(file).size / 1e6).toFixed(1) + ' МБ'
  console.log('Ядро: ' + size(path.join(assets, 'kot.bundle')))
  for (const abi of Object.values(ABIS)) console.log('Библиотеки для ' + abi + ': ' + fs.readdirSync(path.join(libs, abi)).length)
}

const expo = (...args) => node(path.join(MOBILE, 'node_modules', 'expo', 'bin', 'cli'), args, MOBILE)
const project = () => expo('prebuild', '--platform', 'android', '--no-install', '--clean')

// Windows не открывает файлы с путём длиннее 260 знаков, а у частей React Native он именно такой. CMake умеет
// сокращать длинные имена, но Expo это выключает: возвращаем предел
function gradle(...args) {
  run(path.join(MOBILE, 'android', 'gradlew.bat'), [...args, '--console=plain', '-Pexpo.android.cmakeObjectPathMax=240'], path.join(MOBILE, 'android'))
}

// Ключ подписи (зачем он — scripts/release/apkkey.js). Лежит вне папки проекта, под паролем, который знает только
// выпускающий, и с копией в надёжном месте
function newKey(file) {
  const where = path.resolve(file || usual())
  if (inProject(where)) refuse('Ключ не должен лежать в папке проекта: она в git')
  if (fs.existsSync(where)) refuse('Такой файл уже есть: ' + where)
  const { root } = path.parse(where)
  if (!fs.existsSync(root)) refuse('Ключ не создан: диска ' + root + ' на этом компьютере нет. Назовите другое место')
  fs.mkdirSync(path.dirname(where), { recursive: true })
  // 4096 бит, на сто лет: Google требует, чтобы ключ жил дольше 2033 года
  run(KEYTOOL, ['-genkeypair', '-keystore', where, '-storetype', 'PKCS12', '-alias', ALIAS, '-keyalg', 'RSA', '-keysize', '4096', '-validity', '36500', '-dname', 'CN=Kot'])
  console.log('\nКлюч: ' + where + '\nСделайте его копию и сохраните пароль: без них Kot на телефонах не обновить')
}

// Подписывает неподписанную сборку и смотрит, что вышло
function sign(key, password, name) {
  const tools = path.join(env.ANDROID_HOME, 'build-tools')
  const newest = fs
    .readdirSync(tools)
    .filter((dir) => fs.existsSync(path.join(tools, dir, 'apksigner.bat')))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .pop()
  if (newest === undefined) refuse('В Android SDK нет apksigner (build-tools)')
  const apksigner = path.join(tools, newest, 'apksigner.bat')
  const from = path.join(MOBILE, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release-unsigned.apk')
  const to = path.join(ROOT, 'out', 'android', name)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.rmSync(to, { force: true })
  run(apksigner, ['sign', '--ks', key, '--ks-key-alias', ALIAS, '--ks-pass', 'env:' + PASSWORD, '--v4-signing-enabled', 'false', '--out', to, from], ROOT, { [PASSWORD]: password })
  const seen = spawnSync(`"${apksigner}"`, ['verify', '--print-certs', `"${to}"`], { env, shell: true, encoding: 'utf8' })
  if (seen.status !== 0 || !seen.stdout.toLowerCase().includes('sha-256 digest: ' + readPackage().apkCert)) refuse('APK подписан не так, как надо:\n' + seen.stdout + seen.stderr)
  console.log('\nГотово: ' + path.relative(ROOT, to) + ', ' + (fs.statSync(to).size / 1e6).toFixed(0) + ' МБ')
}

function take(variant, name) {
  const from = path.join(MOBILE, 'android', 'app', 'build', 'outputs', 'apk', variant, `app-${variant}.apk`)
  const to = path.join(ROOT, 'out', 'android', name)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
  console.log('\nГотово: ' + path.relative(ROOT, to) + ', ' + (fs.statSync(to).size / 1e6).toFixed(0) + ' МБ')
}

const { version } = readPackage()

async function main([command, ...rest]) {
  if (command === 'core') core()
  else if (command === 'project') project()
  else if (command === 'key') newKey(rest[0])
  else if (command === 'apk') {
    const key = findApkKey()
    if (key === null) refuse('Ключа подписи нет: ' + usual() + '. Если он лежит в другом месте, назовите его: $env:KOT_APK_KEY = \'<файл>\'. Если его ещё не было, создайте: node scripts/node22.js scripts/android.js key')
    const password = await openApkKey(key)
    core()
    project()
    // Только телефоны: сборка для эмулятора удвоила бы файл
    gradle('assembleRelease', '-PreactNativeArchitectures=arm64-v8a')
    sign(key, password, `Kot-${version}.apk`)
  } else if (command === 'test') {
    core()
    project()
    // Только под эмулятор: так вдвое быстрее и не спутать с выпуском
    const trial = ['assembleRelease', '-PkotTest', '-PreactNativeArchitectures=x86_64']
    gradle(...trial)
    take('release', 'Kot-test.apk')
    if (rest[0] !== undefined) {
      gradle(...trial, '-PkotVersion=' + rest[0])
      take('release', 'Kot-test-next.apk')
    }
  } else if (command === 'run') run(rest[0], rest.slice(1), process.cwd())
  else refuse('Команды: core, project, key, apk, test, run')
}

main(process.argv.slice(2)).catch((err) => {
  console.error('\n' + (err instanceof Refusal ? err.message : err.stack))
  process.exit(2)
})
