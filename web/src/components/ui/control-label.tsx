import { Children, type ReactNode } from 'react'

// Translators can move or replace a Text node. Keep React's insertion and
// removal anchors outside translated text when icons or badges come and go.
export function stableControlLabels(children: ReactNode) {
  if (!Array.isArray(children)) return children
  // Preserve spaces between adjacent words and between a label and a count.
  if (children.every(isText)) return children.join('')
  return Children.map(children, (child) =>
    isText(child) && String(child).trim() ? (
      <span className='contents'>{child}</span>
    ) : (
      child
    )
  )
}

function isText(child: ReactNode): child is string | number {
  return typeof child === 'string' || typeof child === 'number'
}
