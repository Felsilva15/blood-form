import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  componentPart,
  empty,
  feature,
  readProject,
  removeFeature,
  swapFeatures,
  type Project,
} from '../src/project.ts'

const standard = {
  feature: 1,
  hidden: false,
  parameters: 'width = 18',
  dimensions: { width: 18, x: -12, bevel: 0 },
}
const compact = {
  name: 'Compact',
  overrides: [standard, { feature: 2, hidden: true, parameters: '', dimensions: { depth: 1 } }],
}
const doc = (): Project => ({
  ...empty(),
  features: [
    feature({ name: 'Same name' }),
    feature({ name: 'Same name', x: 50 }),
    feature({ name: 'Other', x: 90 }),
  ],
  configurations: structuredClone([compact]),
})
const parse = (input: unknown) => readProject(JSON.stringify(input))
test('v1 preserves sparse part configuration overrides without adding fields to old files or component snapshots', () => {
  assert.deepEqual(parse(doc()).configurations, [compact])
  assert.ok(!Object.hasOwn(parse(empty()), 'configurations'))
  assert.ok(!Object.hasOwn(componentPart(doc()), 'configurations'))
})
test('configuration links survive renaming, reordering and deletion and never drift to copies or later features', () => {
  const part = doc()
  part.features[0].name = 'Renamed'
  part.features.push(structuredClone(part.features[0]))
  swapFeatures(part.features, 0, 2, part.configurations)
  assert.deepEqual(
    parse(part).configurations?.[0].overrides.find((o) => o.feature === 3),
    { ...standard, feature: 3 },
  )
  removeFeature(part, 1)
  assert.deepEqual(parse(part).configurations, [
    { name: 'Compact', overrides: [{ ...standard, feature: 2 }] },
  ])
  removeFeature(part, 1)
  assert.ok(!Object.hasOwn(parse(part), 'configurations'))
})
test('configuration snapshots reject ambiguous names, malformed fields, hostile payloads and dangling links even if suppressed', () => {
  const invalid = (configurations: unknown) =>
    assert.throws(() => parse({ ...doc(), configurations }), /valid BloodForm/)
  for (const value of [
    null,
    true,
    {},
    [null],
    [{ name: ' ', overrides: [] }],
    [{ name: 'x'.repeat(65), overrides: [standard] }],
    [compact, { ...compact, name: 'compact' }],
    [compact, { ...compact, name: ' Compact ' }],
    [{ ...compact, overrides: [] }],
    Array.from({ length: 33 }, (_, i) => ({ ...compact, name: 'A' + i })),
  ])
    invalid(value)
  for (const override of [
    null,
    {},
    { ...standard, feature: 4, hidden: true },
    { ...standard, feature: 0 },
    { ...standard, feature: 1.1 },
    { ...standard, parameters: 'x'.repeat(2049) },
    { ...standard, parameters: 42 },
    { ...standard, hidden: 1 },
    { ...standard, dimensions: null },
    { ...standard, dimensions: [] },
    { ...standard, dimensions: { reference: 2 } },
    { ...standard, dimensions: { name: 1 } },
    { ...standard, dimensions: { width: 'NaN' } },
    { ...standard, dimensions: { nx: 1.1 } },
    { ...standard, dimensions: { hidden: 1 } },
    { ...standard, dimensions: { constructor: 1 } },
    { ...standard, shape: 1 },
  ])
    invalid([{ ...compact, overrides: [override] }])
  invalid([{ ...compact, overrides: [standard, standard] }])
})
test('configuration data stays within the UTF-8 byte limit for saved v1 projects, including expanded defaults', () => {
  function configured(count: number) {
    const rows = Array.from({ length: count }, () => feature({}))
    return {
      ...empty(),
      features: rows,
      configurations: [
        {
          name: 'Dense',
          overrides: rows.map((_, i) => ({ ...standard, feature: i + 1, parameters: '\u3000'.repeat(2048) })),
        },
      ],
    }
  }
  const part = configured(128)
  const text = JSON.stringify({
    ...part,
    configurations: [...part.configurations, { ...part.configurations[0], name: 'Second' }],
  })
  assert.ok(text.length < 1000000 && Buffer.byteLength(text) > 1000000)
  assert.throws(() => readProject(text), /valid BloodForm/)
  const almost = {
    ...part,
    configurations: [
      ...part.configurations,
      {
        ...part.configurations[0],
        name: 'Another',
        overrides: part.configurations[0].overrides.slice(0, 16),
      },
    ],
  }
  // Omitted v1 defaults are restored during decoding and saved explicitly.
  const compactDefaults = (k: string, v: unknown) =>
    /^(dir_|pivot_|pattern_|support|sketch|reference_|shell_kind|folder)/.test(k) ? undefined : v
  const sparse = JSON.stringify(almost, compactDefaults)
  assert.doesNotThrow(() => readProject(JSON.stringify(part, compactDefaults)))
  assert.ok(Buffer.byteLength(sparse) < 1000000 && Buffer.byteLength(JSON.stringify(almost)) > 1000000)
  assert.throws(() => readProject(sparse), /valid BloodForm/)
})

test('part configurations carry material and constraint values without replacing sketch topology', () => {
  const measure = { index: 1, key: 'length_1_2', value: 32 }
  const raw = {
    ...doc(),
    configurations: [{ ...compact, material: 'Steel', overrides: [{ ...standard, measures: [measure] }] }],
  }
  assert.deepEqual(parse(raw).configurations, raw.configurations)
  for (const bad of [
    { ...measure, index: 0 },
    { ...measure, index: 193 },
    { ...measure, key: 'x' },
    { ...measure, value: [] },
    { ...measure, kind: 5 },
  ])
    assert.throws(() =>
      parse({ ...raw, configurations: [{ ...compact, overrides: [{ ...standard, measures: [bad] }] }] }),
    )
  assert.throws(() => parse({ ...raw, configurations: [{ ...compact, material: 'Unknown' }] }))
})

test('saved equation intervals require a curve, finite numeric bounds and an increasing range', () => {
  const curve = feature({ datum: 62, equation_x: '25*t', equation_y: '0' })
  const read = (feature: typeof curve, dimensions: unknown) =>
    parse({
      ...empty(),
      features: [feature],
      configurations: [
        { name: 'Curve span', overrides: [{ ...standard, hidden: true, parameters: '', dimensions }] },
      ],
    })
  const interval = { t_start: -1, t_end: 1 }
  assert.deepEqual(read(curve, interval).configurations![0].overrides[0].dimensions, interval)
  assert.throws(() => read(feature({}), interval))
  for (const invalid of [
    { t_start: '-1', t_end: 1 },
    { t_start: -10001, t_end: 0 },
    { t_start: 1, t_end: 1 },
    { t_start: -1, t_end: Infinity },
  ])
    assert.throws(() => read(curve, invalid))
})
