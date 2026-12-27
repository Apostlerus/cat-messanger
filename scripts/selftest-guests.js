// Самопроверка, проход 7: «Пригласить в Kot». Вызывается из scripts/selftest.js; отдельно — npm run selftest -- guests
//
// Три экземпляра: Анна приглашает, Вера и Марк просятся к ней. Друг с другом они не знакомы. Кто кого вправе впустить,
// что уходит по сети и как ведёт себя второе своё устройство, проверено в ядре (test/guests.js), здесь — то, что видит
// и нажимает человек. Буфер обмена проверка не трогает: приглашение читает с экрана и с QR-кода.
const { sleep } = require('../test/helpers')

const PEOPLE = { m1: 'Анна', m2: 'Вера', m3: 'Марк' }

module.exports = async function guestsPass({ report, launch, create, stop, q, chatItem }) {
  report.step('Пригласить в Kot. 1. Одно приглашение на всех')
  const open = async (id) => {
    const app = launch(id)
    const { address } = await create(app)
    await app.waitFor(`!!${q('menu-button')}`, 'окно открыто')
    await app.menu('my-name-button')
    await app.type('my-name-input', PEOPLE[id])
    await app.saveName()
    return { app, address }
  }
  const [{ app: anna, address: annaIs }, { app: vera, address: veraIs }, { app: mark, address: markIs }] = [await open('m1'), await open('m2'), await open('m3')]
  const there = (app, testId, what, timeout = 60000) => app.waitFor(`!!${q(testId)}`, what, timeout).catch(() => false)
  const away = (app, testId, what, timeout = 20000) => app.waitFor(`!${q(testId)}`, what, timeout).catch(() => false)

  await anna.menu('invite-button')
  report.check('приглашения ещё нет: окно предлагает создать', (await there(anna, 'kot-invite-make', 'кнопка «Создать приглашение»', 10000)) === true && !(await anna.has('kot-invite')))
  await anna.click('kot-invite-make')
  await anna.waitFor(`!!${q('kot-invite')}`, 'приглашение')
  const invite = await anna.eval(`${q('kot-invite')}.textContent`)
  report.check('приглашение — 104 знака', /^[a-z0-9]{104}$/.test(invite), invite.slice(0, 16))
  const code = await anna.qrImage('kot-invite-qr')
  report.check('в QR-коде то же приглашение', code.text === invite, code.modules + ' клеток')
  await anna.click('kot-invite-qr')
  await anna.click('qr-show-copy')
  const taken = await anna.waitFor(`(${q('qr-show-copy')} || {}).textContent === 'Скопировано'`, 'код скопирован картинкой', 10000).catch(() => false)
  const { copied } = await anna.command({ cmd: 'files' })
  // Клетка — 12 точек, вокруг белая рамка в четыре клетки
  const side = (code.modules + 8) * 12
  report.check('QR-код можно скопировать картинкой', taken === true && copied.length === 1 && copied[0].width === side && copied[0].height === side, JSON.stringify(copied))
  await anna.click('qr-show-done')
  await anna.shot('7-m1-invite')
  await anna.click('dialog-close')

  report.step('Пригласить в Kot. 2. Гость просится, хозяйка принимает')
  await vera.menu('join-button')
  await vera.type('join-invite', 'Приглашаю в Kot!\n\n' + invite)
  await vera.click('join-submit')
  report.check('гостю сказано, что просьба отправлена', (await there(vera, 'join-asked', 'просьба отправлена', 20000)) === true)
  await vera.click('join-asked-done')
  report.check('у гостя над списком видно, чьего ответа он ждёт', (await there(vera, 'ask', 'своя просьба', 10000)) === true)
  const asks = await anna.waitFor(`(${q('guest-name')} || {}).textContent`, 'просьба у хозяйки', 60000).catch(() => '')
  report.check('хозяйка видит, кто хочет написать', asks === 'Вера хочет написать вам', asks)
  report.check('без её согласия чата нет ни у кого', !(await anna.eval(`!!document.querySelector('${chatItem(veraIs)}')`)) && !(await vera.eval(`!!document.querySelector('${chatItem(annaIs)}')`)))
  const shot = await anna.shot('7-m1-guest')
  report.check('снимок окна с просьбой не пустой', shot.colors > 8, 'цветов ' + shot.colors)
  await anna.click('guest-accept')
  const opened = await anna.waitFor(`(${q('chat-state')} || { dataset: {} }).dataset.state === 'ready'`, 'чат с гостем открыт', 20000).catch(() => false)
  report.check('приняли — чат с гостем открылся, просьбы над списком нет', opened === true && (await away(anna, 'guest', 'просьба ушла')) === true)
  const inside = await vera.waitFor(`!!document.querySelector('${chatItem(annaIs)}')`, 'чат у гостя', 60000).catch(() => false)
  report.check('у гостя чат появился сам, и ожидание убрано', inside === true && (await away(vera, 'ask', 'своя просьба ушла')) === true)
  await vera.clickSel(chatItem(annaIs), 20000)
  await vera.waitFor(`(${q('chat-state')} || { dataset: {} }).dataset.state === 'ready'`, 'чат у гостя готов', 60000)
  await vera.send('Спасибо, что приняли')
  const came = await anna.waitFor(`[...document.querySelectorAll('[data-testid="message"]')].some((el) => el.textContent.includes('Спасибо, что приняли'))`, 'сообщение гостя', 40000).catch(() => false)
  report.check('гость написал, сообщение дошло', came === true)

  report.step('Пригласить в Kot. 3. Отказ и отключённое приглашение')
  await mark.menu('join-button')
  const scanned = await mark.scanImage('join-scan', code.png)
  report.check('приглашение читается с QR-кода', scanned && (await mark.eval(`${q('join-invite')}.value`)) === invite)
  await mark.click('join-submit')
  await mark.click('join-asked-done')
  const second = await anna.waitFor(`(${q('guest-name')} || {}).textContent`, 'вторая просьба', 60000).catch(() => '')
  report.check('по тому же приглашению просится и второй человек', second === 'Марк хочет написать вам', second)
  await anna.click('guest-decline')
  const gone = await away(anna, 'guest', 'просьба ушла')
  await sleep(2000)
  report.check('отклонили — просьбы нет, чата нет, а гостю об отказе не сказано', gone === true && !(await anna.eval(`!!document.querySelector('${chatItem(markIs)}')`)) && (await mark.has('ask')))
  await mark.click('ask-cancel')
  report.check('гость может убрать свою просьбу', (await away(mark, 'ask', 'просьба убрана')) === true)
  await anna.menu('invite-button')
  await anna.click('kot-invite-stop')
  await anna.click('kot-invite-stop-yes')
  report.check('приглашение отключено: окно снова предлагает создать', (await there(anna, 'kot-invite-make', 'кнопка «Создать приглашение»', 10000)) === true && !(await anna.has('kot-invite')))
  await anna.click('dialog-close')
  await mark.menu('join-button')
  await mark.type('join-invite', invite)
  await mark.click('join-submit')
  await mark.click('join-asked-done')
  await sleep(6000)
  report.check('по отключённому приглашению просьба не приходит', !(await anna.has('guest')))

  for (const app of [anna, vera, mark]) await stop(app)
}
module.exports.NAMES = Object.keys(PEOPLE)
