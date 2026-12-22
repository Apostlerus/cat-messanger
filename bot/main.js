// Бот из командной строки: завести, настроить, запустить. Что он такое — в bot/bot.js, пошагово — в README.
require('../core/guard')
const fs = require('fs')
const crypto = require('crypto')
const { parseArgs } = require('util')
const { createSecret, openSecret } = require('../core/identity')
const { encodeAddress } = require('../core/codec')
const { Home, hashOf, WHAT } = require('./config')

const HELP = `Бот для Kot: участник группы, который приносит сообщения служб.

  npm run bot -- init --name "Дежурный" --owner <ваш адрес из Kot>
                                завести бота. Хозяев может быть несколько: --owner повторяют
  npm run bot -- run            запустить

Откуда брать сообщения (бот подхватит на ходу):
  npm run bot -- hook <имя> --group "<группа>" [--quiet]
                                принимать от своих скриптов. --quiet — @all и @here в тексте никого не зовут
  npm run bot -- github <владелец/репозиторий> --group "<группа>" [--token env:ИМЯ | file:ФАЙЛ]
                 [--what ${WHAT.join(',')}]
  npm run bot -- jira <https://адрес> --jql "project = KOT" --group "<группа>" --token env:ИМЯ | file:ФАЙЛ
                 [--email <почта>]     почта нужна облачной Jira
  npm run bot -- list           какие источники есть
  npm run bot -- remove <имя>   убрать источник

У github и jira: --name <имя источника>, --every <секунд> — как часто спрашивать.
Папка бота: --data <папка> или переменная KOT_BOT_HOME, иначе .kot-bot в домашней папке.`

const OPTIONS = {
  data: { type: 'string' },
  name: { type: 'string' },
  owner: { type: 'string', multiple: true },
  group: { type: 'string' },
  token: { type: 'string' },
  what: { type: 'string' },
  every: { type: 'string' },
  jql: { type: 'string' },
  email: { type: 'string' },
  quiet: { type: 'boolean' },
  bootstrap: { type: 'string' }, // свои узлы DHT «хост:порт,хост:порт»: для проверок
  help: { type: 'boolean' }
}

const say = (text) => console.log(text)
const need = (value, text) => {
  if (value === undefined || value === '') throw new Error(text)
  return value
}
const stamp = () => new Date().toLocaleString('sv-SE')

function addSource(home, source) {
  const config = home.rawConfig()
  const sources = Array.isArray(config.sources) ? config.sources : []
  if (sources.some((one) => one.name === source.name)) throw new Error('Источник «' + source.name + '» уже есть. Уберите его (remove) или назовите новый иначе (--name)')
  home.writeConfig({ ...config, sources: [...sources, source] })
}

const COMMANDS = {
  async init(home, args) {
    const name = need(args.name, 'Как назвать бота? --name "Дежурный"')
    const owners = need(args.owner, 'Чей это бот? --owner <ваш адрес>. В Kot он в меню, «Мой адрес»')
    if (home.ready) throw new Error('В папке ' + home.dir + ' бот уже есть')
    home.create()
    // Сначала настройки: в них может быть ошибка, и личность тогда заводить рано
    home.writeConfig({ name, owners, listen: { host: '127.0.0.1', port: 8787 }, sources: [] })
    const secret = await createSecret()
    home.writeSecret(secret)
    say('Бот «' + name + '» заведён. Папка: ' + home.dir)
    say('Его адрес: ' + encodeAddress(openSecret(secret).identityPublicKey))
    say('\nВ файле identity.secret — ключ бота. Кто его прочтёт, прочтёт и переписку групп, где бот состоит: берегите папку.')
    say('\nДальше: npm run bot -- run')
  },

  async hook(home, args, [name]) {
    need(name, 'Как назвать источник? npm run bot -- hook сборка --group "Дежурство"')
    const group = need(args.group, 'В какую группу нести сообщения? --group "Дежурство"')
    const key = crypto.randomBytes(32).toString('base64url')
    addSource(home, { name, type: 'hook', group, key: hashOf(key), ...(args.quiet ? { calls: false } : {}) })
    const { host, port } = home.readConfig().listen
    const shown = host === '0.0.0.0' || host === '::' ? '<адрес этой машины>' : host.includes(':') ? '[' + host + ']' : host
    const url = 'http://' + shown + ':' + port + '/hook/' + key
    say('Источник «' + name + '» → группа «' + group + '». Адрес для сообщений:\n\n' + url + '\n')
    say('Показан один раз: бот хранит только его отпечаток. Кто знает адрес, тот пишет в группу от имени бота.')
    say('\nПроба: ' + (process.platform === 'win32' ? 'curl.exe' : 'curl') + ' -d "Проверка связи" ' + url)
  },

  async github(home, args, [repo]) {
    need(repo, 'Какой репозиторий? npm run bot -- github владелец/репозиторий --group "Дежурство"')
    const group = need(args.group, 'В какую группу нести новости? --group "Дежурство"')
    const source = { name: args.name || repo, type: 'github', repo, group }
    if (args.token !== undefined) source.token = args.token
    if (args.what !== undefined) source.what = args.what.split(',').map((one) => one.trim())
    if (args.every !== undefined) source.every = Number(args.every)
    addSource(home, source)
    say('Источник «' + source.name + '» → группа «' + group + '». Новости пойдут с этой минуты.')
    if (args.token === undefined) say('Без токена бот спрашивает раз в 5 минут и видит только открытые репозитории.')
  },

  async jira(home, args, [url]) {
    need(url, 'Какая Jira? npm run bot -- jira https://jira.example.com --jql "project = KOT" --group "Дежурство" --token env:JIRA_TOKEN')
    const group = need(args.group, 'В какую группу нести новости? --group "Дежурство"')
    const source = { name: args.name || 'jira', type: 'jira', url, jql: need(args.jql, 'О каких задачах рассказывать? --jql "project = KOT"'), group }
    source.token = need(args.token, 'Jira без токена не отвечает: --token env:ИМЯ_ПЕРЕМЕННОЙ или --token file:имя-файла')
    if (args.email !== undefined) source.email = args.email
    if (args.every !== undefined) source.every = Number(args.every)
    addSource(home, source)
    say('Источник «' + source.name + '» → группа «' + group + '». Новости пойдут с этой минуты.')
  },

  async list(home) {
    const { name, sources, listen } = home.readConfig()
    say('Бот «' + name + '», папка ' + home.dir + ', принимает на ' + listen.host + ':' + listen.port)
    if (sources.length === 0) say('Источников нет.')
    for (const source of sources) say('  ' + source.name + ' → «' + source.group + '»: ' + ({ hook: 'свои скрипты', github: 'GitHub ' + source.repo, jira: 'Jira ' + source.url })[source.type])
  },

  async remove(home, args, [name]) {
    need(name, 'Какой источник убрать? Их имена покажет list')
    const config = home.rawConfig()
    const sources = (config.sources || []).filter((one) => one.name !== name)
    if (sources.length === (config.sources || []).length) throw new Error('Источника «' + name + '» нет')
    home.writeConfig({ ...config, sources })
    say('Источник «' + name + '» убран.')
  },

  async run(home, args) {
    const { Bot } = require('./bot')
    const log = (text) => say('[' + stamp() + '] ' + text)
    const bootstrap = args.bootstrap === undefined ? null : args.bootstrap.split(',').map((item) => ({ host: item.split(':')[0], port: Number(item.split(':')[1]) }))
    const { host } = home.readConfig().listen
    const bot = new Bot({ dir: home.dir, bootstrap, log })
    // Ошибка, которую никто не ждал, бота не роняет: поднимать его ночью некому
    process.on('unhandledRejection', (err) => log('необработанная ошибка: ' + ((err && err.message) || err)))
    process.on('uncaughtException', (err) => log('необработанная ошибка: ' + ((err && err.message) || err)))
    const stop = async () => {
      log('Останавливаюсь')
      fs.unwatchFile(home.config)
      await bot.close()
      process.exit(0)
    }
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) if (signal !== 'SIGBREAK' || process.platform === 'win32') process.once(signal, stop)
    await bot.start()
    log('Бот работает. Адрес: ' + bot.address)
    log('Принимаю сообщения на ' + host + ':' + bot.port)
    if (!require('./config').isLoopback(host)) log('Внимание: этот адрес виден другим компьютерам, а соединение без шифрования')
    fs.watchFile(home.config, { interval: 2000 }, (now, before) => {
      if (now.mtimeMs !== before.mtimeMs && now.mtimeMs !== 0) bot.reload().catch((err) => log(err.message))
    })
  }
}

async function main() {
  const { values, positionals } = parseArgs({ options: OPTIONS, allowPositionals: true })
  const [command, ...rest] = positionals
  if (values.help || command === undefined) return say(HELP)
  if (!Object.hasOwn(COMMANDS, command)) throw new Error('Команды «' + command + '» нет. Все команды: npm run bot')
  await COMMANDS[command](new Home(values.data), values, rest)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
