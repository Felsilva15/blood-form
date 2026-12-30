import assert from 'node:assert/strict'

export function sectionEntities(file: string) {
  const records = file.split('2\nENTITIES\n')[1].split('0\nENDSEC\n')[0].trimEnd().split('\n')
  const entities: Map<number, string[]>[] = []
  for (let i = 0; i < records.length; i += 2) {
    const tag = Number(records[i])
    if (!tag) entities.push(new Map())
    const item = entities.at(-1)!
    item.set(tag, [...(item.get(tag) ?? []), records[i + 1]])
  }
  const kind = (name: string) => entities.filter((e) => e.get(0)?.[0] === name)
  const layer = (name: string) => entities.filter((e) => e.get(8)?.[0] === name)
  const handles = entities.map((e) => e.get(5)?.[0])
  assert.equal(new Set(handles).size, handles.length)
  return { kind, layer }
}
