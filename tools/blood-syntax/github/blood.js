// Shared by the offline reader and the GitHub content script. No DOM or HTML here.
;(() => {
  const keywords = new Set(
    (
      'namespace pub priv fn struct enum trait impl type const let mut move view linear extern ' +
      'if else is match for in loop break continue return where self from test assert ' +
      'service layer bundle default provide needs fails fail try catch defer errdefer requires ensures op'
    ).split(' '),
  )
  const primitive = /^(?:[iu](?:8|16|32|64)|f(?:32|64)|str|bool)$/
  const word = /[\p{L}_][\p{L}\p{N}_]*/uy
  const number =
    /(?:0x[\da-fA-F_]+|0b[01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?)(?:[iu](?:8|16|32|64)|f(?:32|64))?/y
  const operator = /\.\.=?|=>|->|[=!<>+\-*/%]=|&&|\|\||\?\?|[=+\-*/%<>!?|&^~]/y
  const attribute = /@[a-zA-Z_]\w*/y
  const raw = /r(#+)"/y
  const spaces = /\s+/y
  const stringPart = /[^"\\$]+/y
  const interpolation = /\$[\p{L}_][\p{L}\p{N}_]*/uy

  function tokenizeLine(text, previous = []) {
    // Each side of a diff can continue a different string from the same context line.
    const state = previous.slice()
    const tokens = []
    let i = 0,
      last = '',
      inNamespace = false
    function match(pattern) {
      pattern.lastIndex = i
      return pattern.exec(text)?.[0]
    }
    function emit(kind, value) {
      tokens.push({ kind, text: value })
      i += value.length
      if (kind !== 'plain' || value.trim()) last = value
    }
    function classify(name) {
      let next = i + name.length
      while (text[next] === ' ' || text[next] === '\t') next++
      if (inNamespace || name === 'std') return 'namespace'
      if (last !== '.' && keywords.has(name)) return 'keyword'
      if (name === 'true' || name === 'false') return 'constant'
      if (primitive.test(name)) return 'type'
      if (last === 'const' || /^[A-Z][A-Z0-9_]+$/.test(name)) return 'constant'
      if (/^[A-Z]/.test(name)) return 'type'
      if (last === 'fn' || text[next] === '(') return 'function'
      if (last === '.' || text[next] === ':') return 'field'
      return 'plain'
    }
    while (i < text.length) {
      const mode = state.at(-1)
      const c = text[i]
      if (mode?.startsWith('"#')) {
        const end = text.indexOf(mode, i)
        if (end < 0) emit('string', text.slice(i))
        else {
          emit('string', text.slice(i, end + mode.length))
          state.pop()
        }
      } else if (mode === '"') {
        if (c === '"') {
          emit('string', c)
          state.pop()
        } else if (c === '\\' || text.startsWith('$$', i)) {
          emit('escape', text.slice(i, i + 2))
        } else if (text.startsWith('${', i)) {
          state.push('${')
          emit('interpolation', '${')
        } else if (c === '$' && match(interpolation)) {
          emit('interpolation', match(interpolation))
        } else emit('string', match(stringPart) || c)
      } else if (text.startsWith('//', i)) {
        emit('comment', text.slice(i))
      } else if (c === '"') {
        state.push('"')
        emit('string', c)
      } else if (c === 'r' && match(raw)) {
        const open = match(raw)
        state.push('"' + open.slice(1, -1))
        emit('string', open)
      } else if (c === '}' && mode === '${') {
        state.pop()
        emit('interpolation', c)
      } else {
        if (c === '{' && mode) state.push('{')
        if (c === '}' && mode === '{') state.pop()
        const name = match(word)
        let value
        if (name) {
          const kind = classify(name)
          if (kind === 'keyword' && name === 'namespace') inNamespace = true
          emit(kind, name)
        } else if ((value = match(number))) emit('number', value)
        else if ((value = match(attribute))) emit('attribute', value)
        else if ((value = match(operator))) emit('operator', value)
        else emit('plain', match(spaces) || c)
      }
    }
    return { tokens, state }
  }
  globalThis.BloodSyntax = Object.freeze({ tokenizeLine })
})()
