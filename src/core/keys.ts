import type { Actions } from '../model'
import { isInk } from '../ink'
import { resolveRedaction } from './references'
import { nudgeRegion } from './redactionEdits'
import { editableLayerIds, expandGroupSelection } from './selection'
import { useEditor } from './store'
export function shortcut(event: KeyboardEvent, actions: Actions) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    document.querySelector('[role="dialog"],[role="menu"],[role="alertdialog"]') ||
    (event.target instanceof HTMLElement &&
      (event.target.isContentEditable ||
        event.target.closest('input,textarea,select,[role="slider"]')))
  )
    return
  const key = event.key.toLowerCase(),
    mod = event.ctrlKey || event.metaKey
  const e = useEditor.getState(),
    id = e.selectedId
  // Keep the first native cut, but don't cut the next selected layer on key repeat.
  if (mod && key === 'x' && event.repeat) {
    event.preventDefault()
    return
  }
  // Both modes preserve the previous selection while its handles are hidden.
  const preserveSelection = e.tool === 'picker' || e.tool === 'text'
  if (preserveSelection && !mod && (key === 'delete' || key.startsWith('arrow'))) {
    event.preventDefault()
    return
  }
  if (e.privacy && mod && ['n', 'i', 'a', 'd', 'g', 'o', 's'].includes(key)) {
    event.preventDefault()
    return
  }
  if (e.privacy && !mod && !['1', '0', 'h', 'v'].includes(key)) {
    if (key === 'enter' && event.target instanceof HTMLElement && event.target.closest('button'))
      return
    if (key === 'escape' || key === 'enter' || key === 'r' || key === 'delete') {
      event.preventDefault()
      if (!event.repeat && !actions.busy) {
        if (key === 'delete') {
          if (e.privacy.activeId) e.removeRedaction(e.privacy.activeId)
        } else e.endPrivacy()
      }
    }
    return
  }
  if (e.cropDraft) {
    if (key === 'enter' || key === 'escape') {
      event.preventDefault()
      if (!event.repeat && !actions.busy) (key === 'enter' ? e.applyCrop : e.cancelCrop)()
    } else if (mod && ['a', 'g', 'd', 'e', 'i', 'n', 'z', 'y', 'o', 's'].includes(key))
      event.preventDefault()
    else if (!mod && key === '0') e.zoomTo('fit')
    else if (!mod && key === '1') e.zoomTo(1)
    return
  }
  const commands: Record<string, () => void> = mod
    ? {
        n: actions.newProject,
        o: actions.openProject,
        s: event.shiftKey ? actions.saveProjectAs : actions.saveProject,
        i: actions.importImages,
        e: actions.exportPng,
        z: event.shiftKey ? e.redo : e.undo,
        y: e.redo,
        d: () => id && e.duplicate(id),
        g: event.shiftKey ? e.ungroup : e.group,
        a: () => e.selectMany(editableLayerIds(e.project.layers)),
      }
    : {
        v: () => e.setTool('select'),
        i: () => e.setTool('picker'),
        n: () => e.setTool('marker'),
        a: () => {
          if (isInk(e.annotationStyle.kind)) e.configureAnnotation({ kind: 'arrow' })
          e.setTool('annotate')
        },
        b: () => {
          e.configureAnnotation({ kind: 'pen' })
          e.setTool('annotate')
        },
        j: () => {
          e.configureAnnotation({ kind: 'highlighter' })
          e.setTool('annotate')
        },
        c: e.beginCrop,
        r: e.beginPrivacy,
        t: () => e.setTool('text'),
        h: () => e.setTool('hand'),
        0: () => e.zoomTo('fit'),
        1: () => e.zoomTo(1),
        escape: () => {
          if (!preserveSelection) e.select(null)
          e.setTool('select')
        },
        delete: () => id && e.remove(id),
      }
  const step = event.shiftKey ? 10 : 1
  const shift: Record<string, number[]> = {
    arrowleft: [-step, 0],
    arrowright: [step, 0],
    arrowup: [0, -step],
    arrowdown: [0, step],
  }
  if (!mod && id && Object.hasOwn(shift, key)) {
    event.preventDefault()
    const [dx, dy] = shift[key]
    const child = resolveRedaction(e.project.layers, id)
    if (child) {
      if (!actions.busy) e.patchRedaction(id, { region: nudgeRegion(child, dx, dy) })
      return
    }
    const selected = new Set(expandGroupSelection(e.project.layers, e.selectedIds))
    const items = e.project.layers.filter((l) => selected.has(l.id))
    if (!actions.busy && !items.some((l) => l.locked))
      e.patchMany(Object.fromEntries(items.map((l) => [l.id, { x: l.x + dx, y: l.y + dy }])))
  } else if (Object.hasOwn(commands, key)) {
    event.preventDefault()
    if (!actions.busy && !event.repeat) commands[key]()
  }
}
