import { useEffect, useState } from 'react'
import { resolveRedaction } from '../core/references'
import { useEditor } from '../core/store'

export interface LayerFolds {
  collapsed: ReadonlySet<string>
  toggle: (key: string) => void
}

/** Owned by the shell so hiding the inspector doesn't forget the user's branches. */
export function useLayerFolds(): LayerFolds {
  const [collapsed, setCollapsed] = useState(() => new Set<string>())
  useEffect(
    () =>
      useEditor.subscribe((state, prev) => {
        if (state.documentEpoch !== prev.documentEpoch) {
          setCollapsed(new Set())
          return
        }
        // Reveal a newly targeted descendant, never the entire multi-selection. Ordinary
        // edits, including edits to a child the user just folded away, keep the branch shut.
        if (state.selectedIds.length !== 1) return
        const drawing = state.privacy?.activeId
        const focus = state.textFocus && state.textFocus !== prev.textFocus
        if (
          !focus &&
          prev.selectedIds.length === 1 &&
          state.selectedId === prev.selectedId &&
          (!drawing || drawing === prev.privacy?.activeId)
        )
          return
        const { layers } = state.project
        const child = resolveRedaction(layers, state.selectedId)
        const layer = child?.source ?? layers.find((l) => l.id === state.selectedId)
        if (!layer) return
        // Selecting the header of a legacy one-member group is a whole-group selection.
        if (
          !child &&
          !drawing &&
          !focus &&
          (!layer.groupId || !layers.some((l) => l !== layer && l.groupId === layer.groupId))
        )
          return
        const keys: string[] = []
        if (layer.groupId) keys.push(`group:${layer.groupId}`)
        if (child || drawing) keys.push(`source:${layer.id}`)
        if (keys.length)
          setCollapsed((old) => {
            if (!keys.some((key) => old.has(key))) return old
            const next = new Set(old)
            for (const key of keys) next.delete(key)
            return next
          })
      }),
    [],
  )
  function toggle(key: string) {
    setCollapsed((old) => {
      const next = new Set(old)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }
  return { collapsed, toggle }
}
