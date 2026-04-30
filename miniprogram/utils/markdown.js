function pushTextSegment(segments, text, type) {
  if (!text) return
  segments.push({ text, type: type || 'text', className: type && type !== 'text' ? `md-inline-${type}` : 'md-inline-text' })
}

function parseInlineMarkdown(text) {
  const source = String(text || '')
  const segments = []
  let index = 0
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*)/g
  let match

  while ((match = pattern.exec(source)) !== null) {
    pushTextSegment(segments, source.slice(index, match.index), 'text')
    const token = match[0]
    if (token.startsWith('`')) pushTextSegment(segments, token.slice(1, -1), 'code')
    else if (token.startsWith('**')) pushTextSegment(segments, token.slice(2, -2), 'strong')
    else if (token.startsWith('__')) pushTextSegment(segments, token.slice(2, -2), 'strong')
    else if (token.startsWith('*')) pushTextSegment(segments, token.slice(1, -1), 'em')
    index = match.index + token.length
  }

  pushTextSegment(segments, source.slice(index), 'text')
  return segments.length ? segments : [{ text: source, type: 'text', className: 'md-inline-text' }]
}

function flushParagraph(blocks, paragraphLines) {
  if (!paragraphLines.length) return
  const text = paragraphLines.join('\n')
  blocks.push({ type: 'paragraph', className: 'md-p', segments: parseInlineMarkdown(text) })
  paragraphLines.length = 0
}

function markdownToBlocks(markdown) {
  const text = String(markdown || '').replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  const blocks = []
  const paragraphLines = []
  let listItems = []
  let listType = 'unordered'

  const flushList = () => {
    if (!listItems.length) return
    blocks.push({ type: 'list', className: 'md-list', listType, items: listItems })
    listItems = []
    listType = 'unordered'
  }

  lines.forEach((rawLine) => {
    const line = rawLine.trim()
    if (!line) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      return
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      const level = Math.min(heading[1].length, 3)
      blocks.push({ type: `heading${level}`, className: `md-h md-h${level}`, segments: parseInlineMarkdown(heading[2]) })
      return
    }

    if (/^[-*_]{3,}$/.test(line)) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      blocks.push({ type: 'divider', className: 'md-hr' })
      return
    }

    const list = line.match(/^([-*+]\s+|\d+[.)]\s+)(.+)$/)
    if (list) {
      flushParagraph(blocks, paragraphLines)
      const isOrdered = /^\d/.test(list[1])
      if (listItems.length && listType !== (isOrdered ? 'ordered' : 'unordered')) flushList()
      listType = isOrdered ? 'ordered' : 'unordered'
      listItems.push({ marker: isOrdered ? `${listItems.length + 1}.` : '•', segments: parseInlineMarkdown(list[2]) })
      return
    }

    const quote = line.match(/^>\s*(.+)$/)
    if (quote) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      blocks.push({ type: 'quote', className: 'md-quote', segments: parseInlineMarkdown(quote[1]) })
      return
    }

    flushList()
    paragraphLines.push(line)
  })

  flushParagraph(blocks, paragraphLines)
  flushList()

  return blocks.length ? blocks : [{ type: 'paragraph', className: 'md-p', segments: parseInlineMarkdown('') }]
}

function messageWithMarkdown(role, text) {
  const safeText = text || ''
  return { role, text: safeText, blocks: markdownToBlocks(safeText) }
}

module.exports = { markdownToBlocks, messageWithMarkdown }
