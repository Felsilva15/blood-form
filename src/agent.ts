import {
  empty,
  feature,
  mateFields,
  orientationFields,
  readProject,
  removeFeature,
  type EdgeRef,
  type Project,
} from './project.ts'
import { el, render } from './panels'
import { initIcons } from './icons'
import { errors, type Engine, type Part, type FaceRef } from './engine'
const endpoint = '/api/cad-agent'
const headers = { 'x-cad-client': 'workbench', 'content-type': 'application/json' }
type Conversation = { messages: { user: boolean; text: string }[]; draft: string; status: string }
const conversations = new WeakMap<object, Conversation>()
let current: Conversation
let ready = false
let controller: AbortController | undefined
const online = location.protocol === 'http:'
let context: { project: Project; selected: number; preview: boolean; assembly: boolean } | undefined
const input = () => el('agent').querySelector('textarea')!

// Keep chat in memory for the lifetime of the tab, independent of document edits.
export function activateChat(session: object) {
  if (context) current.draft = input().value
  context = undefined
  stop()
  current = conversations.get(session) ?? { messages: [], draft: '', status: '' }
  conversations.set(session, current)
}

export function chat(project: Project, selected: number, preview: boolean, assembly: boolean) {
  if (context) current.draft = input().value
  context = { project, selected, preview, assembly }
  el('agent').innerHTML = render('agent', {
    rows: project.features,
    selected: assembly ? -1 : selected,
    preview,
    online,
    ready,
    messages: current.messages,
    status: current.status,
    busy: !!controller,
  })
  initIcons()
  input().value = current.draft
  el('conversation').scrollTop = el('conversation').scrollHeight
}
function update(text = current.status) {
  current.status = text
  if (context) chat(context.project, context.selected, context.preview, context.assembly)
}
let connectionCheck = 0
export async function connect() {
  if (!online) return
  const check = ++connectionCheck
  let available = false
  try {
    available = !!(await (await fetch(endpoint, { headers })).json()).ready
  } catch {
    available = false
  }
  // Opening the panel rechecks the connection. An unchanged or stale
  // response must leave the focused editor and its caret in place.
  if (check !== connectionCheck || ready === available) return
  ready = available
  update()
}
export function stop() {
  if (!controller) return
  controller.abort()
  controller = undefined
  update('Request stopped.')
}
export function busy() {
  return !!controller
}
export function decide(accept: boolean) {
  current.messages.push({ user: false, text: accept ? 'Changes applied.' : 'Proposal discarded.' })
  current.status = ''
}
const placementKeys = ['x', 'y', 'z', 'angle', ...orientationFields]
const jointKeys = [...placementKeys, 'parent', ...mateFields]
export function modify(
  engine: Engine,
  base: Project,
  edits: { op: string; target: number; params: string }[],
) {
  let doc = structuredClone(base)
  let index = -1
  let assembly = false
  if (!Array.isArray(edits) || edits.length > 128) throw new Error('Invalid feature list')
  for (const { op, target, params } of edits) {
    const data = JSON.parse(params)
    if (!data || Array.isArray(data) || typeof data !== 'object')
      throw new Error('Expected a parameter object')
    if (op === 'instance') {
      index = target - 1
      const row = doc.instances[index]
      if (
        !Number.isInteger(target) ||
        !row ||
        Object.keys(data).some((key) => !['fixed', 'suppressed', 'appearance', ...jointKeys].includes(key))
      )
        throw new Error('Choose an existing instance and supported placement parameters.')
      if (row.mate === 15 && jointKeys.some((key) => key in data))
        throw new Error('Release the rigid member before editing its placement.')
      if (row.fixed && data.fixed !== false && jointKeys.some((key) => key in data))
        throw new Error('Unfix the instance before editing its placement.')
      if ('parent' in data || 'mate' in data || 'driver' in data) {
        const parent = 'parent' in data ? data.parent : (row.parent ?? 0)
        if (!Number.isInteger(parent) || parent < 0 || parent > index)
          throw new Error('Choose an earlier instance.')
        Object.assign(row, engine.rebase(doc.instances, index, parent, data.mate, data.driver))
      }
      Object.assign(row, data)
      if (data.appearance === null) delete row.appearance
      assembly = true
      continue
    }
    if (op === 'insert') {
      if (
        target !== 1 ||
        Object.keys(data).some((k) => !['component', 'appearance', ...placementKeys].includes(k))
      ) {
        throw new Error(
          'Insert accepts a stored component number, XYZ offsets, rotation angles and appearance.',
        )
      }
      index = doc.instances.push({ x: 0, y: 0, z: 0, angle: 0, ...data }) - 1
      assembly = true
      continue
    }
    if (assembly) throw new Error('Place all assembly operations after the feature edits.')
    if (op === 'new') {
      doc = { ...empty(), name: data.name }
      index = -1
      continue
    }
    if (op === 'material') {
      doc.material = data.material
      continue
    }
    if (Object.keys(data).some((k) => !Object.hasOwn(feature({}), k)))
      throw new Error('Unknown feature parameter')
    if (op === 'add') {
      index = doc.features.push(feature(data)) - 1
      continue
    }
    if (!Number.isInteger(target) || !doc.features[target - 1]) throw new Error('Unknown feature')
    index = target - 1
    if (op === 'set') {
      doc.features[index] = { ...doc.features[index], ...data }
      if (doc.features[index].parameters) {
        for (const link of engine.parameterValues(doc.features.slice(0, index + 1))) {
          if (link.index === index && Object.hasOwn(data, link.key))
            throw new Error(link.key + ' is linked. Edit its parameter expression instead.')
        }
      }
    } else if (op === 'remove') {
      removeFeature(doc, index)
      index = -1
    } else throw new Error('Unknown edit')
  }
  return { doc: readProject(JSON.stringify(doc)), index, assembly }
}
export async function ask(
  request: string,
  engine: Engine,
  part: Part | null,
  selectedEdges: EdgeRef[],
  face: FaceRef | undefined,
  preview: (doc: Project, index: number, assembly: boolean) => void,
) {
  if (!context || !ready || controller || !request.trim()) return
  const { project, selected } = context
  const { messages } = current
  controller = new AbortController()
  const { signal } = controller
  const payload = {
    request,
    project,
    workspace: context.assembly ? 'Assembly 1' : 'Part Studio 1',
    selection: Math.max(0, selected + 1),
    selectedEdge: selectedEdges.at(-1) ?? null,
    selectedEdges,
    selectedFace: face ? { reference: face.owner + 1, face: face.code } : null,
    issues: [...(part?.frames ?? [])]
      .filter(([index, frame]) => index >= 0 && frame.error && !project.features[index]?.hidden)
      .map(([index, frame]) => ({ target: index + 1, message: errors[frame.error] })),
    measurements: part
      ? {
          volume: (part.analytic ?? part).volume,
          area: (part.analytic ?? part).area,
          bounds: part.box,
          analytic: !!part.analytic && !part.weighed?.mixed,
          ...(part.weighed && {
            mixed: part.weighed.mixed,
            massGrams: part.weighed.mass,
            centerOfMass: part.weighed.center,
          }),
          topology: part.topology,
        }
      : null,
    history: messages.slice(-8),
  }
  messages.push({ user: true, text: request })
  input().value = ''
  let diagnostic = ''
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      update(
        attempt
          ? 'Blood rejected the edit. Asking the agent for a correction…'
          : 'Planning with the design agent…',
      )
      const response = await fetch(endpoint, {
        headers,
        method: 'POST',
        body: JSON.stringify({ ...payload, diagnostic }),
        signal,
      })
      const answer = await response.json()
      signal.throwIfAborted()
      if (!response.ok) throw new Error(answer.error || 'No proposal received.')
      try {
        if (typeof answer.summary !== 'string' || !Array.isArray(answer.edits))
          throw new Error('Invalid answer')
        if (answer.edits.length) {
          const { doc, index, assembly } = modify(engine, project, answer.edits)
          preview(doc, index, assembly)
        }
        messages.push({ user: false, text: answer.summary.slice(0, 8000) })
        current.status = answer.edits.length ? 'Preview only · Check the model and apply or discard.' : ''
        return
      } catch (e) {
        diagnostic = String(e) + ' Failed proposal: ' + JSON.stringify(answer.edits).slice(0, 8000)
        if (attempt) throw e
      }
    }
  } catch (e) {
    if (!signal.aborted) current.status = String(e)
  } finally {
    if (controller?.signal === signal) {
      controller = undefined
      update()
    }
  }
}
