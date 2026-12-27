// Сборщик окна для телефона. Кроме папки mobile он видит renderer/src: типы, запросы к ядру и всё, что не внешний
// вид, у телефона и компьютера общее.
//
//   ~/…   код телефона, mobile/src
//   @/…   код компьютера, renderer/src. У среза с внешним видом берётся его logic.ts: страничных компонентов
//         в сборке для телефона быть не может
//   @docs/…?raw   документ проекта текстом, как у окна (documents.js)
const fs = require('fs')
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const ROOT = path.join(__dirname, '..')
const SHARED = path.join(ROOT, 'renderer', 'src')
const DOCS = path.join(ROOT, 'docs')
const config = getDefaultConfig(__dirname)

config.watchFolders = [SHARED, DOCS]
config.resolver.sourceExts = [...config.resolver.sourceExts, 'md']
config.transformer.babelTransformerPath = path.join(__dirname, 'documents.js')
config.resolver.nodeModulesPaths = [path.join(__dirname, 'node_modules')]
// Файлам из renderer/src тоже нужен React из mobile: двух разных React в одном приложении быть не может
config.resolver.disableHierarchicalLookup = false

const inside = (file, dir) => file.startsWith(dir + path.sep)

config.resolver.resolveRequest = (context, name, platform) => {
  if (name.startsWith('@docs/')) return { type: 'sourceFile', filePath: path.join(DOCS, name.slice('@docs/'.length).replace(/\?raw$/, '')) }
  if (name.startsWith('~/')) return context.resolveRequest(context, path.join(__dirname, 'src', name.slice(2)), platform)
  if (name.startsWith('@/')) {
    const slice = path.join(SHARED, name.slice(2))
    const logic = path.join(slice, 'logic.ts')
    if (!fs.existsSync(logic) && !name.startsWith('@/shared/')) throw new Error(name + ': у этого среза нет logic.ts, телефону он недоступен')
    return context.resolveRequest(context, fs.existsSync(logic) ? logic : slice, platform)
  }
  // Пакеты для файлов компьютера — из mobile/node_modules, а не из корня проекта
  if (inside(context.originModulePath, SHARED) && !name.startsWith('.') && !path.isAbsolute(name)) {
    return context.resolveRequest({ ...context, originModulePath: path.join(__dirname, 'index.ts') }, name, platform)
  }
  return context.resolveRequest(context, name, platform)
}

module.exports = config
