// Образцы для проверки телефона (scripts/androidtest.js) и разбор того, что телефон прислал. Нужен движок Chromium:
// на компьютере картинки рисует и голосовые пишет и играет он. Окна не видно, микрофон и колонки не включаются.
//
//   electron scripts/androidmedia.js make <папка>      photo.jpg — снимок 4000×3000, video.webm — секунда видео,
//                                                      voice.webm — голосовое в 6 секунд: три секунды тона 440 Гц
//                                                      и три — 880 Гц
//   electron scripts/androidmedia.js voice <файл>      играет ли файл и что в нём: { duration, seeked, tones }
//   electron scripts/androidmedia.js picture <файл>    { width, height, corners } — цвета четырёх углов
//   electron scripts/androidmedia.js gray <файл>       { width, height, data } — яркость точек, по байту, строкой base64
const { app, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')

// Работает внутри страницы
const page = {
  async photo() {
    const canvas = document.createElement('canvas')
    canvas.width = 4000
    canvas.height = 3000
    const c = canvas.getContext('2d')
    const colors = ['#d02020', '#20a020', '#2040d0', '#e0c020'] // углы: левый верхний, правый верхний, левый нижний, правый нижний
    colors.forEach((color, i) => {
      c.fillStyle = color
      c.fillRect((i % 2) * 2000, Math.floor(i / 2) * 1500, 2000, 1500)
    })
    c.fillStyle = '#ffffff'
    c.font = '400px sans-serif'
    c.fillText('КОТ', 1500, 1600)
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
  },
  async video() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 320
    const c = canvas.getContext('2d')
    const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/webm;codecs=vp8' })
    const chunks = []
    recorder.ondataavailable = (evt) => chunks.push(evt.data)
    recorder.start()
    for (let i = 0; i < 20; i++) {
      c.fillStyle = `hsl(${i * 18} 80% 50%)`
      c.fillRect(0, 0, 320, 320)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    await new Promise((resolve) => {
      recorder.onstop = resolve
      recorder.stop()
    })
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer())
    let text = ''
    for (const byte of bytes) text += String.fromCharCode(byte)
    return btoa(text)
  },
  async voice() {
    const context = new AudioContext()
    const to = context.createMediaStreamDestination()
    const tone = context.createOscillator()
    const gain = context.createGain()
    gain.gain.value = 0.4
    tone.connect(gain).connect(to)
    const recorder = new MediaRecorder(to.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 32000 })
    const chunks = []
    recorder.ondataavailable = (evt) => chunks.push(evt.data)
    tone.frequency.setValueAtTime(440, context.currentTime)
    tone.start()
    recorder.start(1000)
    await new Promise((resolve) => setTimeout(resolve, 3000))
    tone.frequency.setValueAtTime(880, context.currentTime)
    await new Promise((resolve) => setTimeout(resolve, 3000))
    await new Promise((resolve) => {
      recorder.onstop = resolve
      recorder.stop()
    })
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer())
    let text = ''
    for (const byte of bytes) text += String.fromCharCode(byte)
    return btoa(text)
  },
  async listen(data) {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const context = new AudioContext()
    const audio = await context.decodeAudioData(bytes.slice().buffer)
    const samples = audio.getChannelData(0)
    // Высота тона — по числу переходов через ноль за полсекунды
    const toneAt = (second) => {
      const from = Math.round(second * audio.sampleRate)
      const part = samples.subarray(from, from + audio.sampleRate / 2)
      let crossed = 0
      for (let i = 1; i < part.length; i++) if (part[i - 1] < 0 !== part[i] < 0) crossed++
      return Math.round(crossed / 2 / (part.length / audio.sampleRate))
    }
    const tones = []
    for (let at = 0.5; at + 0.5 <= audio.duration; at += 1) tones.push(toneAt(at))
    // Так голосовое играет окно: <audio> по адресу blob:
    const el = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/webm' })))
    el.muted = true
    await new Promise((resolve, reject) => {
      el.oncanplay = resolve
      el.onerror = () => reject(new Error('audio: ' + el.error.message))
    })
    el.currentTime = audio.duration / 2
    await new Promise((resolve) => (el.onseeked = resolve))
    await el.play()
    await new Promise((resolve) => setTimeout(resolve, 400))
    return { duration: audio.duration, shown: el.duration, seeked: el.currentTime > audio.duration / 2, tones }
  },
  async gray(data) {
    const bitmap = await createImageBitmap(await (await fetch('data:image/*;base64,' + data)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const c = canvas.getContext('2d')
    c.drawImage(bitmap, 0, 0)
    const { data: points } = c.getImageData(0, 0, bitmap.width, bitmap.height)
    let text = ''
    for (let i = 0; i < points.length; i += 4) text += String.fromCharCode(points[i + 1])
    return { width: bitmap.width, height: bitmap.height, data: btoa(text) }
  },
  async look(data) {
    const bitmap = await createImageBitmap(await (await fetch('data:image/*;base64,' + data)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const c = canvas.getContext('2d')
    c.drawImage(bitmap, 0, 0)
    const at = (x, y) => Array.from(c.getImageData(Math.round(x * bitmap.width), Math.round(y * bitmap.height), 1, 1).data.slice(0, 3))
    // left — вдоль левого края сверху вниз
    return { width: bitmap.width, height: bitmap.height, corners: [at(0.05, 0.05), at(0.95, 0.05), at(0.05, 0.95), at(0.95, 0.95)], left: Array.from({ length: 50 }, (_, i) => at(0.05, (i + 0.5) / 50)) }
  }
}

app.whenReady().then(async () => {
  const [mode, target] = process.argv.slice(2)
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } })
  await win.loadURL('about:blank')
  const run = (fn, ...args) => win.webContents.executeJavaScript('({' + page[fn].toString() + '}).' + fn + '(' + args.map((one) => JSON.stringify(one)).join(',') + ')')
  try {
    if (mode === 'make') {
      fs.mkdirSync(target, { recursive: true })
      fs.writeFileSync(path.join(target, 'photo.jpg'), Buffer.from(await run('photo'), 'base64'))
      fs.writeFileSync(path.join(target, 'video.webm'), Buffer.from(await run('video'), 'base64'))
      fs.writeFileSync(path.join(target, 'voice.webm'), Buffer.from(await run('voice'), 'base64'))
    } else console.log(JSON.stringify(await run({ voice: 'listen', gray: 'gray' }[mode] || 'look', fs.readFileSync(target, 'base64'))))
    app.exit(0)
  } catch (err) {
    console.error(err.message)
    app.exit(1)
  }
})
