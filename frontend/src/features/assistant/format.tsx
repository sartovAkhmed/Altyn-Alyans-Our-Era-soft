import { Fragment, type ReactNode } from 'react'

/** The model answers in light markdown: keep line breaks and **bold**, drop the rest of the markup. No HTML injection. */
export function formatReply(text: string): ReactNode {
  return text.split('\n').map((line, i) => {
    const clean = line.replace(/^\s*[*-]\s+/, '• ').replace(/^#+\s*/, '')
    const parts = clean.split(/\*\*(.+?)\*\*/g)
    return (
      <Fragment key={i}>
        {i > 0 && <br />}
        {parts.map((p, j) => (j % 2 ? <strong key={j}>{p}</strong> : p.replace(/\*/g, '')))}
      </Fragment>
    )
  })
}
