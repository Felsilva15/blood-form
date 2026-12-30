import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type DrawingSheet } from '../src/project.ts'
import { sectionEntities } from './section-dxf.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const frame = { name: 'Rail', paper: 'A4' as const, revision: 'B' }

test('arrangement fits narrow gaps and separate rows at true scale without changing ordinary export', () => {
  for (const [width, length, depth, dimensions] of [
    [180, 80, 28, false],
    [50, 105, 45, true],
    [210, 28, 18, true],
  ] as const) {
    const features = [feature({ width, length, depth, x: 37, y: -104, z: 66 })]
    const sheet: DrawingSheet = {
      ...frame,
      views: [{ view: 'Top', scale: 1 }],
      assembly: false,
      hidden: true,
      dimensions,
      scale: 1,
    }
    const doc = { ...empty(), features, drawing_sheets: [sheet] }
    const original = structuredClone(doc)
    const draw = (s: DrawingSheet) =>
      new TextDecoder().decode(
        cad.drawingDxf(
          features,
          s.scale,
          s.hidden,
          s.dimensions,
          undefined,
          undefined,
          undefined,
          frame,
          undefined,
          undefined,
          s.views,
        ),
      )
    assert.throws(() => draw(sheet), /fit/)
    const proposed = cad.arrangeDrawing(doc, false, sheet)
    const saved = readProject(JSON.stringify({ ...doc, drawing_sheets: [proposed] })).drawing_sheets![0]
    assert.equal(saved.scale, 1)
    assert.equal(saved.views?.length, 3)
    const entities = sectionEntities(draw(saved))
    const boxes = saved.views!.map(({ view, x, y }) => {
      const lines = entities.layer(view.toUpperCase() + '_VISIBLE')
      const coords = (k: number) =>
        lines.flatMap((line) => [Number(line.get(k)?.[0]), Number(line.get(k + 1)?.[0])])
      const xs = coords(10),
        ys = coords(20)
      const left = Math.min(...xs),
        right = Math.max(...xs),
        bottom = Math.min(...ys),
        top = Math.max(...ys)
      assert.deepEqual([left, bottom], [x, y])
      assert.deepEqual(
        [right - left, top - bottom],
        [view === 'Right' ? length : width, view === 'Top' ? length : depth],
      )
      assert.ok(left >= 15 && bottom >= 31 && right <= 282 && top <= 195)
      return { left, right, bottom, top }
    })
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1)) {
        assert.ok(
          a.right + 2 < b.left || b.right + 2 < a.left || a.top + 2 < b.bottom || b.top + 2 < a.bottom,
        )
      }
    assert.deepEqual(cad.arrangeDrawing(doc, false, saved), saved)
    assert.deepEqual(doc, original)
    assert.throws(() => draw(sheet), /fit/)
  }
})
