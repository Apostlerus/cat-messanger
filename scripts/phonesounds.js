// Звуки Kot для телефона: набор тот же, что у окна (renderer/src/shared/sound/tunes.ts), но готовыми файлами WAV.
// Уведомление о сообщении и мелодию звонка играет сам Android, а он умеет брать звук только из файла.
//
//   node scripts/phonesounds.js [папка]   записать их: так смотрят, что вышло. В APK их кладёт scripts/android.js
const fs = require('fs')
const path = require('path')
const ts = require('typescript')

const ROOT = path.join(__dirname, '..')
const RATE = 44100
// Во сколько раз громче, чем в окне. Там звуки нарочно тихие, колонки рядом, а телефон лежит в кармане и громкость
// у него своя. Между собой звуки остаются такими же, как их подобрали на слух
const LOUDER = { message: 2.6, call: 3.5, outgoing: 5 }
const PEAK = 0.95

function tunes() {
  const source = fs.readFileSync(path.join(ROOT, 'renderer', 'src', 'shared', 'sound', 'tunes.ts'), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const module = { exports: {} }
  // Названия звуков здесь не нужны, только они сами
  new Function('module', 'exports', 'require', outputText)(module, module.exports, () => ({ t: (text) => text }))
  return module.exports.TUNES
}

function wav(samples, gain) {
  const body = Buffer.alloc(samples.length * 2)
  samples.forEach((sample, i) => body.writeInt16LE(Math.round(sample * gain * 32767), i * 2))
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + body.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20) // отсчёты как есть
  head.writeUInt16LE(1, 22) // один канал
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(body.length, 40)
  return Buffer.concat([head, body])
}

// Имена файлов — те, по которым их ищет Sounds.kt: kot_message_meow.wav. У звонка и видеозвонка набор один
function writeSounds(folder) {
  fs.rmSync(folder, { recursive: true, force: true })
  fs.mkdirSync(folder, { recursive: true })
  const all = tunes()
  let size = 0
  for (const kind of Object.keys(LOUDER)) {
    for (const tune of all[kind]) {
      const samples = tune.render(RATE)
      const peak = samples.reduce((most, one) => Math.max(most, Math.abs(one)), 0)
      const file = wav(samples, Math.min(LOUDER[kind], PEAK / peak))
      fs.writeFileSync(path.join(folder, `kot_${kind}_${tune.id}.wav`), file)
      size += file.length
    }
  }
  return size
}

module.exports = { writeSounds }

if (require.main === module) {
  const folder = path.resolve(process.argv[2] || path.join(ROOT, '.data', 'phonesounds'))
  console.log(folder + ': ' + (writeSounds(folder) / 1e6).toFixed(1) + ' МБ, файлов ' + fs.readdirSync(folder).length)
}
