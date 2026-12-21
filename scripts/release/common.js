// Общее для команд выпуска (scripts/release.js) и сборки для телефона (scripts/android.js)
const path = require('path')
const fs = require('fs')
const readline = require('readline')
const { Writable } = require('stream')

const ROOT = path.join(__dirname, '..', '..')
const PACKAGE = path.join(ROOT, 'package.json')

const readPackage = () => JSON.parse(fs.readFileSync(PACKAGE, 'utf8'))

// Отказ с понятным текстом: человеку показывают его, а не место в коде
class Refusal extends Error {}
const refuse = (text) => {
  throw new Refusal(text)
}

// Записывает в package.json одно поле, остального не трогает. Поле там уже есть, хотя бы пустое
function writeField(field, value) {
  const text = fs.readFileSync(PACKAGE, 'utf8')
  fs.writeFileSync(PACKAGE, text.replace(new RegExp('"' + field + '": "[^"]*"'), '"' + field + '": "' + value + '"'))
  if (readPackage()[field] !== value) refuse('Не получилось записать ' + field + ' в package.json: впишите сами "' + value + '"')
}

// Пароль набирают в терминале, на экране он не появляется. Не из терминала — строкой на входе
let piped = null
function askPassword(question) {
  process.stdout.write(question)
  if (!process.stdin.isTTY) {
    if (piped === null) piped = fs.readFileSync(0, 'utf8').split(/\r?\n/)
    process.stdout.write('\n')
    return Promise.resolve(piped.shift() || '')
  }
  return new Promise((resolve) => {
    // Всё, что readline хочет нарисовать в ответ на нажатия, уходит в никуда
    const nowhere = new Writable({ write: (chunk, encoding, done) => done() })
    const input = readline.createInterface({ input: process.stdin, output: nowhere, terminal: true })
    input.question('', (answer) => {
      input.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}

// Лежит ли файл в папке проекта. На другом диске path.relative отдаёт путь целиком
function inProject(file) {
  const rel = path.relative(ROOT, path.resolve(file))
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))
}

module.exports = { ROOT, readPackage, writeField, askPassword, inProject, Refusal, refuse }
