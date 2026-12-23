// Подсказка по командам бота, целиком на каждом языке: по строкам её не перевести, столбцы разъедутся
const { getLanguage } = require('../core/lang')
const { WHAT } = require('./config')

const RU = `Бот для Kot: участник группы, который приносит сообщения служб.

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
Папка бота: --data <папка> или переменная KOT_BOT_HOME, иначе .kot-bot в домашней папке.
Язык бота: --language ru или en при init, потом language в bot.json.`

const EN = `A bot for Kot: a group member that brings messages from other services.

  npm run bot -- init --name "Duty bot" --owner <your address in Kot>
                                create the bot. It can have several owners: repeat --owner
  npm run bot -- run            start it

Where messages come from (a running bot picks up the changes):
  npm run bot -- hook <name> --group "<group>" [--quiet]
                                accept messages from your scripts. --quiet: @all and @here in the text call nobody
  npm run bot -- github <owner/repository> --group "<group>" [--token env:NAME | file:FILE]
                 [--what ${WHAT.join(',')}]
  npm run bot -- jira <https://address> --jql "project = KOT" --group "<group>" --token env:NAME | file:FILE
                 [--email <address>]   Jira Cloud needs the email
  npm run bot -- list           show the sources
  npm run bot -- remove <name>  remove a source

For github and jira: --name <source name>, --every <seconds> sets how often to ask.
Bot folder: --data <folder> or the KOT_BOT_HOME variable, otherwise .kot-bot in your home folder.
Bot language: --language ru or en with init, later language in bot.json.`

module.exports = { help: () => (getLanguage() === 'en' ? EN : RU) }
