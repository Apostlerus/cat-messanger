import { type CSSProperties, type ReactNode } from 'react'
import { Text } from '@/shared/ui'
import { TOKEN_GROUPS, tokensOf, type Token } from '../lib/readTokens'
import s from './Tokens.module.css'

// Как показать токен: образец, по которому видно, что именно он задаёт
function sample(token: Token, prefix: string): ReactNode {
  const use = 'var(' + token.name + ')'
  let style: CSSProperties | null = null
  if (prefix === '--color-') style = { background: use }
  else if (prefix === '--wallpaper') style = { background: use }
  else if (prefix === '--radius-') style = { borderRadius: use }
  else if (prefix === '--shadow-') style = { boxShadow: use }
  else if (prefix === '--space-') style = { width: use, minWidth: 1 }
  if (style !== null) return <span className={prefix === '--space-' ? s.bar : s.swatch} style={style} />
  if (prefix === '--font-size-') return <span style={{ fontSize: use }}>Аа</span>
  if (prefix === '--font-weight-') return <span style={{ fontWeight: use }}>Аа</span>
  if (prefix === '--font') return <span className={s.family} style={{ fontFamily: use }}>Аа 1 🙂</span>
  return null
}

// Все токены оформления по группам: имя, значение при нынешней теме и образец
export function Tokens({ tokens }: { tokens: Token[] }) {
  return (
    <>
      {TOKEN_GROUPS.map((group) => {
        const items = tokensOf(tokens, group.prefix)
        if (items.length === 0) return null
        return (
          <div key={group.prefix} className={s.group} data-testid="token-group" data-prefix={group.prefix} data-count={items.length}>
            <h3>{group.title}</h3>
            <div className={s.grid}>
              {items.map((token) => (
                <div key={token.name} className={s.token} data-testid="token" data-name={token.name}>
                  <span className={s.sample}>{sample(token, group.prefix)}</span>
                  <span className={s.text}>
                    <Text as="span" size="s" weight="medium" truncate>
                      {token.name}
                    </Text>
                    <Text as="span" tone="muted" size="xs" truncate title={token.value}>
                      {token.value}
                    </Text>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </>
  )
}
