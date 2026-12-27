// Документы проекта в сборке телефона. Окно читает docs/release-notes.md текстом (…?raw), и здесь файл становится
// модулем с одной строкой. Всё остальное разбирает, как и раньше, разборщик Expo
const path = require('path')
const usual = require(require.resolve('@expo/metro-config/babel-transformer', { paths: [path.dirname(require.resolve('expo/package.json'))] }))

const read = (args) => (args.filename.endsWith('.md') ? { ...args, src: 'export default ' + JSON.stringify(args.src) } : args)

module.exports = { ...usual, transform: (args) => usual.transform(read(args)) }
