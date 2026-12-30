import type { Page } from '@playwright/test'

// Landmarks on the fitted isometric test parts. X offsets are measured
// from the workspace center in units of viewport height. The inspector shifts the
// fitted part 100 px to the right. Keep picking through real pointer events.
const positions = {
  topFace: [0, 0.33],
  frontFace: [0, 0.55],
  top3: [-0.093, 0.401],
  vertical1: [0.326, 0.609],
  vertical4: [0.161, 0.595],
  occluded: [0.08, 0.578],
  planeAxis: [-0.074, 0.39],
} as const

export async function pickPoint(
  page: Page,
  key: keyof typeof positions,
  editing = false,
): Promise<[number, number]> {
  const box = (await page.locator('#work').boundingBox())!
  const [x, y] = positions[key]
  return [box.x + box.width / 2 + x * box.height + (editing ? 100 : 0), box.y + y * box.height]
}
