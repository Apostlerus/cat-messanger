// Самопроверка, проход 10: новогоднее оформление. Вызывается из scripts/selftest.js; отдельно — npm run selftest -- newyear
//
// Окно живёт в нужный день: часы его страницы переставлены (scripts/clock.js), и полночь в нём наступает сама.
// Проверяется, что оформление приходит и уходит вовремя, слушается выключателей, не трогает выбранный человеком фон,
// ничего не закрывает и что салют один. Как оно выглядит, смотрят на снимках (scripts/parity, сцены newyear-…).
const crypto = require('crypto')
const { encodeAddress } = require('../core/codec')
const { sleep } = require('../test/helpers')

const NAMES = ['n1']

module.exports = async function newYearPass({ report, launch, create, stop, q }) {
  const app = launch('n1')
  await app.ready
  // Что новогоднего сейчас в окне. Слои названы так, как в стилях: snow, drift, garland, glow
  const scene = () =>
    app.eval(`(() => {
      const winter = ${q('winter')}
      const named = (name) => (winter === null ? 0 : [...winter.children].filter((el) => new RegExp('_' + name + '_').test(el.className)).length)
      return {
        season: document.documentElement.dataset.season || null,
        winter: winter !== null,
        still: winter !== null && /_still_/.test(winter.className),
        snow: named('snow'),
        drift: named('drift'),
        garland: named('garland'),
        glow: named('glow'),
        shots: named('shot'),
        manul: ${q('new-year-manul')} !== null,
        greeting: [...document.querySelectorAll('h2')].map((el) => el.textContent).find((text) => /С наступающим|С Новым годом/.test(text)) || null,
        wallpaper: getComputedStyle(document.documentElement).getPropertyValue('--wallpaper').trim()
      }
    })()`)
  // Ждёт, пока в окне не станет так. Возвращает последнее увиденное
  const wait = async (test, timeout = 15000) => {
    for (const end = Date.now() + timeout; ; await sleep(100)) {
      const now = await scene()
      if (test(now) || Date.now() > end) return now
    }
  }
  const shown = (now) => JSON.stringify({ ...now, wallpaper: now.wallpaper.slice(0, 60) })
  const ordinary = (now) => now.season === null && !now.winter && !now.manul && now.greeting === null
  const recall = (key) => app.eval(`localStorage.getItem('${key}')`)
  // Окно заново в другой день. Пустое место на месте чата заполняется, когда чаты прочитаны
  const live = async (at, options) => {
    await app.clock(at, options)
    await app.waitFor(`!!${q('empty')}`, 'пустое место')
  }
  const openLook = async () => {
    await app.openMenu()
    await app.click('settings-button')
    await app.clickSel('[data-testid="settings-tab"][data-section="look"]')
    await app.waitFor(`(${q('settings')} || { dataset: {} }).dataset.section === 'look' && !!${q('settings-language')}`, 'раздел «Оформление»')
  }
  const close = async () => {
    await app.click('dialog-close')
    await app.waitFor(`!${q('dialog')}`, 'настройки закрыты')
  }
  const isOn = (testId) => app.eval(`(${q(testId)} || document.body).getAttribute('aria-checked') === 'true'`)
  const openSaved = async () => {
    await app.clickSel('[data-testid="chat-item"][data-title="Сохранённые"]')
    await app.waitFor(`!!${q('feed')} && !!${q('composer-input')}`, '«Сохранённые» открыты')
  }

  report.step('Новый год. 1. Первый запуск в праздничный день')
  await app.eval(`localStorage.removeItem('kot.newyear')`)
  await app.clock('2026-12-25T12:00', { ready: 'setup-create' })
  const first = await scene()
  report.check('первый экран: снег, сугроб и манул над карточкой, без гирлянды', first.season === 'new-year' && first.snow === 3 && first.drift === 1 && first.garland === 0 && first.manul, shown(first))
  await app.shot('10-n1-first')
  await create(app)
  await app.waitFor(`!!${q('start-join')}`, 'карточка «Начните первый чат»')
  const start = await scene()
  report.check('чатов ещё нет: манул над «Начните первый чат», а поздравления нет', start.manul && start.garland === 1 && start.greeting === null, shown(start))
  await app.click('saved-row')
  await app.waitFor(`!!${q('feed')} && !!${q('composer-input')}`, '«Сохранённые» открыты')
  await app.send('Мандарины')
  await app.waitMessage('Мандарины')
  // Поздравление стоит на месте чата, когда чаты есть. Этому человеку выдуман адрес: ждать его не надо
  const person = encodeAddress(crypto.randomBytes(32))
  await app.eval(`window.bridge.request('chats.create', { address: '${person}' })`)
  await app.waitFor(`!!document.querySelector('[data-testid="chat-item"][data-peer="${person}"]')`, 'чат с человеком')

  report.step('Новый год. 2. До 23 декабря и в полночь')
  await live('2026-12-22T12:00')
  const before = await scene()
  await openLook()
  const early = await app.has('new-year-switch')
  await close()
  report.check('22 декабря всё обычное, выключателей в настройках нет', ordinary(before) && !early, shown(before))
  await live('2026-12-22T23:59:56')
  const minute = await scene()
  const came = await wait((now) => now.season !== null)
  report.check('в полночь оформление пришло само, окно не трогали', ordinary(minute) && came.season === 'new-year' && came.snow === 3 && came.garland === 1 && came.glow === 3, shown(minute) + ' → ' + shown(came))
  report.check('чат не выбран: «С наступающим!» и манул, фон зимний', came.greeting === 'С наступающим!' && came.manul && came.wallpaper !== before.wallpaper, shown(came))
  await app.shot('10-n1-empty')

  report.step('Новый год. 3. В чате')
  await openSaved()
  await app.waitMessage('Мандарины')
  const chat = await scene()
  report.check('в чате снег, сугроб и гирлянда, манула нет', chat.snow === 3 && chat.drift === 1 && chat.garland === 1 && !chat.manul && chat.greeting === null, shown(chat))
  const under = await app.eval(`(() => {
    const winter = ${q('winter')}
    const at = (box, x, y) => document.elementFromPoint(box.left + box.width * x, box.top + box.height * y)
    const message = document.querySelector('[data-testid="message-text"]')
    const place = winter.getBoundingClientRect()
    return { message: message.contains(at(message.getBoundingClientRect(), 0.5, 0.5)), garland: !winter.contains(at(place, 0.5, 0.01)), drift: !winter.contains(at(place, 0.5, 0.99)) }
  })()`)
  report.check('сообщение поверх оформления, нажатий оно не ловит', under.message && under.garland && under.drift, JSON.stringify(under))
  await app.shot('10-n1-chat')
  await app.focus(false)
  const away = await wait((now) => now.still, 5000)
  await app.focus(true)
  const back = await wait((now) => !now.still, 5000)
  report.check('снег стоит, пока в окно не смотрят', away.still && !back.still && back.winter)

  report.step('Новый год. 4. Выключатели и свой фон')
  await openLook()
  report.check('в настройках оба выключателя, оба включены', (await isOn('new-year-switch')) && (await isOn('new-year-snow')))
  await app.shot('10-n1-settings')
  await app.click('new-year-snow')
  const dry = await wait((now) => now.snow === 0, 5000)
  report.check('снег выключен: гирлянда и сугроб остались', dry.snow === 0 && dry.garland === 1 && dry.drift === 1 && (await recall('kot.newyear.snow')) === 'off', shown(dry))
  await app.click('new-year-snow')
  await app.clickSel('[data-testid="wallpaper"][data-id="sea"]')
  const sea = await wait((now) => now.wallpaper !== dry.wallpaper, 5000)
  await app.click('new-year-switch')
  const off = await wait((now) => !now.winter, 5000)
  report.check('всё выключено: ни снега, ни гирлянды', ordinary(off) && (await recall('kot.newyear')) === 'off', shown(off))
  report.check('свой фон «Море» один и тот же с оформлением и без него, снег с гирляндой на нём есть', sea.wallpaper === off.wallpaper && sea.snow === 3 && sea.garland === 1, shown(sea))
  await app.clickSel('[data-testid="wallpaper"][data-id="theme"]')
  const plain = await wait((now) => now.wallpaper !== off.wallpaper, 5000)
  report.check('фон «Как у темы» без оформления обычный', plain.wallpaper === before.wallpaper, plain.wallpaper.slice(0, 80))
  await close()
  await live('2026-12-26T12:00')
  const kept = await scene()
  report.check('выключено и после загрузки заново', ordinary(kept), shown(kept))
  await openLook()
  await app.click('new-year-switch')
  const again = await wait((now) => now.winter, 5000)
  await close()
  report.check('включили — вернулось сразу, вместе со снегом', again.season === 'new-year' && again.snow === 3, shown(again))

  report.step('Новый год. 5. Полночь 31 декабря')
  await live('2026-12-31T23:59:54')
  const eve = await scene()
  await openSaved()
  const quiet = await scene()
  const show = await wait((now) => now.shots > 0, 20000)
  report.check('салют начался сам, до полуночи его не было', eve.greeting === 'С наступающим!' && eve.shots === 0 && quiet.shots === 0 && show.shots === 14, shown(quiet) + ' → ' + shown(show))
  await sleep(1200)
  await app.shot('10-n1-show')
  const over = await wait((now) => now.shots === 0, 20000)
  report.check('салют кончился, оформление осталось', over.shots === 0 && over.garland === 1 && (await recall('kot.newyear.show')) === '2027', shown(over))
  await live('2027-01-01T00:20')
  const twice = await wait((now) => now.shots > 0, 2000)
  report.check('в ту же ночь второго салюта нет, поздравление новое', twice.shots === 0 && twice.greeting === 'С Новым годом!', shown(twice))
  // Забыть, что салют был. Пока прежняя страница закрывается, в неё не смотрят: иначе она начала бы его сама
  const forget = async () => {
    await app.focus(false)
    await app.eval(`localStorage.removeItem('kot.newyear.show')`)
  }
  await forget()
  await live('2027-01-01T00:20', { seen: false })
  const hidden = await wait((now) => now.shots > 0, 1500)
  await app.focus(true)
  const seen = await wait((now) => now.shots > 0, 3000)
  report.check('Kot в полночь был спрятан: салют подождал, пока на окно взглянут', hidden.shots === 0 && seen.shots === 14, shown(hidden) + ' → ' + shown(seen))
  await forget()
  await live('2027-01-01T01:05')
  const late = await wait((now) => now.shots > 0, 1500)
  report.check('но не дольше часа', late.shots === 0 && late.winter && (await recall('kot.newyear.show')) === null, shown(late))

  report.step('Новый год. 6. 10 января')
  await live('2027-01-09T23:59:55')
  const last = await scene()
  const gone = await wait((now) => now.season === null)
  report.check('9 января ещё праздник, а в полночь Kot сам стал обычным', last.winter && last.greeting === 'С Новым годом!' && ordinary(gone) && gone.wallpaper === before.wallpaper, shown(last) + ' → ' + shown(gone))
  await openLook()
  report.check('и выключателей в настройках больше нет', !(await app.has('new-year-switch')))
  await close()
  // Компьютер проспал полночь: часы ушли вперёд, а окно об этом не знает, пока в него не вернулись
  await app.focus(false)
  await app.eval(`{ const Old = Date, at = new Old('2027-12-24T10:00').getTime() - Old.now(); globalThis.Date = class extends Old { constructor(...a) { if (a.length > 0) super(...a); else super(Old.now() + at) } static now() { return Old.now() + at } }; true }`)
  await app.focus(true)
  const woke = await wait((now) => now.season !== null, 5000)
  report.check('компьютер проспал 23 декабря: вернулись в окно — оформление есть', woke.season === 'new-year' && woke.greeting === 'С наступающим!', shown(woke))

  await stop(app)
}

module.exports.NAMES = NAMES
