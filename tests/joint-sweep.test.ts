import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature, type Instance } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const base = { x: 0, y: 0, z: 0, angle: 0 }
const drive = { ...base, parent: 1, mate: 1, spin_min: 0, spin_max: 180 }
const block = feature({ width: 10, length: 4, depth: 2 })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' differs from ' + b)
const table = (text: string) =>
  text
    .trimEnd()
    .split('\r\n')
    .map((line) => line.split(','))

test('sample a tilted suppressed pivot driving a gear and rack, keeping every world pose and unordered pair', () => {
  const instances: Instance[] = [
    {
      ...base,
      x: 41,
      y: -2,
      z: 3,
      angle_x: 32,
      angle_y: 25,
      angle: 37,
      suppressed: true,
    },
    { ...drive, x: -25, y: 14, spin: 20 },
    {
      ...base,
      x: 10,
      y: 14,
      parent: 1,
      mate: 7,
      driver: 2,
      ratio: -2,
      spin_min: -360,
      spin_max: 0,
    },
    {
      ...base,
      parent: 1,
      mate: 8,
      driver: 3,
      lead: -40,
      component: 1,
      x: -20,
      y: -8,
    },
    { ...base, parent: 1, x: 13, y: -8 },
    { ...base, parent: 1, x: 15, y: -8, suppressed: true },
  ]
  const doc = {
    features: [block],
    instances,
    components: [
      {
        name: '=Injection',
        material: 'Steel' as const,
        features: [feature({ width: 8, length: 5, depth: 3 })],
      },
    ],
  }
  const before = structuredClone(doc)
  const report = cad.jointSweep(doc, 1, 0, 11)
  assert.deepEqual(doc, before)
  assert.equal(report.first_hit, 8)
  assert.equal(report.affected, 4)
  assert.equal(report.axis, 0)
  assert.equal(report.rows.length, 11)
  assert.ok(!report.csv.includes('Injection'))
  const [header, ...data] = table(report.csv)
  assert.equal(header.length, 18)
  assert.equal(data.length, 6 * 11 + 4)
  for (const row of data) assert.equal(row.length, header.length)
  for (const [index, sample] of report.rows.entries()) {
    const spin = index * 18
    near(sample.position, spin)
    const expected = structuredClone(instances)
    expected[1].spin = spin
    const placed = cad.placements(expected, true)
    const check = cad.interference(doc.features, expected, doc.components)
    const at = data.filter((r) => Number(r[0]) === index + 1)
    assert.equal(at.length, instances.length + check.length)
    const placements = at.filter((r) => r[4] === 'Placement')
    for (const [i, r] of placements.entries()) {
      assert.equal(Number(r[5]), i + 1)
      assert.equal(r[8], instances[i].suppressed ? 'Suppressed' : 'Active')
      const [x, y, z, rz, rx, ry] = placed.slice(6 * i, 6 * i + 6)
      ;[x, y, z, rx, ry, rz].forEach((n, j) => near(Number(r[9 + j]), n))
    }
    near(Number(placements[2][15]), -2 * spin)
    near(Number(placements[3][16]), (spin * 40) / 180)
    const pairs = at.filter((r) => r[4] === 'Interference')
    assert.equal(sample.pairs, check.length)
    for (const [i, row] of check.entries()) {
      assert.deepEqual(pairs[i].slice(5, 7).map(Number), [row.first + 1, row.second + 1])
      near(Number(pairs[i][7]), row.volume)
      near(sample.volume, row.volume)
    }
  }
})

test('all independent joint coordinates include both stops without modifying other local inputs', () => {
  const limits = {
    spin_min: -90,
    spin_max: 90,
    travel_min: -0.3,
    travel_max: 0.05,
    cross_min: -4,
    cross_max: 4,
  }
  for (const [mate, axes] of [
    [1, [0]],
    [2, [1]],
    [3, [0, 1]],
    [4, [0]],
    [5, [0, 1, 2]],
    [6, [0, 1]],
  ] as const) {
    const moving = {
      ...base,
      parent: 1,
      mate,
      x: 80,
      lead: 5,
      ...limits,
      spin: mate === 2 ? 0 : 15,
      travel: [1, 4].includes(mate) ? 0 : -0.11,
      cross_travel: mate === 5 ? 2 : 0,
    }
    const doc = { features: [block], instances: [base, moving] }
    for (let axis = 0; axis < 3; axis++) {
      const run = () => cad.jointSweep(doc, 1, axis, 5)
      if (!(axes as readonly number[]).includes(axis)) {
        assert.throws(run)
        continue
      }
      const report = run()
      assert.equal(report.first_hit, 0)
      assert.equal(report.affected, 0)
      assert.equal(report.rows.at(-1)!.position, [90, 0.05, 4][axis])
      assert.equal(report.rows[0].position, [-90, -0.3, -4][axis])
      const records = table(report.csv)
        .slice(1)
        .filter((r) => r[5] === '2')
      assert.equal(records.length, 5)
      for (const [i, record] of records.entries()) {
        const pose = {
          ...moving,
          [['spin', 'travel', 'cross_travel'][axis]]: report.rows[i].position,
        }
        const expected = cad.placements([base, pose]).slice(4)
        near(Number(record[17]), pose.cross_travel)
        expected.forEach((n, j) => near(Number(record[j === 3 ? 14 : 9 + j]), n))
      }
    }
  }
})

test('parallel turned bands honor a through bore, face contact and contained volume', () => {
  const doc = {
    features: [feature({ shape: 8, width: 20, length: 8, depth: 4 })],
    instances: [
      base,
      {
        ...base,
        parent: 1,
        mate: 5,
        component: 1,
        travel_min: 0,
        travel_max: 10,
      },
    ],
    components: [
      {
        name: 'Pin',
        material: 'Steel' as const,
        features: [feature({ shape: 1, width: 4, depth: 3 })],
      },
    ],
  }
  const report = cad.jointSweep(doc, 1, 1, 6)
  assert.equal(report.first_hit, 3)
  near(report.rows[1].volume, 0)
  near(report.rows[3].volume, 12 * Math.PI)
  assert.deepEqual(
    report.rows.map((r) => r.pairs),
    [0, 0, 1, 1, 1, 1],
  )
})

test('malformed drive requests or an exceeded follower stop cannot return a partial report', () => {
  const doc = { features: [block], instances: [base, drive] }
  for (const [driver, axis, count] of [
    [0, 0, 11],
    [2, 0, 11],
    [1, 1, 11],
    [1, 2, 11],
    [1, 0, NaN],
    [1, 0, 2.5],
    [1, 0, 102],
    [1, 0, 1],
    [1, 0, -1],
    [1, 0, 2 ** 32 + 2],
  ]) {
    assert.throws(() => cad.jointSweep(doc, driver, axis, count))
  }
  for (const instances of [
    [base, { ...drive, spin: 190 }],
    [base, { ...drive, parent: 3 }],
    [base, { ...drive, suppressed: true }],
    [base, { ...drive, component: 2 }],
    [base, { ...drive, spin_max: 0 }],
    [base, drive, { ...base, parent: 1, mate: 7, driver: 2, ratio: 2 }],
  ])
    assert.throws(() => cad.jointSweep({ ...doc, instances }, 1, 0, 11))
})

test('large reports include every overlapping pair and honor the pair-check limit', () => {
  const instances = [base, { ...drive, x: 80 }, ...Array(30).fill(base)]
  const doc = { features: [block], instances }
  const report = cad.jointSweep(doc, 1, 0, 16)
  assert.ok(report.csv.length > 65536)
  assert.equal(report.first_hit, 1)
  assert.equal(report.rows[0].pairs, 465)
  assert.equal(table(report.csv).length, 1 + 16 * (32 + 465))
  assert.throws(() => cad.jointSweep(doc, 1, 0, 17), /8,192/)
})
