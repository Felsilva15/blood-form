import { el, render } from './panels'
import { initIcons } from './icons'
import {
  readProject,
  type Project,
  type PartConfiguration,
  type AssemblyConfiguration,
  type ConfigurationOverride,
} from './project'

type ConfigurationChange<Save, Apply> = {
  error: string
  index: number
  save?: Save
  remove: boolean
  apply?: Apply
  material?: Project['material']
}

// The workbench chooses the fields, creates the snapshot and checks whether
// each override can still be applied. Stage its edits on a private copy until
// both v1 validation and the normal rebuild have succeeded.
export function configurationEditor(
  dialog: HTMLDialogElement,
  source: Project,
  commit: (doc: Project, fit: boolean) => void,
  assembly = false,
) {
  const state = assembly
    ? {
        assembly,
        assembly_configurations: source.assembly_configurations,
        assembly_current: {
          material: source.material,
          materials: source.components?.map((c) => c.material) ?? [],
          instances: source.instances,
        },
      }
    : { rows: source.features, configurations: source.configurations, config_material: source.material }
  dialog.innerHTML = render('configurations', state)
  el('cancel').onclick = () => dialog.close()
  const change = (mode: string, tool_id = -1, name = '') => {
    try {
      const doc = structuredClone(source)
      let fit = false
      if (assembly) {
        const plan: ConfigurationChange<AssemblyConfiguration, AssemblyConfiguration> = JSON.parse(
          render('assembly-change', { ...state, mode, tool_id, name }),
        )
        if (plan.error) throw new Error(plan.error)
        if (plan.save) (doc.assembly_configurations ??= [])[plan.index] = plan.save
        if (plan.remove) doc.assembly_configurations!.splice(plan.index, 1)
        if (plan.apply) {
          doc.material = plan.apply.material
          for (const [i, material] of plan.apply.materials.entries()) {
            doc.components![i] = { ...doc.components![i], material }
          }
          for (const [i, instance] of plan.apply.instances.entries()) doc.instances[i] = instance
          fit = true
        }
      } else {
        const config_values = source.features.map((row) =>
          Object.fromEntries(Object.entries(row).filter(([, value]) => typeof value === 'number')),
        )
        const plan: ConfigurationChange<PartConfiguration, ConfigurationOverride[]> = JSON.parse(
          render('configuration-change', { ...state, config_values, mode, tool_id, name }),
        )
        if (plan.error) throw new Error(plan.error)
        if (plan.save) (doc.configurations ??= [])[plan.index] = plan.save
        if (plan.remove) doc.configurations!.splice(plan.index, 1)
        if (plan.material) doc.material = plan.material
        for (const { feature, dimensions, hidden, parameters, measures } of plan.apply ?? []) {
          for (const { index, value } of measures ?? [])
            doc.features[feature - 1].constraints![index - 1].value = value
          Object.assign(doc.features[feature - 1], dimensions, {
            hidden,
            parameters: parameters || undefined,
          })
        }
        fit = !!plan.apply?.length
      }
      commit(readProject(JSON.stringify(doc)), fit)
      dialog.close()
    } catch (error) {
      el('configuration-feedback').innerHTML = render('alert', { name: (error as Error).message })
    }
  }
  const form = dialog.querySelector('form')
  if (form)
    form.onsubmit = (event) => {
      event.preventDefault()
      change('save', -1, form.querySelector('input')!.value)
    }
  for (const target of dialog.querySelectorAll<HTMLButtonElement>('[data-change]')) {
    target.onclick = () => change(target.dataset.change!, Number(target.dataset.index))
  }
  initIcons()
  dialog.showModal()
  dialog.scrollTop = 0
  form?.querySelector('input')?.focus()
}
