// Бот из командной строки: завести, настроить, запустить. Что он такое — в bot/bot.js, пошагово — в README.
require('../core/guard')
const fs = require('fs')
const crypto = require('crypto')
const { parseArgs } = require('util')
const { createSecret, openSecret } = require('../core/identity')
const { encodeAddress } = require('../core/codec')
const { Home, hashOf } = require('./config')
const { help } = require('./help')
const { getLanguage, pick, setLanguage, t } = require('../core/lang')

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
  language: { type: 'string' },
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
  if (sources.some((one) => one.name === source.name)) throw new Error(t('Источник «{name}» уже есть. Уберите его (remove) или назовите новый иначе (--name)', { name: source.name }))
  home.writeConfig({ ...config, sources: [...sources, source] })
}

// На каком языке говорит бот: в окне команд и в группе. Настройки без language записаны, когда языков не было
function speak(home, asked) {
  let said = null
  try {
    said = home.rawConfig().language || 'ru'
  } catch {
    // Настроек ещё нет
  }
  const language = pick(asked || said, Intl.DateTimeFormat().resolvedOptions().locale)
  setLanguage(language)
  return language
}

const COMMANDS = {
  async init(home, args) {
    const name = need(args.name, t('Как назвать бота? --name "Дежурный"'))
    const owners = need(args.owner, t('Чей это бот? --owner <ваш адрес>. В Kot он в меню, «Мой адрес»'))
    if (home.ready) throw new Error(t('В папке {dir} бот уже есть', { dir: home.dir }))
    home.create()
    // Сначала настройки: в них может быть ошибка, и личность тогда заводить рано
    home.writeConfig({ name, language: getLanguage(), owners, listen: { host: '127.0.0.1', port: 8787 }, sources: [] })
    const secret = await createSecret()
    home.writeSecret(secret)
    say(t('Бот «{name}» заведён. Папка: {dir}', { name, dir: home.dir }))
    say(t('Его адрес: {address}', { address: encodeAddress(openSecret(secret).identityPublicKey) }))
    say(t('\nВ файле identity.secret — ключ бота. Кто его прочтёт, прочтёт и переписку групп, где бот состоит: берегите папку.'))
    say(t('\nДальше: npm run bot -- run'))
  },

  async hook(home, args, [name]) {
    need(name, t('Как назвать источник? npm run bot -- hook сборка --group "Дежурство"'))
    const group = need(args.group, t('В какую группу нести сообщения? --group "Дежурство"'))
    const key = crypto.randomBytes(32).toString('base64url')
    addSource(home, { name, type: 'hook', group, key: hashOf(key), ...(args.quiet ? { calls: false } : {}) })
    const { host, port } = home.readConfig().listen
    const shown = host === '0.0.0.0' || host === '::' ? t('<адрес этой машины>') : host.includes(':') ? '[' + host + ']' : host
    const url = 'http://' + shown + ':' + port + '/hook/' + key
    say(t('Источник «{name}» → группа «{group}». Адрес для сообщений:\n\n{url}\n', { name, group, url }))
    say(t('Показан один раз: бот хранит только его отпечаток. Кто знает адрес, тот пишет в группу от имени бота.'))
    say(t('\nПроба: {curl} -d "Проверка связи" {url}', { curl: process.platform === 'win32' ? 'curl.exe' : 'curl', url }))
  },

  async github(home, args, [repo]) {
    need(repo, t('Какой репозиторий? npm run bot -- github владелец/репозиторий --group "Дежурство"'))
    const group = need(args.group, t('В какую группу нести новости? --group "Дежурство"'))
    const source = { name: args.name || repo, type: 'github', repo, group }
    if (args.token !== undefined) source.token = args.token
    if (args.what !== undefined) source.what = args.what.split(',').map((one) => one.trim())
    if (args.every !== undefined) source.every = Number(args.every)
    addSource(home, source)
    say(t('Источник «{name}» → группа «{group}». Новости пойдут с этой минуты.', { name: source.name, group }))
    if (args.token === undefined) say(t('Без токена бот спрашивает раз в 5 минут и видит только открытые репозитории.'))
  },

  async jira(home, args, [url]) {
    need(url, t('Какая Jira? npm run bot -- jira https://jira.example.com --jql "project = KOT" --group "Дежурство" --token env:JIRA_TOKEN'))
    const group = need(args.group, t('В какую группу нести новости? --group "Дежурство"'))
    const source = { name: args.name || 'jira', type: 'jira', url, jql: need(args.jql, t('О каких задачах рассказывать? --jql "project = KOT"')), group }
    source.token = need(args.token, t('Jira без токена не отвечает: --token env:ИМЯ_ПЕРЕМЕННОЙ или --token file:имя-файла'))
    if (args.email !== undefined) source.email = args.email
    if (args.every !== undefined) source.every = Number(args.every)
    addSource(home, source)
    say(t('Источник «{name}» → группа «{group}». Новости пойдут с этой минуты.', { name: source.name, group }))
  },

  async list(home) {
    const { name, sources, listen } = home.readConfig()
    say(t('Бот «{name}», папка {dir}, принимает на {host}:{port}', { name, dir: home.dir, host: listen.host, port: listen.port }))
    if (sources.length === 0) say(t('Источников нет.'))
    for (const source of sources) say('  ' + source.name + ' → ' + t('«{title}»', { title: source.group }) + ': ' + ({ hook: t('свои скрипты'), github: 'GitHub ' + source.repo, jira: 'Jira ' + source.url })[source.type])
  },

  async remove(home, args, [name]) {
    need(name, t('Какой источник убрать? Их имена покажет list'))
    const config = home.rawConfig()
    const sources = (config.sources || []).filter((one) => one.name !== name)
    if (sources.length === (config.sources || []).length) throw new Error(t('Источника «{name}» нет', { name }))
    home.writeConfig({ ...config, sources })
    say(t('Источник «{name}» убран.', { name }))
  },

  async run(home, args) {
    const { Bot } = require('./bot')
    const log = (text) => say('[' + stamp() + '] ' + text)
    const bootstrap = args.bootstrap === undefined ? null : args.bootstrap.split(',').map((item) => ({ host: item.split(':')[0], port: Number(item.split(':')[1]) }))
    const { host } = home.readConfig().listen
    const bot = new Bot({ dir: home.dir, bootstrap, log })
    // Ошибка, которую никто не ждал, бота не роняет: поднимать его ночью некому
    process.on('unhandledRejection', (err) => log(t('необработанная ошибка: {err}', { err: (err && err.message) || err })))
    process.on('uncaughtException', (err) => log(t('необработанная ошибка: {err}', { err: (err && err.message) || err })))
    const stop = async () => {
      log(t('Останавливаюсь'))
      fs.unwatchFile(home.config)
      await bot.close()
      process.exit(0)
    }
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) if (signal !== 'SIGBREAK' || process.platform === 'win32') process.once(signal, stop)
    await bot.start()
    log(t('Бот работает. Адрес: {address}', { address: bot.address }))
    log(t('Принимаю сообщения на {host}:{port}', { host, port: bot.port }))
    if (!require('./config').isLoopback(host)) log(t('Внимание: этот адрес виден другим компьютерам, а соединение без шифрования'))
    fs.watchFile(home.config, { interval: 2000 }, (now, before) => {
      if (now.mtimeMs !== before.mtimeMs && now.mtimeMs !== 0) bot.reload().catch((err) => log(err.message))
    })
  }
}

async function main() {
  const { values, positionals } = parseArgs({ options: OPTIONS, allowPositionals: true })
  const [command, ...rest] = positionals
  const home = new Home(values.data)
  if (values.language !== undefined && !['ru', 'en'].includes(values.language)) throw new Error(t('Язык бота (language) — ru или en'))
  speak(home, values.language)
  if (values.help || command === undefined) return say(help())
  if (!Object.hasOwn(COMMANDS, command)) throw new Error(t('Команды «{command}» нет. Все команды: npm run bot', { command }))
  await COMMANDS[command](home, values, rest)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
