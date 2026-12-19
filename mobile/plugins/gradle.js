// Правки в созданном проекте Android (mobile/android/app/build.gradle): сам проект каждый раз создаётся заново.
//
//   -PkotTest   сборка для проверок: код тот же, что в выпуске, но приложение разрешает заглянуть в свои файлы
//               (adb shell run-as), и ядро читает files/test.json — свою сеть
const { withAppBuildGradle } = require('expo/config-plugins')

function once(text, from, to) {
  if (text.split(from).length !== 2) throw new Error('В build.gradle не нашлось места для правки: ' + from)
  return text.replace(from, to)
}

module.exports = (config) =>
  withAppBuildGradle(config, (gradle) => {
    gradle.modResults.contents = once(gradle.modResults.contents, '        release {\n', "        release {\n            debuggable findProperty('kotTest') != null\n")
    return gradle
  })
