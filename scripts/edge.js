// Сборка модуля, который двигает рамку окна отдельно от Chromium: native/edge.cc -> electron/edge.node.
//   npm run edge              собрать. Нужны Windows и Visual Studio Build Tools с C++
//   npm run edge -- --check   собран ли лежащий модуль из этого исходника. Работает везде, ничего не собирает
//
// Готовый модуль лежит в git: выпуску и чужому компьютеру Visual Studio не нужна. Внутри модуля записан отпечаток
// исходника, поэтому забыть пересобрать его после правки нельзя: набор edge (npm run check) это заметит
const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')
const { execFileSync, spawnSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const SOURCE = path.join(ROOT, 'native', 'edge.cc')
const MODULE = path.join(ROOT, 'electron', 'edge.node')

// Переводы строк не считаются: git в Windows может их поменять
const fingerprint = () => crypto.createHash('sha256').update(fs.readFileSync(SOURCE, 'utf8').replaceAll('\r\n', '\n')).digest('hex')

// Из какого исходника собран модуль. null — модуля нет или он без отпечатка
function builtFrom() {
  if (!fs.existsSync(MODULE)) return null
  const found = /kot-edge-source:([0-9a-f]{64})/.exec(fs.readFileSync(MODULE, 'latin1'))
  return found === null ? null : found[1]
}

function build() {
  if (process.platform !== 'win32') throw new Error('Модуль собирается только в Windows')
  const vswhere = path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe')
  if (!fs.existsSync(vswhere)) throw new Error('Нет Visual Studio Build Tools: поставьте их с набором «Разработка классических приложений на C++»')
  const home = execFileSync(vswhere, ['-products', '*', '-latest', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { encoding: 'utf8' }).trim()
  if (home === '') throw new Error('В Visual Studio нет сборки для C++')

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kot-edge-'))
  try {
    // /MT: библиотека C++ внутри, на чужом компьютере ничего ставить не надо. /Brepro: одинаковый исходник даёт
    // одинаковый файл
    const out = path.join(dir, 'edge.node')
    fs.writeFileSync(
      path.join(dir, 'build.cmd'),
      [
        '@echo off',
        'chcp 65001 >nul',
        'set VSCMD_SKIP_SENDTELEMETRY=1',
        'call "' + path.join(home, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat') + '" >nul 2>nul',
        'cl /nologo /LD /O2 /MT /W3 /utf-8 /DSOURCE=\\"' + fingerprint() + '\\" "' + SOURCE + '" user32.lib comctl32.lib dwmapi.lib /Fe:"' + out + '" /link /Brepro /NOIMPLIB /NOEXP'
      ].join('\r\n') + '\r\n'
    )
    const run = spawnSync('cmd.exe', ['/d', '/c', '.\\build.cmd'], { cwd: dir, encoding: 'utf8', windowsHide: true })
    if (run.status !== 0 || !fs.existsSync(out)) throw new Error('Сборка не удалась:\n' + run.stdout + run.stderr)
    fs.copyFileSync(out, MODULE)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

module.exports = { fingerprint, builtFrom }

if (require.main === module) {
  try {
    if (!process.argv.includes('--check')) build()
    if (builtFrom() !== fingerprint()) throw new Error('electron/edge.node собран не из этого native/edge.cc: нужен npm run edge')
    console.log('electron/edge.node собран из native/edge.cc')
  } catch (err) {
    console.error(err.message)
    process.exitCode = 1
  }
}
