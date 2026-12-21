// Ключ, которым подписан Kot для Android. Обновление встаёт, только если подписано тем же ключом, что и стоящий Kot:
// потерять ключ — значит больше не обновить Kot ни на одном телефоне, отдать — позволить выдать свой APK за Kot.
//
// Лежит он в %USERPROFILE%\kot-apk\kot-apk.jks (другое место — переменная KOT_APK_KEY), под паролем. Отпечаток его
// сертификата записан в package.json (apkCert): он не секрет, а выпустить по ошибке APK с другим ключом не даёт.
const { spawnSync } = require('child_process')
const { createHash } = require('crypto')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { askPassword, inProject, readPackage, refuse, writeField } = require('./common')

// Где стоят Java и Android SDK (scripts/android.js)
const ANDROID = process.env.KOT_ANDROID || 'F:\\android'
const KEYTOOL = path.join(ANDROID, 'jdk17', 'bin', 'keytool.exe')
const ALIAS = 'kot'
// Через эту переменную пароль получают keytool и apksigner, и больше никто: в командной строке его видели бы все программы
const PASSWORD = 'KOT_APK_PASSWORD'

const usual = () => path.join(os.homedir(), 'kot-apk', 'kot-apk.jks')

// Файл ключа или null, если ключа нет
function findApkKey() {
  const named = process.env.KOT_APK_KEY
  const file = path.resolve(named || usual())
  if (!fs.existsSync(file)) return named ? refuse('Ключа подписи нет по пути из KOT_APK_KEY: ' + named) : null
  if (inProject(file)) refuse('Ключ подписи лежит в папке проекта: перенесите его, папка в git')
  return file
}

// Спрашивает пароль и открывает им ключ: ошибка должна найтись до сборки, а не после неё. Отвечает паролем
async function openApkKey(file) {
  const password = await askPassword('Пароль ключа APK: ')
  const run = spawnSync(KEYTOOL, ['-J-Duser.language=en', '-exportcert', '-keystore', file, '-alias', ALIAS, '-storepass:env', PASSWORD], { env: { ...process.env, [PASSWORD]: password } })
  if (run.error) refuse('Не запускается keytool: ' + KEYTOOL)
  if (run.status !== 0) {
    const said = run.stdout.toString('utf8').trim()
    refuse(/password was incorrect/.test(said) ? 'Неверный пароль ключа APK' : 'Ключ APK не открылся: ' + said)
  }
  const cert = createHash('sha256').update(run.stdout).digest('hex')
  const { apkCert } = readPackage()
  if (apkCert === '') {
    writeField('apkCert', cert)
    console.log('Отпечаток ключа APK записан в package.json (apkCert). Он не секрет, его надо закоммитить.')
  } else if (apkCert !== cert) refuse('Это другой ключ: Kot для Android подписан ключом с отпечатком ' + apkCert + ', а у этого ' + cert + '.\nОбновление, подписанное другим ключом, телефон не примет')
  return password
}

module.exports = { ANDROID, KEYTOOL, ALIAS, PASSWORD, usual, findApkKey, openApkKey }
