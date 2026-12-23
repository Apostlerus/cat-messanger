// Проверка бота (bot/): участника группы без окна.
//
// Люди — ядра приложения, бот — такой, каким его запускают, всё в одном процессе и через местные узлы DHT. Вместо
// GitHub и Jira — подставной сервер на этом же компьютере: он отвечает в том виде, какой описан в их документации.
const http = require('http')
const fs = require('fs')
const path = require('path')
const h = require('./helpers')
const { createSecret } = require('../core/identity')
const { Bot } = require('../bot/bot')
const { Home, checkConfig, hashOf } = require('../bot/config')
const { decode, textOf, clip, line } = require('../bot/format')

const WAIT = 40000
const until = (fn, timeout = WAIT) => h.until(fn, timeout)
const refused = async (fn) => {
  try {
    await fn()
    return ''
  } catch (err) {
    return err.message
  }
}
const iso = (at) => new Date(at).toISOString()

// Подставная служба: answer(url, headers) → { status, data, headers }
async function service(answer) {
  const asked = []
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    asked.push({ path: url.pathname, query: url.searchParams, headers: req.headers })
    const { status = 200, data = null, headers = {} } = answer(url, req.headers)
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
    res.end(status === 304 ? undefined : typeof data === 'string' ? data : JSON.stringify(data))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: 'http://127.0.0.1:' + server.address().port, asked, close: () => new Promise((resolve) => (server.close(resolve), server.closeAllConnections())) }
}

module.exports = async function botCheck(report) {
  // ---------------------------------------------------------------
  report.step('1. Что прислали — в текст')
  report.check('текст как есть, и curl -d, который зовёт его формой', textOf('text/plain', ' Сборка упала \n') === 'Сборка упала' && textOf('application/x-www-form-urlencoded', 'a=1&b=2 упало') === 'a=1&b=2 упало')
  report.check('JSON с полем text, и формой payload=', textOf('application/json; charset=utf-8', '{"text":"раз"}') === 'раз' && textOf('application/x-www-form-urlencoded', 'payload=' + encodeURIComponent('{"text":"два & три"}')) === 'два & три')
  const slack = textOf('application/json', JSON.stringify({ text: '<!here> &lt;b&gt; <https://x.org/1|отчёт> <https://x.org/2> <@U1|Аня> a < b > c' }))
  report.check('разметка Slack: зов, ссылки, знаки', slack === '@here <b> отчёт (https://x.org/1) https://x.org/2 Аня a < b > c', slack)
  const grafana = textOf('application/json', JSON.stringify({ attachments: [{ title: 'Диск', title_link: 'https://g.org', text: 'занят на 95 %', fallback: 'лишнее' }, { fallback: 'запасной' }] }))
  report.check('вложения Slack: заголовок, ссылка, текст', grafana === 'Диск\nhttps://g.org\nзанят на 95 %\nзапасной', grafana)
  report.check('без текста — пусто, не JSON — ошибка', textOf('application/json', '{"a":1}') === '' && textOf('application/json', '[]') === '' && textOf('application/json', 'null') === '' && /не JSON/.test(await refused(async () => textOf('application/json', '{'))))
  const old = Buffer.from([0xd1, 0xe1, 0xee, 0xf0, 0xea, 0xe0]) // «Сборка» в windows-1251: так шлёт curl в Windows
  report.check('русский текст в прежней кодировке Windows читается', decode('application/x-www-form-urlencoded', old) === 'Сборка' && decode('text/plain; charset=windows-1251', old) === 'Сборка' && decode('text/plain; charset=нет', Buffer.from('Сборка')) === 'Сборка' && decode(undefined, Buffer.from('Сборка')) === 'Сборка')
  report.check('знаки, меняющие вид текста, убраны', clip('a\u202eb\u0000c\r\nd') === 'a b c\nd' && line(' две \n строки\t') === 'две строки')
  report.check('длинное обрезано и сказано об этом', clip('я'.repeat(20000)).length <= 8000 && /обрезано/.test(clip('я'.repeat(20000))))

  // ---------------------------------------------------------------
  report.step('2. Настройки')
  const w = await h.world('bot', { guests: { seek: 1500 } })
  const closing = []
  try {
    const a = await w.start('a')
    const b = await w.start('b')
    const c = await w.start('c')
    await a.setName('Анна')
    await b.setName('Борис')
    await c.setName('Чужой')
    const address = (app) => app.profile().address
    const base = { name: 'Дежурный', owners: [address(a)] }
    const wrong = (more) => refused(async () => checkConfig({ ...base, ...more }))
    const source = (more) => wrong({ sources: [{ name: 'x', group: 'Г', ...more }] })
    report.check('без хозяина и с чужой строкой вместо адреса — отказ', /чей это бот/.test(await wrong({ owners: [] })) && /не адрес/.test(await wrong({ owners: ['привет'] })))
    report.check('сам токен в настройки не принимается', /где он лежит/.test(await source({ type: 'github', repo: 'a/b', token: 'ghp_123' })))
    report.check('по http токен не уходит, кроме этого компьютера и разрешённого нарочно', /без https/.test(await source({ type: 'jira', url: 'http://jira.local', jql: 'x', token: 'env:T' })) && (await source({ type: 'jira', url: 'http://jira.local', http: true, jql: 'x', token: 'env:T' })) === '' && (await source({ type: 'jira', url: 'http://127.0.0.1:1', jql: 'x', token: 'env:T' })) === '')
    report.check('чаще раза в минуту не спрашивает, двух одинаковых имён нет', /every/.test(await source({ type: 'github', repo: 'a/b', every: 5 })) && /два/.test(await wrong({ sources: [{ name: 'x', type: 'github', repo: 'a/b', group: 'Г' }, { name: 'x', type: 'github', repo: 'a/c', group: 'Г' }] })))

    report.check('язык: сказан — тот, не сказан — русский, незнакомый — отказ', checkConfig({ ...base, language: 'en' }).language === 'en' && checkConfig(base).language === 'ru' && /ru или en/.test(await wrong({ language: 'de' })))

    const dir = path.join(w.root, 'bot')
    const home = new Home(dir)
    const key = 'key-build'
    const quietKey = 'key-quiet'
    home.create()
    const settings = {
      ...base,
      listen: { host: '127.0.0.1', port: 0 },
      sources: [
        { name: 'сборка', type: 'hook', group: 'Дежурство', key: hashOf(key) },
        { name: 'тихий', type: 'hook', group: 'Дежурство', key: hashOf(quietKey), calls: false }
      ]
    }
    home.writeConfig(settings)
    home.writeSecret(await createSecret())
    report.check('второй раз бота в той же папке не завести', /уже есть/.test(await refused(async () => home.writeSecret('x'))))

    // ---------------------------------------------------------------
    report.step('3. Знакомство: чат только с хозяином')
    const logs = []
    const launch = async () => {
      const bot = new Bot({ dir, bootstrap: w.bootstrap, log: (text) => logs.push(text), core: { ackInterval: 100, guests: { seek: 1500 } } })
      closing.push(bot)
      await bot.start()
      return bot
    }
    let bot = await launch()
    const logged = (piece) => logs.some((text) => text.includes(piece))
    const invite = bot.app.guests.state().invite
    report.check('ждёт хозяина и печатает приглашение', invite !== null && logged(invite))
    const send = (secret, body, { type = 'text/plain', method = 'POST', bearer = false } = {}) =>
      fetch('http://127.0.0.1:' + bot.port + (bearer ? '/hook' : '/hook/' + secret), {
        method,
        headers: { 'Content-Type': type, ...(bearer ? { Authorization: 'Bearer ' + secret } : {}) },
        body: method === 'GET' ? undefined : body
      }).then(async (res) => ({ status: res.status, text: (await res.text()).trim(), after: res.headers.get('retry-after') }))
    await c.acceptInvite(invite)
    await until(() => logged('Просится не хозяин'))
    report.check('чужому с той же ссылкой не отвечает', logged('Просится не хозяин') && (await bot.app.listChats()).length === 0)
    await a.acceptInvite(invite)
    const botAddress = bot.address
    const withBot = async (app) => (await app.listChats()).find((chat) => chat.group === null && chat.peer === botAddress)
    await until(async () => (((await withBot(a)) || {}).last || {}).text !== undefined && /Я бот/.test((await withBot(a)).last.text))
    const met = await withBot(a)
    report.check('хозяину заводит чат сам и говорит, что дальше', met !== undefined && met.peerName === 'Дежурный' && /Позвать людей/.test(met.last.text), met && met.last && met.last.text)
    await until(() => bot.app.guests.state().invite === null)
    report.check('хозяин вошёл — приглашение отключено', bot.app.guests.state().invite === null)

    // ---------------------------------------------------------------
    report.step('4. Группа: вступает, только если зовёт хозяин')
    const early = await send(key, 'рано')
    report.check('бота ещё нет в группе — 503 и почему', early.status === 503 && /не состоит в группе «Дежурство»/.test(early.text), early.text)
    const meet = async (x, y) => {
      const made = await x.createChat(address(y))
      await y.acceptInvite(made.invite)
      await until(async () => (await x.listChats()).find((chat) => chat.id === made.id).peerJoined)
    }
    await meet(a, b)
    const { id: groupA } = await a.groups.create('Дежурство', [address(b), botAddress])
    const invited = async (app) => (await app.listChats()).find((chat) => chat.state === 'invited')
    await until(async () => (await invited(b)) !== undefined)
    await b.groups.answer((await invited(b)).id, true)
    const groupOf = async (app, title = 'Дежурство') => (await app.listChats()).find((chat) => chat.group !== null && chat.group.title === title && chat.state === 'ready')
    await until(async () => (await groupOf(bot.app)) !== undefined && (await groupOf(b)) !== undefined)
    const mine = await groupOf(a)
    report.check('вступил сам, без человека', (await groupOf(bot.app)) !== undefined && logged('Вступаю в группу «Дежурство»'))
    await until(async () => (await groupOf(a)).group.people.some((one) => one.address === botAddress && one.name === 'Дежурный' && /^Бот\./.test(one.about || '')))
    report.check('в составе видно, что это бот и что он всё читает', (await groupOf(a)).group.people.some((one) => one.address === botAddress && one.about === 'Бот. Приносит сообщения служб, видит всю переписку группы'), JSON.stringify(mine.group.people.map((one) => one.about)))

    // ---------------------------------------------------------------
    report.step('5. Сообщения от своих скриптов')
    const feed = async (app, id) => (await app.readFeed(id)).entries.filter((entry) => entry.event === null)
    const idB = (await groupOf(b)).id
    const find = async (app, id, piece) => (await feed(app, id)).find((entry) => entry.text.includes(piece))
    const got = await send(key, 'Сборка 15 упала, @Борис')
    await until(async () => (await find(b, idB, 'Сборка 15')) !== undefined)
    const seen = await find(b, idB, 'Сборка 15')
    report.check('пришло в группу от бота, и Бориса зовёт', got.status === 200 && got.text === 'ok' && seen !== undefined && seen.author === botAddress && seen.call === 'me', JSON.stringify(got))
    await send(key, '{"text":"<!channel> всё пропало"}', { type: 'application/json' })
    await until(async () => (await find(b, idB, 'всё пропало')) !== undefined)
    report.check('<!channel> из Slack зовёт всех', ((await find(b, idB, 'всё пропало')) || {}).call === 'all')
    // Ключ заголовком, а не в адресе
    await send(quietKey, '@all тихо', { bearer: true })
    await until(async () => (await find(b, idB, 'тихо')) !== undefined)
    report.check('источнику запретили звать — @all просто слово', ((await find(b, idB, 'тихо')) || {}).call === null)
    const [strange, empty, got405, big, health] = [await send('no-such', 'x'), await send(key, '  '), await send(key, '', { method: 'GET' }), await send(key, 'x'.repeat(300 * 1024)).catch(() => ({ status: 413 })), await fetch('http://127.0.0.1:' + bot.port + '/').then((res) => res.status)]
    report.check('чужой ключ, пустое, GET, слишком длинное, просто адрес', [strange.status, empty.status, got405.status, big.status, health].join() === '404,400,405,413,404', [strange.status, empty.status, got405.status, big.status, health].join())
    let last
    for (let i = 0; i < 40 && (last === undefined || last.status === 200); i++) last = await send(quietKey, 'поток ' + i)
    report.check('зациклившийся скрипт остановлен: 429 и когда можно снова', last.status === 429 && Number(last.after) > 0 && (await send(key, 'другой источник пишет')).status === 200, last.text)
    report.check('в журнале ни текста, ни ключей', !logged('Сборка 15') && !logged(key) && logged('«сборка» → «Дежурство»'))
    report.check('на диске ключа приёма нет, только отпечаток', !fs.readFileSync(home.config, 'utf8').includes(key))

    // ---------------------------------------------------------------
    report.step('6. Переписка для тех, кто не в сети вместе')
    await a.send(groupA, 'Анна ушла, это для Бориса')
    const picture = Buffer.concat([h.pictureHead('image/png', 40, 30), require('crypto').randomBytes(50000)])
    await w.stop('b')
    await a.sendPicture(groupA, { bytes: picture, mime: 'image/png', width: 40, height: 30, text: 'снимок' })
    await a.sendFile(groupA, { chunks: [Buffer.alloc(300000, 7)], name: 'отчёт.bin', size: 300000, text: 'файл' })
    const idBot = (await groupOf(bot.app)).id
    await until(async () => ((await find(bot.app, idBot, 'файл')) || {}).file?.state === 'ready')
    await until(async () => (await bot.app.readPicture(idBot, (await find(bot.app, idBot, 'снимок')).pos)) !== null)
    await w.stop('a')
    const b2 = await w.start('b')
    await until(async () => (await find(b2, idB, 'файл')) !== undefined)
    report.check('Анна выключена, а Борис получил написанное без него', (await find(b2, idB, 'снимок')) !== undefined && (await find(b2, idB, 'файл')) !== undefined)
    let shown = null
    await until(async () => (shown = await b2.readPicture(idB, (await find(b2, idB, 'снимок')).pos).catch(() => null)) !== null)
    report.check('и картинку, и файл — от бота', shown !== null && Buffer.compare(Buffer.from(shown.bytes), picture) === 0 && (await until(async () => (await find(b2, idB, 'файл')).file.state === 'ready')))

    // ---------------------------------------------------------------
    report.step('7. GitHub')
    const now = Date.now()
    const issue = (number, title, more = {}) => ({ number, title, html_url: 'https://github.com/kot/kot/issues/' + number, user: { login: 'anna' }, created_at: iso(now + number * 1000), closed_at: null, closed_by: null, ...more })
    const hub = { issues: [issue(-900, 'давняя')], releases: [], runs: [], down: null, tag: 1 }
    const github = await service((url, headers) => {
      if (hub.down !== null) return hub.down
      const kind = url.pathname.split('/').pop()
      const etag = '"' + kind + hub.tag + '"'
      if (headers['if-none-match'] === etag) return { status: 304, headers: { ETag: etag } }
      return { data: kind === 'runs' ? { workflow_runs: hub.runs } : hub[kind], headers: { ETag: etag } }
    })
    closing.push(github)
    fs.writeFileSync(path.join(dir, 'gh.token'), 'secret-1\n')
    const withHub = { ...settings, sources: [...settings.sources, { name: 'kot', type: 'github', repo: 'kot/kot', group: 'Дежурство', token: 'file:gh.token', api: github.url }] }
    home.writeConfig(withHub)
    await bot.reload()
    const poller = (name) => bot.pollers.get(name).poller
    await until(() => (bot.state.told.kot || {}).since !== undefined)
    const count = async () => (await feed(bot.app, idBot)).length
    const before = await count()
    await poller('kot').tick()
    report.check('настройки подхвачены на ходу; прежнее не новость', logged('Настройки перечитаны') && (await count()) === before && bot.state.told.kot !== undefined)
    report.check('спрашивает как велено: токен, версия, все три места', github.asked.slice(0, 3).map((one) => one.path).join() === '/repos/kot/kot/issues,/repos/kot/kot/releases,/repos/kot/kot/actions/runs' && github.asked[0].headers.authorization === 'Bearer secret-1' && github.asked[0].headers['x-github-api-version'] === '2026-03-10' && github.asked[0].query.get('state') === 'all')
    report.check('второй раз — с меткой прошлого ответа', github.asked[3].headers['if-none-match'] === '"issues1"')
    // Новое случается позже, чем бот начал
    const soon = Date.now() + 5000
    hub.issues = [
      issue(7, 'Не открывается @all', { created_at: iso(soon) }),
      issue(8, 'Правка', { pull_request: { merged_at: iso(soon + 1000) }, created_at: iso(now - 9e6), closed_at: iso(soon + 1000), closed_by: { login: 'boris' } }),
      issue(9, 'Лишняя', { created_at: iso(now - 9e6), closed_at: iso(soon + 2000) }),
      ...hub.issues
    ]
    hub.releases = [{ id: 1, tag_name: 'v1.0', name: 'Первый', html_url: 'https://github.com/kot/kot/releases/1', draft: false, prerelease: false, published_at: iso(soon + 3000) }, { id: 2, tag_name: 'черновик', draft: true, published_at: null }]
    hub.runs = [{ id: 5, name: 'CI', conclusion: 'failure', head_branch: 'main', display_title: 'Правка', html_url: 'https://github.com/kot/kot/actions/runs/5', run_attempt: 1, updated_at: iso(soon + 4000) }]
    hub.tag++
    await poller('kot').tick()
    const news = await find(bot.app, idBot, 'kot/kot')
    const lines = news === undefined ? '' : news.text
    report.check('новости одним сообщением, по порядку', ['Новая задача #7 «Не открывается @all» — anna', 'Принят PR #8 «Правка» — boris', 'Закрыта задача #9 «Лишняя»', 'Выпуск v1.0 «Первый»', 'Не прошла сборка «CI», main: Правка'].every((piece, i, all) => lines.includes(piece) && (i === 0 || lines.indexOf(piece) > lines.indexOf(all[i - 1]))), lines)
    report.check('«@all» в названии чужой задачи никого не зовёт', news !== undefined && news.mentions.length === 0)
    const after = await count()
    hub.tag++
    await poller('kot').tick()
    report.check('о рассказанном второй раз не говорит', (await count()) === after)
    hub.issues = Array.from({ length: 30 }, (none, i) => issue(100 + i, 'пачка ' + i, { created_at: iso(soon + 10000 + i * 1000) }))
    hub.tag++
    await poller('kot').tick()
    const pile = (await feed(bot.app, idBot)).at(-1).text
    report.check('много сразу — последние десять и сколько всего', /Новостей 30, вот последние 10/.test(pile) && pile.includes('пачка 29') && !pile.includes('пачка 19»'), pile.slice(0, 80))

    // ---------------------------------------------------------------
    report.step('8. Служба не отвечает')
    hub.down = { status: 403, data: {}, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.round(Date.now() / 1000) + 1800) } }
    const wait = await poller('kot').tick()
    report.check('слишком часто — ждёт, сколько велено', wait > 25 * 60000 && wait <= 31 * 60000 && logged('слишком много запросов (403)'), Math.round(wait / 60000) + ' мин')
    hub.down = { status: 401, data: {} }
    await poller('kot').tick()
    report.check('токен не принят — сказано в журнале', logged('токен не принят'))
    const one = poller('kot')
    one.failedAt = Date.now() - 2 * 3600000
    const a2 = await w.start('a')
    await one.tick()
    await until(async () => /уже час не даёт новостей/.test(((await withBot(a2)).last || {}).text || ''))
    report.check('молчит больше часа — бот пишет хозяину', /«kot» уже час не даёт новостей: токен не принят/.test((await withBot(a2)).last.text), (await withBot(a2)).last.text)
    hub.down = null
    hub.issues = [issue(200, 'после перерыва', { created_at: iso(soon + 90000) })]
    hub.tag++
    await one.tick()
    report.check('ожила — новости за перерыв пришли', (await find(bot.app, idBot, 'после перерыва')) !== undefined && logged('снова отвечает'))
    hub.down = { data: '<html>' }
    report.check('вместо ответа страница — ошибка, а не падение', (await one.tick()) > 0 && logged('ответ — не JSON'))
    hub.down = null

    // ---------------------------------------------------------------
    report.step('9. Jira')
    const task = (key, summary, created, moves = []) => ({
      key,
      fields: { summary, status: { name: 'x' }, issuetype: { name: 'Ошибка' }, reporter: { displayName: 'Анна' }, created },
      changelog: { histories: moves.map(([id, at, from, to]) => ({ id, created: at, author: { displayName: 'Борис' }, items: [{ field: 'assignee' }, { field: 'status', fromString: from, toString: to }] })) }
    })
    // Пояс без двоеточия, как у Jira
    const local = (at) => iso(at + 7 * 3600000).replace('Z', '+0700')
    const tasks = { issues: [task('KOT-1', 'старая', local(now - 9e6), [['1', local(now - 8e6), 'Новая', 'В работе']])] }
    const jira = await service(() => ({ data: tasks }))
    closing.push(jira)
    process.env.KOT_TEST_JIRA = 'secret-2'
    home.writeConfig({
      ...withHub,
      sources: [
        ...withHub.sources,
        { name: 'своя', type: 'jira', url: jira.url + '/jira/', jql: 'project = KOT ORDER BY created', group: 'Дежурство', token: 'env:KOT_TEST_JIRA' },
        { name: 'облако', type: 'jira', url: jira.url, jql: 'project = KOT', group: 'Дежурство', token: 'env:KOT_TEST_JIRA', email: 'bot@example.org' }
      ]
    })
    await bot.reload()
    await until(() => (bot.state.told['своя'] || {}).since !== undefined && (bot.state.told['облако'] || {}).since !== undefined)
    const asked = (cloud) => jira.asked.find((item) => item.path.includes('/3/') === cloud)
    report.check('своя: адрес, личный токен, условие человека цело', asked(false).path === '/jira/rest/api/2/search' && asked(false).headers.authorization === 'Bearer secret-2' && /^\(project = KOT\) AND updated >= "-\d+m" ORDER BY updated DESC$/.test(asked(false).query.get('jql')), asked(false).query.get('jql'))
    report.check('облачная: новый адрес, почта и токен', asked(true).path === '/rest/api/3/search/jql' && asked(true).headers.authorization === 'Basic ' + Buffer.from('bot@example.org:secret-2').toString('base64') && asked(true).query.get('expand') === 'changelog')
    home.writeConfig({ ...home.rawConfig(), sources: [...home.rawConfig().sources, { name: 'ничья', type: 'github', repo: 'kot/kot', group: 'Такой нет', api: github.url }] })
    const hubAsked = () => github.asked.filter((one) => one.headers.authorization === undefined).length
    await bot.reload()
    await until(() => logged('«ничья» ждёт'))
    await poller('ничья').tick()
    report.check('группы ещё нет — службу не спрашивает, а в журнале сказано один раз', hubAsked() === 0 && logs.filter((text) => text.includes('«ничья» ждёт. Бот не состоит в группе «Такой нет»')).length === 1)
    const later = Date.now() + 5000
    tasks.issues = [task('KOT-2', 'Не входит', local(later)), task('KOT-1', 'старая', local(now - 9e6), [['2', local(later + 1000), 'В работе', 'Готово'], ['1', local(now - 8e6), 'Новая', 'В работе']])]
    await poller('своя').tick()
    const jiraNews = ((await find(bot.app, idBot, 'KOT-2')) || {}).text || ''
    report.check('новая задача и смена состояния, со ссылками', jiraNews === '🆕 KOT-2 «Не входит» (Ошибка, Анна)\n' + jira.url + '/jira/browse/KOT-2\n\n➡️ KOT-1 «старая»: В работе → Готово (Борис)\n' + jira.url + '/jira/browse/KOT-1', jiraNews)

    // ---------------------------------------------------------------
    report.step('10. Перезапуск, чужие и передача группы')
    await bot.close()
    const known = bot.state.told.kot.since
    logs.length = 0
    bot = await launch()
    await until(async () => (await groupOf(bot.app)) !== undefined)
    report.check('после перезапуска тот же бот помнит, о чём рассказал', bot.address === botAddress && bot.state.told.kot.since >= known && bot.app.guests.state().invite === null)
    // Группа узнаётся не по названию, а по себе самой: одноимённая чужая сообщений не получит
    const idA = (await groupOf(a2)).id
    await a2.groups.rename(idA, 'Старое дежурство')
    await until(async () => (await groupOf(bot.app, 'Старое дежурство')) !== undefined)
    const other = await a2.groups.create('Дежурство', [botAddress])
    await until(async () => (await groupOf(bot.app)) !== undefined)
    await send(key, 'после переименования')
    report.check('группу переименовали, рядом завели одноимённую — сообщения идут в прежнюю', (await find(bot.app, idBot, 'после переименования')) !== undefined && (await feed(bot.app, (await groupOf(bot.app)).id)).length === 0)
    report.check('настройки с ошибкой не роняют: работает по прежним', (fs.writeFileSync(home.config, '{'), await bot.reload(), logged('Новые настройки не приняты')) && (await send(key, 'живой')).status === 200)
    await a2.groups.leave(idA, botAddress)
    await until(async () => (await b2.listChats()).some((chat) => chat.group !== null && chat.group.title === 'Старое дежурство' && chat.group.leading))
    report.check('ведущая вышла, отдав группу боту, — он передал её человеку', (await b2.listChats()).some((chat) => chat.group !== null && chat.group.title === 'Старое дежурство' && chat.group.leading) && logged('передаю её человеку'))
    // Борис боту не хозяин: чат с ним бот не заводил, а ведущий группы может звать только тех, с кем чат есть
    const [gid] = [other.id]
    report.check('вторая группа хозяина цела', (await a2.listChats()).some((chat) => chat.id === gid))
    report.check('предупреждений ядра о неисправностях нет', !logs.some((text) => /необработанная|исправ/.test(text)), logs.filter((text) => text.startsWith('ядро')).join('; '))
  } finally {
    delete process.env.KOT_TEST_JIRA
    for (const item of closing.reverse()) await item.close().catch(() => {})
    await w.end()
  }
}
