;(() => {
  const $ = (id) => document.getElementById(id)
  const data = JSON.parse($('data').textContent)
  const files = data.files
  const narrow = matchMedia('(max-width: 800px)')
  let changing = files.some((f) => f.hunks),
    current,
    mode
  let preferred = narrow.matches ? 'unified' : 'split'
  const collapsed = new Set()
  const positions = new Map()
  const icons = {
    up: 'M12 20V4m-6 6 6-6 6 6',
    down: 'M12 4v16m-6-6 6 6 6-6',
    panel: 'M3 3h18v18H3ZM9 3v18',
    commit: 'M2 12h5m10 0h5M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0',
    open: 'M3 19V5h7l2 3h9v4M3 19l3-7h16l-3 7Z',
    sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M7.5 12a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0',
    moon: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
    code: 'm7 6-6 6 6 6m10 0 6-6-6-6M14 4l-4 16',
    split: 'M3 4h18v16H3ZM12 4v16',
    unified: 'M3 4h18v16H3ZM3 12h18',
    wrap: 'M3 6h18M3 11h14a4 4 0 0 1 0 8h-4m2-2-2 2 2 2M3 16h5',
    copy: 'M8 8h12v13H8ZM4 16V3h12',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
    chevron: 'm9 5 7 7-7 7',
    folder: 'M2 19V5h8l2 3h10v11Z',
    blood: 'M12 2C10 6 4 12 4 15a8 8 0 1 0 16 0c0-3-6-9-8-13Zm-4 13q0 3 3 4',
  }
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    const path = document.createElementNS(ns, 'path')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    path.setAttribute('d', icons[name])
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('stroke-linecap', 'round')
    path.setAttribute('stroke-linejoin', 'round')
    path.setAttribute('stroke-width', '1.7')
    svg.append(path)
    return svg
  }
  function el(tag, cls, text) {
    const node = document.createElement(tag)
    node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  document.querySelectorAll('[data-icon]').forEach((node) => node.prepend(icon(node.dataset.icon)))
  document.querySelectorAll('button[title]').forEach((node) => node.setAttribute('aria-label', node.title))
  $('repo').textContent = data.repo
  $('revision').append(data.revision)
  $('subject').textContent = $('subject').title = data.title

  function theme(value) {
    document.documentElement.dataset.colorMode = value
    $('theme').replaceChildren(icon(value === 'dark' ? 'sun' : 'moon'))
    try {
      localStorage.setItem('blood-review-theme', value)
    } catch {}
  }
  let initial = 'dark'
  try {
    if (localStorage.getItem('blood-review-theme') === 'light') initial = 'light'
  } catch {}
  theme(initial)
  $('theme').onclick = () => theme(document.documentElement.dataset.colorMode === 'dark' ? 'light' : 'dark')
  function showNav(open) {
    $('sidebar').hidden = !open
    $('nav').setAttribute('aria-expanded', open)
  }
  $('nav').onclick = () => showNav($('sidebar').hidden)
  showNav(!narrow.matches)
  narrow.onchange = () => showNav(!narrow.matches)
  function stats(file) {
    const counts = el('span', 'stats')
    if (file.hunks) {
      const totals = file.hunks.reduce(([a, d], [, del, , add]) => [a + add, d + del], [0, 0])
      if (totals[0]) counts.append(el('span', 'plus', '+' + totals[0]))
      if (totals[1]) counts.append(el('span', 'minus', '−' + totals[1]))
    }
    return counts
  }
  function tree() {
    const changed = files.filter((f) => f.hunks)
    $('changes').querySelector('small').textContent = changed.length
    $('all').querySelector('small').textContent = files.length
    $('changes').setAttribute('aria-pressed', changing)
    $('all').setAttribute('aria-pressed', !changing)
    const query = $('filter').value.toLowerCase()
    const visible = (changing ? changed : files).filter((f) => f.path.toLowerCase().includes(query))
    const container = $('tree')
    container.replaceChildren()
    let group
    for (const file of visible) {
      const i = file.path.lastIndexOf('/')
      const dir = file.path.slice(0, i + 1)
      if (dir && group !== dir) {
        const folder = el('button', 'folder')
        folder.setAttribute('aria-expanded', !collapsed.has(dir) || !!query)
        folder.append(icon('chevron'), icon('folder'), el('span', 'label', dir.slice(0, -1)))
        folder.onclick = () => {
          if (collapsed.has(dir)) collapsed.delete(dir)
          else collapsed.add(dir)
          tree()
        }
        folder.disabled = !!query
        container.append(folder)
      }
      group = dir
      if (!query && collapsed.has(dir)) continue
      const row = el('button', 'file' + (file === current ? ' active' : ''))
      if (file === current) row.setAttribute('aria-current', 'page')
      row.title = file.path
      if (dir) row.style.paddingLeft = '27px'
      row.append(icon('blood'), el('span', 'label', file.path.slice(i + 1)), stats(file))
      row.onclick = () => choose(file)
      container.append(row)
    }
    if (!visible.length)
      container.append(
        el(
          'div',
          'empty-state',
          query ? 'No matching files' : changing ? 'No Blood changes' : 'Open a .blood file to begin.',
        ),
      )
  }
  $('filter').oninput = tree
  for (const id of ['changes', 'all'])
    $(id).onclick = () => {
      changing = id === 'changes'
      $('filter').value = ''
      tree()
      $('tree').scrollTop = 0
    }
  function jump(line) {
    const target = $('code').querySelector('[data-line="' + line + '"]')
    if (!target) return
    $('code').querySelector('.jumped')?.classList.remove('jumped')
    target.classList.add('jumped')
    target.scrollIntoView({ block: 'start' })
    if (narrow.matches) showNav(false)
  }
  function outline(lines) {
    const symbols = $('symbols')
    symbols.replaceChildren()
    const marks = {
      fn: 'ƒ',
      test: '✓',
      struct: '{}',
      enum: 'E',
      type: 'T',
      trait: 'T',
      const: 'C',
      service: 'S',
      layer: 'L',
    }
    lines.forEach((line, i) => {
      const tokens = line.tokens
      const item = tokens.findIndex((t) => t.kind === 'keyword' && Object.hasOwn(marks, t.text))
      if (item < 0) return
      const kind = tokens[item].text
      const after = tokens
        .slice(item + 1)
        .map((t) => t.text)
        .join('')
        .trimStart()
      const name = kind === 'test' ? after.match(/^"(.+?)"/)?.[1] : after.match(/^[\w.]+/)?.[0]
      if (!name) return
      const button = el('button', 'symbol')
      button.title = kind + ' ' + name + ' · line ' + (i + 1)
      const color =
        kind === 'fn' ? 'function' : kind === 'const' ? 'constant' : kind === 'test' ? 'attribute' : 'type'
      button.append(el('i', 'blood-' + color, marks[kind]), el('span', 'label', name))
      button.onclick = () => jump(i + 1)
      symbols.append(button)
    })
    if (!symbols.childElementCount) symbols.append(el('div', 'empty-state', 'No declarations'))
  }
  function tokenize(source) {
    if (!source) return []
    const rows = source.split(/\r?\n/)
    if (rows.at(-1) === '') rows.pop()
    let state
    return rows.map((text) => {
      const result = BloodSyntax.tokenizeLine(text, state)
      state = result.state
      return result
    })
  }
  function cell(row, left, right, change) {
    const box = el('div', 'cell ' + (row ? change : 'empty'))
    if (!row) return box
    const gutter =
      mode === 'unified'
        ? [left, right].map((n) => String(n || '').padStart(4)).join('  ')
        : String(right || left)
    box.dataset.gutter = gutter
    if (right || current.source === null) box.dataset.line = right || left
    const code = el('code', '')
    code.dataset.marker = change === 'add' ? '+' : change === 'del' ? '−' : ''
    // Text nodes make HTML inside a Blood string inert. Gutters are CSS-only.
    for (const { kind, text } of row.tokens)
      code.append(kind === 'plain' ? text : el('span', 'blood-' + kind, text))
    box.append(code)
    return box
  }
  let oldLines, newLines
  function step(direction) {
    const hunks = Array.from($('code').querySelectorAll('[data-hunk]'))
    if (!hunks.length) return
    const top = $('code').getBoundingClientRect().top + 54
    if (direction < 0) hunks.reverse()
    const target = hunks.find((h) => direction * (h.getBoundingClientRect().top - top) > 2) ?? hunks[0]
    target.scrollIntoView({ block: 'start' })
  }
  $('previous').onclick = () => step(-1)
  $('next').onclick = () => step(1)
  function render() {
    const box = $('code')
    box.classList.toggle('split', mode === 'split')
    const cols = $('columns')
    cols.classList.toggle('split', mode === 'split')
    cols.replaceChildren()
    if (mode === 'split')
      cols.append(
        el('div', '', 'Before · ' + (data.base || 'empty')),
        el('div', '', 'After · ' + data.revision),
      )
    else if (mode === 'unified') cols.append(el('div', '', (data.base || 'empty') + ' → ' + data.revision))
    else
      cols.append(
        el(
          'div',
          '',
          (current.source === null ? 'Deleted · ' : '') +
            (current.local ? 'Local file' : data.revision) +
            ' · ' +
            (current.source === null ? oldLines : newLines).length +
            ' lines',
        ),
      )
    for (const b of document.querySelectorAll('[data-mode]')) {
      b.disabled = b.dataset.mode !== 'source' && !current.hunks
      b.setAttribute('aria-pressed', b.dataset.mode === mode)
    }
    const lines = el('div', 'lines')
    if (mode === 'source') {
      const source = current.source === null ? oldLines : newLines
      source.forEach((line, i) => lines.append(cell(line, null, i + 1, '')))
    } else {
      let a = 0,
        b = 0
      const common = (end) => {
        while (a < end) {
          if (mode === 'split') lines.append(cell(oldLines[a], a + 1, null, ''))
          lines.append(cell(newLines[b], a + 1, b + 1, ''))
          a++
          b++
        }
      }
      for (const [start, del, next, add] of current.hunks) {
        common(start)
        const index = lines.childElementCount
        if (mode === 'split') {
          for (let i = 0; i < Math.max(add, del); i++) {
            lines.append(
              cell(i < del ? oldLines[start + i] : null, start + i + 1, null, 'del'),
              cell(i < add ? newLines[next + i] : null, null, next + i + 1, 'add'),
            )
          }
        } else {
          for (let i = 0; i < del; i++) lines.append(cell(oldLines[start + i], start + i + 1, null, 'del'))
          for (let i = 0; i < add; i++) lines.append(cell(newLines[next + i], null, next + i + 1, 'add'))
        }
        if (lines.children[index]) lines.children[index].dataset.hunk = ''
        a = start + del
        b = next + add
      }
      common(oldLines.length)
    }
    if (!lines.childElementCount) lines.append(el('div', 'empty-state', 'Empty file'))
    box.replaceChildren(lines)
    $('previous').disabled = $('next').disabled = !lines.querySelector('[data-hunk]')
  }
  function choose(file) {
    if (!file) return
    if (current) positions.set(current, $('code').scrollTop)
    current = file
    document.title = file.path + ' · Blood Review'
    mode = file.hunks ? preferred : 'source'
    const name = el('strong', '')
    const at = file.path.lastIndexOf('/') + 1
    name.append(el('span', 'prefix', file.path.slice(0, at)), file.path.slice(at))
    $('name').replaceChildren(name, stats(file))
    $('name').title = file.path
    $('copy').disabled = false
    oldLines = tokenize(file.before)
    newLines = tokenize(file.source)
    outline(file.source === null ? oldLines : newLines)
    $('symbols').scrollTop = 0
    tree()
    render()
    const first = $('code').querySelector('[data-hunk]')
    const initial = first && first.offsetTop > $('code').clientHeight * 0.7 ? first.offsetTop - 88 : 0
    $('code').scrollTop = positions.get(file) ?? initial
    $('code').scrollLeft = 0
    if (narrow.matches) showNav(false)
  }
  $('modes').onclick = (e) => {
    const target = e.target.closest('button')
    if (!target || !current) return
    const top = $('code').getBoundingClientRect().top
    const at = Array.from($('code').querySelectorAll('[data-line]')).find(
      (n) => n.getBoundingClientRect().bottom > top,
    )
    mode = preferred = target.dataset.mode
    render()
    if (at && $('code').scrollTop) jump(at.dataset.line)
  }
  $('wrap').onclick = () => {
    const off = $('code').classList.toggle('nowrap')
    $('wrap').setAttribute('aria-pressed', !off)
  }
  let clear
  function notice(message) {
    $('notice').textContent = message
    clearTimeout(clear)
    clear = setTimeout(() => ($('notice').textContent = ''), 2600)
  }
  $('copy').onclick = async () => {
    if (!current) return
    try {
      await navigator.clipboard.writeText(current.source ?? current.before)
      notice('Copied ' + current.path)
    } catch {
      notice('Clipboard unavailable. Select the code to copy it.')
    }
  }
  async function openFiles(list) {
    const selected = Array.from(list).filter((f) => /\.blood$/i.test(f.name))
    if (!selected.length) return notice('Choose a .blood file.')
    try {
      const opened = await Promise.all(
        selected.map(async (f) => ({ path: 'Local/' + f.name, source: await f.text(), local: true })),
      )
      files.unshift(...opened)
      changing = false
      $('filter').value = ''
      collapsed.delete('Local/')
      choose(opened[0])
      $('tree').scrollTop = 0
    } catch {
      notice('Could not read the selected files.')
    }
  }
  $('local').onchange = (e) => {
    openFiles(e.target.files)
    e.target.value = ''
  }
  $('open').onclick = () => $('local').click()
  document.ondragover = (e) => e.preventDefault()
  document.ondrop = (e) => {
    e.preventDefault()
    openFiles(e.dataTransfer.files)
  }
  document.onkeydown = (e) => {
    if (e.key === 'Escape') {
      $('filter').value = ''
      tree()
      if (narrow.matches) showNav(false)
      $('code').focus()
    } else if (e.key === '/' && e.target !== $('filter') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      showNav(true)
      $('filter').focus()
    } else if (e.key === 'Enter' && e.target === $('filter')) $('tree').querySelector('.file')?.click()
  }
  const folder = (file) => file.path.slice(0, file.path.lastIndexOf('/') + 1)
  files.sort((a, b) => folder(a).localeCompare(folder(b)) || a.path.localeCompare(b.path))
  if (files.length) choose(files.find((f) => f.hunks) || files[0])
  else {
    tree()
    $('code').append(el('div', 'empty-state', 'Open or drop a .blood file.'))
    $('copy').disabled = true
    $('previous').disabled = $('next').disabled = true
  }
})()
