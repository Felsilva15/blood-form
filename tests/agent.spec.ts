import { test, expect } from '@playwright/test'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { pickPoint } from './fixture-picks'
import { extrusion, planeProject } from './fixtures.ts'
import { openProject, workspacePicker } from './open-project.ts'

// Only this child server sees the deterministic CLI. No external requests.
test('Design agent transport, Blood diagnostic retry, approval, undo, and discard', async ({ page }) => {
  const bin = await mkdtemp(join(tmpdir(), 'cad-cli-test-'))
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const addr = socket.address()
  if (!addr || typeof addr === 'string') throw Error('Missing port')
  const base = 'http://127.0.0.1:' + addr.port
  socket.close()
  await writeFile(
    join(bin, 'test-design-cli'),
    `#!/usr/bin/env node
const fs=require('node:fs')
if(process.argv[2]==='login'){console.log('Logged in with test double');process.exit()}
if(!process.argv.includes('read-only')||!process.argv.includes('--ephemeral')||!fs.existsSync('schema.json'))process.exit(2)
const text=fs.readFileSync(0,'utf8').trim().split('\\n').pop()
const q=JSON.parse(text)
if(q.request==='Round the selected edges together.'){
 if(q.selectedEdges.length!==2 || q.selectedEdges[0].edge!==3 || q.selectedEdges[1].edge!==201) process.exit(5)
 const [first,...extra_edges]=q.selectedEdges
 const edits=[{op:'add',target:0,params:JSON.stringify({name:"Group round",dress:1,radius:6,...first,extra_edges})}]
 fs.writeFileSync('proposal.json',JSON.stringify({summary:'Round selected edges',edits}))
 process.exit(0)
}
if(q.request==='Show the second jaw in brass.' || q.request==='Restore its finish.' || q.request==='Use an invalid finish.'){
 const appearance=q.request.startsWith('Show')?'Brass':q.request.startsWith('Restore')?null:'invalid'
 const edits=[{op:'instance',target:3,params:JSON.stringify({appearance})}]
 fs.writeFileSync('proposal.json',JSON.stringify({summary:'Update display finish',edits}))
 process.exit(0)
}
if(q.request==='Reuse the stored jaw at X 180.'){
 if(!q.measurements?.massGrams || !q.measurements?.centerOfMass) process.exit(7)
 const edits=[{op:'insert',target:1,params:'{"component":1,"x":180,"appearance":"Graphite"}'}]
 fs.writeFileSync('proposal.json',JSON.stringify({summary:'Reuse jaw',edits}))
 process.exit(0)
}
if(q.request==='Detach the jaw and place it at X 120.'){
 if(q.project.components?.[0]?.name!=='Jaw'||q.project.instances?.[1]?.component!==1) process.exit(6)
 const edits=[{op:'instance',target:2,params:'{"parent":0,"x":120}'}]
 fs.writeFileSync('proposal.json',JSON.stringify({summary:'Move the jaw',edits}))
 process.exit(0)
}
if(q.request==='Add a fastened copy at 60 mm.'){
 const edits=[{op:'insert',target:1,params:'{}'},{op:'instance',target:2,params:'{"x":60,"parent":1}'}]
 fs.writeFileSync('proposal.json',JSON.stringify({summary:'Fasten a new copy',edits}))
 process.exit(0)
}
if(q.request==='Set the second mate to a screw.' || q.request==='Detach the second instance.'){
 const screw=q.request.startsWith('Set')
 const params=screw?{mate:4,spin:540,spin_max:720,lead:4}:{parent:0}
 const edits=[{op:'instance',target:2,params:JSON.stringify(params)}]
 fs.writeFileSync('proposal.json',JSON.stringify({summary:screw?'Drive screw':'Detach',edits}))
 process.exit(0)
}
if(q.request==='Repair Plane 1 with edge 3 at 35 degrees.'){
 if(!q.issues.some(row=>row.target===3&&row.message.includes('rotation axis')))process.exit(4)
 const edits=[{op:'set',target:3,params:JSON.stringify({edge:3,angle:35})}]
 fs.writeFileSync('proposal.json',JSON.stringify({summary:'Repair the plane',edits}))
 process.exit(0)
}
if(q.request==='Insert Part 1 into Assembly 1.'){
 const edits=[{op:'insert',target:1,params:'{"x":0,"y":0,"z":0,"angle":0}'}]
 fs.writeFileSync('proposal.json',JSON.stringify({summary:'One linked instance',edits}))
 process.exit(0)
}
const corrected=q.diagnostic.includes('0.01 mm')
const edits=[{op:'add',target:0,params:JSON.stringify({name:"CLI rectangle",width:20,length:10,sketch:true})},{op:'add',target:0,params:JSON.stringify({name:'CLI extrusion',profile:1,depth:corrected?10:0})}]
fs.writeFileSync('proposal.json',JSON.stringify({summary:corrected?'Corrected depth':'Attempt',edits}))
`,
    { mode: 0o700 },
  )
  const server = spawn(
    process.execPath,
    [
      resolve('node_modules/vite/bin/vite.js'),
      'preview',
      '--host',
      '127.0.0.1',
      '--strictPort',
      '--port',
      String(addr.port),
    ],
    { env: { ...process.env, BLOODFORM_AGENT_BIN: join(bin, 'test-design-cli') }, stdio: 'ignore' },
  )
  try {
    await expect
      .poll(async () =>
        fetch(base)
          .then((r) => r.ok)
          .catch(() => false),
      )
      .toBe(true)
    expect((await fetch(base + '/api/cad-agent', { method: 'POST' })).status).toBe(403)
    await page.goto(base)
    const chat = page.getByLabel('Ask Agent')
    await expect(chat).toBeEnabled()
    // The panel rechecks availability on open. Hold that reply until a
    // user has started typing in the already-connected editor.
    let resume!: () => void
    const held = new Promise<void>((resolve) => {
      resume = resolve
    })
    await page.route(
      '**/api/cad-agent',
      async (route) => {
        await held
        await route.continue()
      },
      { times: 1 },
    )
    const response = page.waitForResponse('**/api/cad-agent')
    await page.locator('.agent-toggle').click()
    await chat.fill('Draft')
    resume()
    await (await response).finished()
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
    await expect(chat).toHaveValue('Draft')
    await expect(chat).toBeFocused()
    for (const accept of [true, false]) {
      await chat.fill('Build a rectangular test part.')
      await chat.press('Enter')
      await expect(page.locator('#conversation')).toContainText('Corrected depth')
      await expect(page.locator('#tree .row')).toHaveCount(2)
      await expect(page.locator('#details')).toContainText('2 cm³')
      expect(
        await page.evaluate(
          () => JSON.parse(localStorage.getItem('bloodform:document:1') ?? 'null')?.features.length ?? 0,
        ),
      ).toBe(0)
      if (accept) {
        await page.locator('#agent [data-act=apply]').click()
        await page.locator('[data-act=undo]').click()
      } else await page.locator('#agent [data-act=discard]').click()
      await expect(page.locator('#tree .row')).toHaveCount(0)
    }
    const insert = async () => {
      await chat.fill('Insert Part 1 into Assembly 1.')
      await chat.press('Enter')
    }
    await insert()
    await expect(page.locator('.agent-status')).toContainText('solid')
    await expect(page.locator('#agent [data-act=apply]')).toHaveCount(0)
    await chat.fill('Build a rectangular test part.')
    await chat.press('Enter')
    await page.locator('#agent [data-act=apply]').click()
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
    const studio = await saved()
    for (const action of ['discard', 'apply']) {
      await insert()
      await expect(workspacePicker(page).locator('span')).toHaveText('Assemble')
      await expect(page.locator('#tree .row')).toHaveCount(1)
      await expect(page.locator('#details')).toContainText('2 cm³')
      expect(await saved()).toEqual(studio)
      await page.locator('#agent [data-act=' + action + ']').click()
      if (action === 'apply') {
        expect(await saved()).toEqual({
          ...studio,
          instances: [{ x: 0, y: 0, z: 0, angle: 0 }],
          openTabs: { current: 0, assembly: true, others: [] },
        })
        await page.locator('[data-act=undo]').click()
      }
      await expect(workspacePicker(page).locator('span')).toHaveText('Model')
      expect(await saved()).toEqual(studio)
    }
    await page.locator('[data-act=redo]').click()
    await expect(workspacePicker(page).locator('span')).toHaveText('Assemble')
    expect((await saved()).openTabs).toEqual({ current: 0, assembly: true, others: [] })
    await expect(page.locator('#tree .row')).toHaveCount(1)
    await chat.fill('Add a fastened copy at 60 mm.')
    await chat.press('Enter')
    await expect(page.locator('.mates button')).toHaveText('Fastened · 2 to 1')
    expect((await saved()).instances).toHaveLength(1)
    await page.locator('#agent [data-act=apply]').click()
    expect((await saved()).instances[1]).toMatchObject({ parent: 1, x: 60 })
    await chat.fill('Set the second mate to a screw.')
    await chat.press('Enter')
    await expect(page.locator('.mates button')).toHaveText('Screw · 2 to 1')
    expect((await saved()).instances[1]).not.toHaveProperty('mate')
    await page.locator('#agent [data-act=apply]').click()
    expect((await saved()).instances[1]).toMatchObject({ mate: 4, spin: 540, spin_max: 720, lead: 4 })
    await chat.fill('Detach the second instance.')
    await chat.press('Enter')
    await page.locator('#agent [data-act=apply]').click()
    const detached = (await saved()).instances[1]
    expect(detached).toMatchObject({ x: 60, angle: 540, z: 6 })
    expect(detached).not.toHaveProperty('mate')
    expect(detached).not.toHaveProperty('spin')
    await openProject(page, planeProject())
    await expect(page.locator('.row.failed')).toHaveCount(1)
    await chat.fill('Repair Plane 1 with edge 3 at 35 degrees.')
    await chat.press('Enter')
    await page.locator('#agent [data-act=apply]').click()
    await expect(page.locator('.row.failed')).toHaveCount(0)
    expect((await saved()).features[2]).toMatchObject({ edge: 3, angle: 35 })
    await page.locator('.agent-toggle').click()
    await openProject(page, extrusion())
    await expect(page.locator('.datum')).toHaveCount(0)
    await page.mouse.click(...(await pickPoint(page, 'top3')))
    await page.keyboard.down('Shift')
    await page.mouse.click(...(await pickPoint(page, 'vertical1')))
    await page.keyboard.up('Shift')
    await expect(page.locator('.chosen-edge')).toHaveCount(2)
    await page.locator('.agent-toggle').click()
    await chat.fill('Round the selected edges together.')
    await chat.press('Enter')
    await expect(page.locator('#details')).toContainText('161.55 cm³')
    expect((await saved()).features).toHaveLength(2)
    await page.locator('#agent [data-act=apply]').click()
    expect((await saved()).features[2]).toMatchObject({
      dress: 1,
      reference: 2,
      edge: 3,
      radius: 6,
      extra_edges: [{ reference: 2, edge: 201 }],
    })
    const jaw = { name: 'Jaw', material: 'Steel' as const, features: extrusion(15, 8).features }
    const fixture = extrusion()
    fixture.name = 'Fixture'
    fixture.start_in_assembly = true
    fixture.components = [jaw]
    fixture.instances.push({ x: 90, y: 0, z: 0, angle: 0, parent: 1, component: 1 })
    await openProject(page, fixture)
    await chat.fill('Detach the jaw and place it at X 120.')
    await chat.press('Enter')
    await page.locator('#agent [data-act=apply]').click()
    expect((await saved()).components).toEqual([JSON.parse(JSON.stringify(jaw))])
    expect((await saved()).instances[1]).toMatchObject({ x: 120, component: 1 })
    expect((await saved()).instances[1].parent ?? 0).toBe(0)
    await chat.fill('Reuse the stored jaw at X 180.')
    await chat.press('Enter')
    await page.locator('#agent [data-act=apply]').click()
    const before = await saved()
    expect(before.instances[2]).toMatchObject({ x: 180, component: 1, appearance: 'Graphite' })
    expect(before.components).toHaveLength(1)
    await chat.fill('Show the second jaw in brass.')
    await chat.press('Enter')
    await expect(page.locator('#agent [data-act=apply]')).toBeVisible()
    expect(await saved()).toEqual(before)
    await page.locator('#agent [data-act=apply]').click()
    const shown = await saved()
    expect(shown.instances[2].appearance).toBe('Brass')
    expect(shown.components).toEqual(before.components)
    expect(shown.instances[1]).toEqual(before.instances[1])
    await page.locator('[data-act=undo]').click()
    expect(await saved()).toEqual(before)
    await chat.fill('Restore its finish.')
    await chat.press('Enter')
    await page.locator('#agent [data-act=apply]').click()
    const restored = await saved()
    expect(restored.instances[2].appearance).toBeUndefined()
    await chat.fill('Use an invalid finish.')
    await chat.press('Enter')
    await expect(page.locator('.agent-status')).toContainText('valid BloodForm')
    await expect(page.locator('#agent [data-act=apply]')).toHaveCount(0)
    expect(await saved()).toEqual(restored)
  } finally {
    server.kill()
    await rm(bin, { recursive: true, force: true })
  }
})
