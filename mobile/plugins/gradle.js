// Правки в созданном проекте Android (mobile/android/app/build.gradle): сам проект каждый раз создаётся заново.
//
//   -PkotTest   сборка для проверок: код тот же, что в выпуске, но приложение разрешает заглянуть в свои файлы
//               (adb shell run-as), и ядро читает files/test.json — свою сеть. Подписана общеизвестным отладочным
//               ключом, поэтому годится только для эмулятора
// Без -PkotTest сборка выходит неподписанной: подписывает её scripts/android.js своим ключом Kot. Отладочный ключ знает
// кто угодно, и подписанный им чужой APK Android поставил бы поверх Kot как его обновление
const { withAppBuildGradle } = require('expo/config-plugins')

function once(text, from, to) {
  if (text.split(from).length !== 2) throw new Error('В build.gradle не нашлось места для правки: ' + from)
  return text.replace(from, to)
}

module.exports = (config) =>
  withAppBuildGradle(config, (gradle) => {
    gradle.modResults.contents = once(gradle.modResults.contents, '        release {\n', "        release {\n            debuggable findProperty('kotTest') != null\n")
    gradle.modResults.contents = once(
      gradle.modResults.contents,
      '// see https://reactnative.dev/docs/signed-apk-android.\n            signingConfig signingConfigs.debug\n',
      "// see https://reactnative.dev/docs/signed-apk-android.\n            signingConfig findProperty('kotTest') != null ? signingConfigs.debug : null\n"
    )
    return gradle
  })
