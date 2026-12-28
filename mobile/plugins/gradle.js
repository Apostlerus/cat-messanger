// Правки в созданном проекте Android (mobile/android/app/build.gradle): сам проект каждый раз создаётся заново.
//
//   -PkotTest   сборка для проверок: код тот же, что в выпуске, но приложение разрешает заглянуть в свои файлы
//               (adb shell run-as), и ядро читает files/test.json — свою сеть. Подписана общеизвестным отладочным
//               ключом, поэтому годится только для эмулятора.
//               Разрешает это пометка debuggable в манифесте (trial.xml), а не у самой сборки: с той R8 бережёт код для
//               отладчика, не сжимает его, и проверялось бы не то, что уходит людям
//   -PkotVersion=X.Y.Z   то же с -PkotTest: другая версия, чтобы проверить, как Kot обновляется
// Без -PkotTest сборка выходит неподписанной: подписывает её scripts/android.js своим ключом Kot. Отладочный ключ знает
// кто угодно, и подписанный им чужой APK Android поставил бы поверх Kot как его обновление
const { withAppBuildGradle } = require('expo/config-plugins')

function once(text, from, to) {
  if (text.split(from).length !== 2) throw new Error('В build.gradle не нашлось места для правки: ' + from)
  return text.replace(from, to)
}

module.exports = (config) =>
  withAppBuildGradle(config, (gradle) => {
    gradle.modResults.contents = once(
      gradle.modResults.contents,
      '    buildTypes {\n',
      "    if (findProperty('kotTest') != null) sourceSets { release { manifest.srcFile '../../plugins/trial.xml' } }\n    buildTypes {\n"
    )
    gradle.modResults.contents = once(
      gradle.modResults.contents,
      '// see https://reactnative.dev/docs/signed-apk-android.\n            signingConfig signingConfigs.debug\n',
      "// see https://reactnative.dev/docs/signed-apk-android.\n            signingConfig findProperty('kotTest') != null ? signingConfigs.debug : null\n"
    )
    // versionCode считается так же, как в mobile/app.config.js
    gradle.modResults.contents = gradle.modResults.contents.replace(/^( +)versionCode (\d+)\n +versionName (".+")$/m, (line, indent, code, name) =>
      [
        "def kotVersion = findProperty('kotTest') != null ? findProperty('kotVersion') : null",
        `versionCode kotVersion != null ? kotVersion.split('\\\\.').inject(0) { sum, part -> sum * 100 + part.toInteger() } : ${code}`,
        `versionName kotVersion != null ? kotVersion : ${name}`
      ].map((text) => indent + text).join('\n')
    )
    if (!gradle.modResults.contents.includes('kotVersion')) throw new Error('В build.gradle не нашлось места для версии')
    return gradle
  })
