// GitHub renders React file views and diffs, plus a separate HTML pull request diff.
;(() => {
  const roots = '.react-code-lines, table[data-diff-anchor]'
  const lines = '.react-code-text, .diff-text-inner, .blob-code-inner'
  const painted = new Map()
  const dirty = new Set()
  let pending = false

  function isBlood(root) {
    if (root.matches('.react-code-lines')) return /^\/[^/]+\/[^/]+\/blob\/.*\.blood$/i.test(location.pathname)
    const file = root.closest('.js-file')
    const name =
      file?.dataset.tagsearchPath ||
      file?.querySelector('.js-file-header')?.dataset.path ||
      root.getAttribute('aria-label')
    return /\.blood[\u200e\u200f\s]*$/i.test(name)
  }

  // A word may straddle several inline additions/deletions. Paint ranges over
  // the original text nodes, leaving GitHub's selection and review DOM intact.
  function paint(line, tokens, ranges) {
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    let offset = 0
    for (const { kind, text } of tokens) {
      if (kind === 'plain') {
        offset += text.length
        continue
      }
      while (node && offset >= node.length) {
        offset -= node.length
        node = walker.nextNode()
      }
      if (!node) break
      const startContainer = node,
        startOffset = offset
      offset += text.length
      while (node && offset > node.length) {
        offset -= node.length
        node = walker.nextNode()
      }
      if (!node) break
      const range = new StaticRange({ startContainer, startOffset, endContainer: node, endOffset: offset })
      const key = 'blood-' + kind
      if (!CSS.highlights.has(key)) CSS.highlights.set(key, new Highlight())
      CSS.highlights.get(key).add(range)
      ranges.push([key, range])
    }
  }

  function highlight(root) {
    const ranges = []
    painted.set(root, ranges)
    const source = root.matches('.react-code-lines')
    const selector = source
      ? '.react-code-text'
      : 'code.diff-text > .diff-text-inner, td.js-file-line > .blob-code-inner'
    // Left and right can be inside different multiline strings. A gap in
    // the displayed line numbers starts a fresh hunk with unknown context.
    const sides = [{}, {}]
    for (const line of root.querySelectorAll(selector)) {
      const text = line.textContent
      const advance = (side, number) => {
        const cursor = sides[side]
        const result = BloodSyntax.tokenizeLine(text, number === cursor.number + 1 ? cursor.state : undefined)
        cursor.number = number
        cursor.state = result.state
        return result.tokens
      }
      if (source) {
        paint(line, advance(1, Number(line.id.slice(2))), ranges)
        continue
      }
      const cell = line.closest('td')
      const cells = cell?.parentElement.cells
      if (!cells || cells.length < 3) continue
      const split = cells.length === 4
      let tokens
      for (const side of [0, 1]) {
        if (split && cell.cellIndex !== 2 * side + 1) continue
        const gutter = cells[split ? 2 * side : side]
        const number = Number(gutter.dataset.lineNumber || gutter.querySelector('code')?.textContent)
        if (number) tokens = advance(side, number)
      }
      if (tokens) paint(line, tokens, ranges)
    }
  }

  function refresh() {
    pending = false
    for (const [root, ranges] of painted) {
      if (root.isConnected && !dirty.has(root) && isBlood(root)) continue
      for (const [key, range] of ranges) CSS.highlights.get(key)?.delete(range)
      painted.delete(root)
    }
    for (const root of document.querySelectorAll(roots)) {
      if (!painted.has(root) && isBlood(root)) highlight(root)
    }
    dirty.clear()
  }

  function schedule() {
    if (pending) return
    pending = true
    requestAnimationFrame(refresh)
  }

  const contains = (node, selector) =>
    node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector))
  // Coalesce streamed rows, file navigation and "expand context" into a
  // single paint. Ignore comments, menus and other unrelated page updates.
  window.navigation?.addEventListener('currententrychange', schedule)
  new MutationObserver((mutations) => {
    for (const change of mutations) {
      const el = change.target.nodeType === 1 ? change.target : change.target.parentElement
      const root = el?.closest(roots)
      if (change.type === 'attributes' && el !== root) continue
      if (root && !painted.has(root) && !isBlood(root)) continue
      const nodes = [...change.addedNodes, ...change.removedNodes]
      if (
        root &&
        (change.type === 'attributes' || el.closest(lines) || nodes.some((n) => contains(n, lines)))
      ) {
        dirty.add(root)
        schedule()
      } else if (!root && nodes.some((n) => contains(n, roots))) schedule()
    }
  }).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: ['aria-label'],
  })
  refresh()
})()
