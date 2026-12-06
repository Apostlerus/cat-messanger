// Токены оформления так, как их сейчас видит страница. Витрина не держит своего списка токенов:
// что объявлено в стилях UI kit у корня страницы, то и показано

export interface Token {
  name: string
  // Значение при нынешней теме
  value: string
}

// Группы токенов по началу имени, в порядке показа
export const TOKEN_GROUPS: { prefix: string; title: string }[] = [
  { prefix: '--color-', title: 'Цвета' },
  { prefix: '--wallpaper', title: 'Обои' },
  { prefix: '--font-size-', title: 'Размеры шрифта' },
  { prefix: '--font-weight-', title: 'Насыщенность шрифта' },
  { prefix: '--font', title: 'Шрифты' },
  { prefix: '--radius-', title: 'Скругления' },
  { prefix: '--space-', title: 'Отступы' },
  { prefix: '--size-', title: 'Размеры' },
  { prefix: '--shadow-', title: 'Тени' },
  { prefix: '--motion', title: 'Движение' },
  { prefix: '--z-', title: 'Слои' }
]

// Все токены, объявленные в стилях страницы у её корня, со значениями для нынешней темы
export function readTokens(): Token[] {
  const names = new Set<string>()
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      // Чужой лист стилей: его правила странице не видны
      continue
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSStyleRule) || !rule.selectorText.startsWith(':root')) continue
      for (const name of Array.from(rule.style)) {
        if (TOKEN_GROUPS.some((group) => name.startsWith(group.prefix))) names.add(name)
      }
    }
  }
  const computed = getComputedStyle(document.documentElement)
  return Array.from(names).map((name) => ({ name, value: computed.getPropertyValue(name).trim() }))
}

// Токены одной группы. Токен попадает в первую по порядку группу, под которую подходит его имя
export function tokensOf(tokens: Token[], prefix: string): Token[] {
  const own = (name: string) => TOKEN_GROUPS.find((group) => name.startsWith(group.prefix))
  return tokens.filter((token) => {
    const group = own(token.name)
    return group !== undefined && group.prefix === prefix
  })
}
