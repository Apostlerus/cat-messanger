// Лицензии библиотек, из которых собран Kot для Android: mobile/licenses/libraries.txt. Файл едет внутри APK
// (scripts/android.js, core).
//
//   node scripts/node22.js scripts/licenses.js           собрать список заново: после смены библиотек
//   node scripts/node22.js scripts/licenses.js --check    не отстал ли он от последней сборки
//
// Список берётся не из package.json, а из самой сборки: что вошло в окно, говорит карта исходников, что в ядро — опись
// kot.bundle, что из библиотек Android — Gradle. Поэтому сначала нужна сборка: scripts/android.js test. Части на C++
// внутри чужих .so ни в одной описи не значатся: они перечислены здесь руками (NATIVE).
const { spawnSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const { ROOT, Refusal, refuse } = require('./release/common')
const { ANDROID } = require('./release/apkkey')

const MOBILE = path.join(ROOT, 'mobile')
const OUT = path.join(MOBILE, 'licenses', 'libraries.txt')
const MAP = path.join(MOBILE, 'android', 'app', 'build', 'intermediates', 'sourcemaps', 'react', 'release', 'index.android.bundle.packager.map')
const BUNDLE = path.join(MOBILE, 'modules', 'kot-core', 'android', 'src', 'main', 'assets', 'kot.bundle')
const APK = path.join(ROOT, 'out', 'android', 'Kot-test.apk')

const WARRANTY = `THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

const mit = (who) => `MIT License

Copyright (c) ${who}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

${WARRANTY}`

const isc = (who) => `ISC License

Copyright (c) ${who}

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`

const bsd3 = (who, holder) => `Copyright (c) ${who}
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

    * Redistributions of source code must retain the above copyright
      notice, this list of conditions and the following disclaimer.
    * Redistributions in binary form must reproduce the above
      copyright notice, this list of conditions and the following disclaimer
      in the documentation and/or other materials provided with the
      distribution.
    * Neither the name of ${holder} nor the names of its
      contributors may be used to endorse or promote products derived from
      this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`

const BOOST = `Boost Software License - Version 1.0 - August 17th, 2003

Permission is hereby granted, free of charge, to any person or organization
obtaining a copy of the software and accompanying documentation covered by
this license (the "Software") to use, reproduce, display, distribute,
execute, and transmit the Software, and to prepare derivative works of the
Software, and to permit third-parties to whom the Software is furnished to
do so, all subject to the following:

The copyright notices in the Software and this entire statement, including
the above license grant, this restriction and the following disclaimer,
must be included in all copies of the Software, in whole or in part, and
all derivative works of the Software, unless such copies or derivative
works are solely in the form of machine-executable object code generated by
a source language processor.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE, TITLE AND NON-INFRINGEMENT. IN NO EVENT
SHALL THE COPYRIGHT HOLDERS OR ANYONE DISTRIBUTING THE SOFTWARE BE LIABLE
FOR ANY DAMAGES OR OTHER LIABILITY, WHETHER IN CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.`

const APACHE = 'Apache-2.0'
const META = 'Meta Platforms, Inc. and affiliates.'

// Тексты лицензий частей Chromium и Node: Electron привозит их с собой
let chromium = null
function fromElectron(title, section = null) {
  if (chromium === null) chromium = fs.readFileSync(path.join(ROOT, 'node_modules', 'electron', 'dist', 'LICENSES.chromium.html'), 'utf8')
  const at = chromium.indexOf('<span class="title">' + title + '</span>')
  if (at === -1) return refuse('В лицензиях Electron больше нет раздела ' + title)
  const text = chromium
    .slice(chromium.indexOf('<pre', at), chromium.indexOf('</pre>', at))
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
  if (section === null) return text.trim()
  const from = text.indexOf('\n- ' + section + ', located at')
  const open = text.indexOf('"""', from)
  if (from === -1 || open === -1) return refuse('В лицензии Node больше нет раздела ' + section)
  return text.slice(open + 3, text.indexOf('"""', open + 3)).replace(/^ {4}/gm, '').trim()
}

// Части на C++. so — в каком файле APK они лежат: появился файл, о котором здесь ни слова, — список отстал
const NATIVE = [
  { name: 'Bare Kit, Bare', by: 'Holepunch Inc', so: ['libbare-kit.so'], license: APACHE },
  { name: 'V8', so: ['libbare-kit.so'], license: 'BSD-3-Clause', text: () => fromElectron('V8 JavaScript Engine') },
  { name: 'ICU', so: ['libbare-kit.so'], license: 'Unicode-3.0', text: () => fromElectron('icu') },
  { name: 'Abseil', by: 'Google', so: ['libbare-kit.so'], license: APACHE },
  { name: 'libuv', so: ['libbare-kit.so'], license: 'MIT', text: () => fromElectron('Node.js', 'libuv') },
  { name: 'RocksDB', by: META, so: ['librocksdb-native'], license: APACHE },
  { name: 'libsodium', so: ['libsodium-native'], license: 'ISC', text: () => isc('2013-2026 Frank Denis <j at pureftpd dot org>') },
  { name: 'LLVM libc++', so: ['libc++_shared.so'], license: 'Apache-2.0 WITH LLVM-exception', text: () => fromElectron('libcxx') },
  { name: 'React Native, Hermes, Yoga, JSI', so: ['libreactnative.so', 'libhermes', 'libjsi.so'], license: 'MIT', text: () => mit(META) },
  { name: 'Folly, fbjni', by: META, so: ['libreactnative.so', 'libfbjni.so'], license: APACHE },
  { name: '{fmt}', so: ['libreactnative.so'], license: 'MIT', text: () => mit('2012 - present, Victor Zverovich and {fmt} contributors') },
  { name: 'glog', so: ['libreactnative.so'], license: 'BSD-3-Clause', text: () => bsd3('2008, Google Inc.', 'Google Inc.') },
  { name: 'Double Conversion', so: ['libreactnative.so'], license: 'BSD-3-Clause', text: () => fromElectron('Google Double Conversion') },
  { name: 'fast_float', so: ['libreactnative.so'], license: 'MIT', text: () => fromElectron('fast_float') },
  { name: 'Boost', so: ['libreactnative.so'], license: 'BSL-1.0', text: () => BOOST },
  { name: 'Fresco', so: ['libimagepipeline.so', 'libnative-imagetranscoder.so', 'libnative-filters.so', 'libgifimage.so', 'libstatic-webp.so'], license: 'MIT', text: () => mit(META) },
  { name: 'libjpeg-turbo', so: ['libnative-imagetranscoder.so', 'libimagepipeline.so'], license: 'IJG AND BSD-3-Clause', text: () => fromElectron('libjpeg-turbo') },
  { name: 'giflib', so: ['libgifimage.so'], license: 'MIT', text: () => mit('1997 Eric S. Raymond') },
  { name: 'Zstandard', so: ['libzstd-kmp.so'], license: 'BSD-3-Clause', text: () => fromElectron('Zstandard') },
  { name: 'Bolts', so: [], license: 'BSD-3-Clause', text: () => bsd3('2013-present, Facebook, Inc.', 'Facebook') },
  { name: 'libwebp', so: ['libstatic-webp.so'], license: 'BSD-3-Clause', text: () => fromElectron('WebP image encoder/decoder') },
  // Звонки. Чужие части WebRTC лежат внутри его же файла
  { name: 'WebRTC', so: ['libjingle_peerconnection_so.so'], license: 'BSD-3-Clause', text: () => fromElectron('WebRTC') },
  { name: 'BoringSSL', so: ['libjingle_peerconnection_so.so'], license: 'Apache-2.0 AND ISC', text: () => fromElectron('BoringSSL') },
  { name: 'libvpx', so: ['libjingle_peerconnection_so.so'], license: 'BSD-3-Clause', text: () => fromElectron('libvpx') },
  { name: 'Opus', so: ['libjingle_peerconnection_so.so'], license: 'BSD-3-Clause', text: () => fromElectron('opus') },
  { name: 'libaom', so: ['libjingle_peerconnection_so.so'], license: 'BSD-2-Clause', text: () => fromElectron('Alliance for Open Media Video Codec') },
  { name: 'dav1d', so: ['libjingle_peerconnection_so.so'], license: 'BSD-2-Clause', text: () => fromElectron('dav1d is an AV1 decoder :)') },
  { name: 'libsrtp', so: ['libjingle_peerconnection_so.so'], license: 'BSD-3-Clause', text: () => fromElectron('libsrtp') },
  { name: 'libyuv', so: ['libjingle_peerconnection_so.so'], license: 'BSD-3-Clause', text: () => fromElectron('libyuv') },
  { name: 'PFFFT', so: ['libjingle_peerconnection_so.so'], license: 'BSD', text: () => fromElectron('PFFFT: a pretty fast FFT.') },
  { name: 'FFT Такуи Ооуры', so: ['libjingle_peerconnection_so.so'], license: 'свободная', text: () => fromElectron('General Purpose FFT (Fast Fourier/Cosine/Sine Transform) Package') },
  { name: 'spl_sqrt_floor', so: ['libjingle_peerconnection_so.so'], license: 'свободная', text: () => fromElectron('spl sqrt floor') },
  { name: 'CRC32C', so: ['libjingle_peerconnection_so.so'], license: 'BSD-3-Clause', text: () => fromElectron('CRC32C') },
  { name: 'JNI Zero', so: ['libjingle_peerconnection_so.so'], license: 'BSD-3-Clause', text: () => fromElectron('JNI Zero') }
]

const read = (file) => fs.readFileSync(file, 'utf8')

// Чей это файл: папка пакета в node_modules или null
function packageOf(file) {
  const parts = file.replace(/\\/g, '/').split('node_modules/')
  if (parts.length < 2) return null
  const last = parts.pop().split('/')
  return parts.join('node_modules/') + 'node_modules/' + last.slice(0, last[0].startsWith('@') ? 2 : 1).join('/')
}

function bundled() {
  const { sources, sections = [] } = JSON.parse(read(MAP))
  const files = (sources || sections.flatMap((one) => one.map.sources)).map((file) => path.join(MOBILE, file))
  // Опись kot.bundle — JSON в самом начале файла
  const bytes = fs.readFileSync(BUNDLE)
  const from = bytes.indexOf('{')
  const names = [...bytes.toString('latin1', from, from + 2 * 1024 * 1024).matchAll(/"(\/node_modules\/[^"]+)":\{/g)].map(([, name]) => path.join(ROOT, name))
  if (names.length === 0) refuse('В kot.bundle не нашлось описи')
  return [...new Set([...files, ...names].map(packageOf).filter((dir) => dir !== null))]
}

// Пакеты npm без файла лицензии: текст у них тот же, что у соседей
const NEIGHBOUR = [
  [/^@react-native\//, () => read(path.join(MOBILE, 'node_modules', 'react-native', 'LICENSE'))],
  [/^@?expo[-/]/, () => read(path.join(MOBILE, 'node_modules', 'expo', 'LICENSE'))],
  [/^qrcode-generator$/, () => read(path.join(ROOT, 'renderer', 'public', 'licenses', 'qrcode-generator.txt'))]
]

function npm() {
  return bundled().map((dir) => {
    const pkg = JSON.parse(read(path.join(dir, 'package.json')))
    const { name, version } = pkg
    const license = typeof pkg.license === 'string' ? pkg.license : null
    const file = fs.readdirSync(dir).find((one) => /^(licen[cs]e|copying)(\.|$)/i.test(one))
    if (license === null) return refuse('У пакета ' + name + ' не названа лицензия')
    const near = NEIGHBOUR.find(([mask]) => mask.test(name))
    const author = (typeof pkg.author === 'object' && pkg.author !== null ? pkg.author.name : pkg.author) || name + ' contributors'
    const text = file !== undefined ? read(path.join(dir, file)) : license === APACHE ? null : near !== undefined ? near[1]() : (license === 'ISC' ? isc : mit)(author)
    return { name, version, license, text: license === APACHE ? null : text }
  })
}

// Библиотеки Java и Kotlin: что вошло, знает Gradle, а под чем они — их описания (pom) в его кэше. Сборка только что была,
// и всё нужное уже на диске: в сеть Gradle не ходит. С сетью, которая пропадает, он терял часть списка и молчал об этом
function maven() {
  const run = spawnSync(process.execPath, [path.join(__dirname, 'android.js'), 'run', path.join(MOBILE, 'android', 'gradlew.bat'), ':app:dependencies', '--configuration', 'releaseRuntimeClasspath', '--console=plain', '-q', '--offline'], {
    cwd: path.join(MOBILE, 'android'),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
  if (run.status !== 0) refuse('Gradle не назвал библиотеки:\n' + run.stderr)
  if (/ FAILED\s*$/m.test(run.stdout)) refuse('Gradle назвал не все библиотеки. Сначала соберите APK: scripts/android.js test')
  const found = new Map()
  for (const line of run.stdout.split('\n')) {
    const match = /--- ([\w.-]+):([\w.-]+)(?::([^\s:]+))?(?: -> (\S+))?/.exec(line)
    if (match === null || line.includes('project :')) continue
    const [, group, name, asked, got] = match
    const version = got === undefined ? asked : got.split(':').pop()
    if (version !== undefined) found.set(group + ':' + name, { group, name, version })
  }
  const cache = path.join(ANDROID, 'gradle', 'caches', 'modules-2', 'files-2.1')
  const pom = ({ group, name, version }) => {
    const dir = path.join(cache, group, name, version)
    if (!fs.existsSync(dir)) return null
    for (const hash of fs.readdirSync(dir)) for (const file of fs.readdirSync(path.join(dir, hash))) if (file.endsWith('.pom')) return read(path.join(dir, hash, file))
    return null
  }
  const tag = (text, name) => (new RegExp('<' + name + '>\\s*([^<]*?)\\s*</' + name + '>').exec(text) || [])[1]
  const licenseOf = (lib) => {
    // Эти приходят не из общего хранилища, а вместе со своими пакетами npm, и лицензия у них та же
    if (/^(expo\.modules|host\.exp\.exponent|com\.facebook\.react)/.test(lib.group)) return 'MIT'
    const text = pom(lib)
    if (text === null) return null
    const licenses = /<licenses>([\s\S]*?)<\/licenses>/.exec(text)
    if (licenses !== null) return tag(licenses[1], 'name') || tag(licenses[1], 'url') || null
    const parent = /<parent>([\s\S]*?)<\/parent>/.exec(text)
    return parent === null ? null : licenseOf({ group: tag(parent[1], 'groupId'), name: tag(parent[1], 'artifactId'), version: tag(parent[1], 'version') })
  }
  return [...found.values()].map((lib) => ({ name: lib.group + ':' + lib.name, version: lib.version, license: licenseOf(lib) }))
}

// Имена библиотек .so в APK
function nativeFiles() {
  const names = new Set()
  for (const [, name] of fs.readFileSync(APK).toString('latin1').matchAll(/lib\/x86_64\/(lib[\w+.-]+?\.so)/g)) names.add(name)
  return [...names].sort()
}

const APACHE_NAMES = /apache/i

function build() {
  for (const file of [MAP, BUNDLE, APK]) if (!fs.existsSync(file)) refuse('Нет ' + path.relative(ROOT, file) + ': сначала соберите scripts/android.js test')
  const js = npm()
  const java = maven()
  const unknown = java.filter(({ license }) => license === null)
  if (unknown.length > 0) refuse('Не нашлась лицензия: ' + unknown.map(({ name, version }) => name + ':' + version).join(', '))
  const own = new Set(js.map(({ name }) => name))
  // Наши собственные и те, что собраны из пакетов npm: их имена — имена пакетов
  const spare = nativeFiles().filter((file) => !NATIVE.some(({ so }) => so.some((one) => file.startsWith(one))))
  const stray = spare.filter((file) => !['bare-', 'fs-native', 'quickbit', 'simdle', 'udx', 'appmodules', 'expo-modules', 'react_codegen', 'rnscreens', 'reactnative', 'androidx', 'image_processing', 'surface_util', 'datastore'].some((mask) => file.includes(mask)))
  if (stray.length > 0) refuse('Чьи это библиотеки, в NATIVE не сказано: ' + stray.join(', '))
  if (!own.has('react-native') || !own.has('hypercore')) refuse('Список пакетов неполный')

  const other = java.filter(({ license }) => !APACHE_NAMES.test(license))
  const texts = new Map()
  const add = (text, title) => {
    const key = text.replace(/\r\n/g, '\n').trim()
    texts.set(key, [...(texts.get(key) || []), title])
  }
  for (const { name, version, text } of js) if (text !== null) add(text, name + ' ' + version)
  for (const { name, text } of NATIVE) if (text !== undefined) add(text(), name)
  const titled = ({ name, version }) => name + ' ' + version
  const lines = (list) => list.map((one) => '  ' + one).join('\n')
  const apache = [...new Set([...js.filter(({ license }) => license === APACHE).map(titled), ...java.filter(({ license }) => APACHE_NAMES.test(license)).map(titled), ...NATIVE.filter(({ license }) => license === APACHE).map(({ name, by }) => name + ' (' + by + ')')])].sort()
  return [
    'Библиотеки, из которых собран Kot для Android, и их лицензии. Список составляет scripts/licenses.js\n',
    '='.repeat(78) + '\nApache License 2.0. Текст — в apache-2.0.txt\n' + '='.repeat(78) + '\n' + lines(apache) + '\n',
    '='.repeat(78) + '\nБиблиотеки Android с другими лицензиями\n' + '='.repeat(78) + '\n' + lines(other.map((one) => titled(one) + ' — ' + one.license).sort()) + '\n',
    // По именам, а не в порядке сборки: он у каждой свой, и список «отставал» бы сам собой
    ...[...texts]
      .map(([text, names]) => [[...new Set(names)].sort().join('\n'), text])
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([names, text]) => '='.repeat(78) + '\n' + names + '\n' + '='.repeat(78) + '\n' + text + '\n')
  ].join('\n')
}

try {
  const text = build()
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(OUT) || read(OUT) !== text) refuse('Список лицензий отстал от сборки: node scripts/node22.js scripts/licenses.js')
    console.log('Список лицензий не отстал от сборки')
  } else {
    fs.writeFileSync(OUT, text)
    console.log('Записано: ' + path.relative(ROOT, OUT) + ', ' + Math.round(text.length / 1024) + ' КБ')
  }
} catch (err) {
  console.error(err instanceof Refusal ? err.message : err.stack)
  process.exit(1)
}
