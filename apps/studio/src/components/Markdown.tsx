import { Fragment, type ReactNode } from 'react'

/**
 * The builder's replies, which are written in Markdown: headings, lists, bold, code and links.
 * It is turned into elements here, never into HTML, so nothing in a reply can run on the page.
 */
export function Markdown({ text }: { text: string }) {
  return <div className="md">{blocks(text)}</div>
}

type Block = { kind: 'p' | 'h' | 'ul' | 'ol' | 'code'; lines: string[]; level?: number }

function blocks(text: string): ReactNode[] {
  const out: Block[] = []
  let fence: Block | null = null
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (fence) {
      if (line.trim().startsWith('```')) fence = null
      else fence.lines.push(raw)
      continue
    }
    if (line.trim().startsWith('```')) {
      fence = { kind: 'code', lines: [] }
      out.push(fence)
      continue
    }
    const last = out.at(-1)
    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (!line.trim()) out.push({ kind: 'p', lines: [] })
    else if (heading) out.push({ kind: 'h', lines: [heading[2]!], level: heading[1]!.length })
    else if (bullet) {
      if (last?.kind === 'ul') last.lines.push(bullet[1]!)
      else out.push({ kind: 'ul', lines: [bullet[1]!] })
    } else if (numbered) {
      if (last?.kind === 'ol') last.lines.push(numbered[1]!)
      else out.push({ kind: 'ol', lines: [numbered[1]!] })
    } else if (last?.kind === 'p') last.lines.push(line)
    // A line straight after a list item carries on that item.
    else if ((last?.kind === 'ul' || last?.kind === 'ol') && /^\s+/.test(raw)) last.lines[last.lines.length - 1] += ` ${line.trim()}`
    else out.push({ kind: 'p', lines: [line] })
  }
  return out
    .filter((b) => b.lines.length)
    .map((b, i) => {
      if (b.kind === 'code') return <pre key={i}>{b.lines.join('\n')}</pre>
      if (b.kind === 'h') return <h4 key={i}>{inline(b.lines[0]!)}</h4>
      if (b.kind === 'ul' || b.kind === 'ol') {
        const List = b.kind
        return (
          <List key={i}>
            {b.lines.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </List>
        )
      }
      return (
        <p key={i}>
          {b.lines.map((l, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(l)}
            </Fragment>
          ))}
        </p>
      )
    })
}

/** Bold, italics, code and links inside one line. */
function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g
  let at = 0
  for (const match of text.matchAll(pattern)) {
    const token = match[0]
    if (match.index > at) parts.push(text.slice(at, match.index))
    const key = parts.length
    if (token.startsWith('**') || token.startsWith('__')) parts.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    else if (token.startsWith('`')) parts.push(<code key={key}>{token.slice(1, -1)}</code>)
    else if (token.startsWith('[')) {
      const [, label, href] = /^\[([^\]]+)\]\((.+)\)$/.exec(token)!
      parts.push(
        <a key={key} href={href} target="_blank" rel="noreferrer">
          {label}
        </a>,
      )
    } else parts.push(<em key={key}>{token.slice(1, -1)}</em>)
    at = match.index + token.length
  }
  if (at < text.length) parts.push(text.slice(at))
  return parts
}
