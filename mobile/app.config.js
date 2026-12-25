// Настройки приложения для телефона (Expo). Папку mobile/android по ним создаёт scripts/android.js, править её
// руками бесполезно: при следующей сборке она появится заново.
const { version } = require('../package.json')

// Номер сборки для Android: он обязан расти с каждой версией. 0.25.1 -> 2501
const [major, minor, patch] = version.split('.').map(Number)
const versionCode = major * 10000 + minor * 100 + patch

module.exports = {
  expo: {
    name: 'Kot',
    slug: 'kot',
    version,
    orientation: 'default',
    icon: './assets/icon.png',
    platforms: ['android'],
    android: {
      // Имя приложения в системе. Менять нельзя: для Android это было бы другое приложение, без прежних данных
      package: 'kot.messenger',
      versionCode,
      // Копия данных на другом телефоне писала бы в базы от имени этого. Второй телефон подключают как своё устройство
      allowBackup: false,
      adaptiveIcon: { foregroundImage: './assets/adaptive.png', backgroundColor: '#bdd6a9' },
      // Kot есть в «Поделиться» других программ: текст, ссылка, фото и любые файлы, по одному и по нескольку (Given.kt)
      intentFilters: ['SEND', 'SEND_MULTIPLE'].map((action) => ({ action, category: 'DEFAULT', data: { mimeType: '*/*' } }))
    },
    // Короткие пути ~/ и @/ разбирает metro.config.js: по tsconfig.json вышло бы, что react — это его типы
    experiments: { tsconfigPaths: false },
    plugins: [
      [
        'expo-build-properties',
        {
          android: {
            // Android 10: раньше не работает движок Bare
            minSdkVersion: 29,
            // Библиотека движка собрана этой версией Kotlin
            kotlinVersion: '2.4.20',
            // Телефоны и эмулятор
            buildArchs: ['arm64-v8a', 'x86_64'],
            extraMavenRepos: ['https://www.jitpack.io']
          }
        }
      ],
      './plugins/gradle'
    ]
  }
}
