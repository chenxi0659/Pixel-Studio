import { EyeOff, Image, Layers, Lock, Shield, ShieldAlert } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { useEditor } from '../core/store'
import type { Layer, PresetEdit } from '../model'
import { hasHiddenRedactions } from './layerActions'

/** A child is addressed by parent and window, never by a top-level selection command. */
export function PresetRows({ parent, activeId }: { parent: Layer; activeId?: string }) {
  const blocked = useEditor(
    (s) =>
      Boolean(s.presetGesture || s.privacy || s.cropDraft || s.redactionGesture) ||
      (s.tool !== 'select' && s.tool !== 'hand'),
  )
  const { editPreset, selectPresetWindow } = useEditor.getState()
  return parent.preset?.windows.map(({ id, image }, index) => {
    const hidden = !parent.visible || !image.visible
    const locked = parent.locked || image.locked
    const label = `子图 ${index + 1} · ${image.name}`
    const risk = hasHiddenRedactions(image)
    const Icon = risk ? ShieldAlert : image.redactions?.length ? Shield : Image
    return (
      <div
        className="ps-row ps-preset-row"
        key={id}
        data-preset-parent={parent.id}
        data-preset-window={id}
        data-image-id={image.id}
        data-active={activeId === id}
        data-hidden={hidden}
        onContextMenu={(event) => event.preventDefault()}
      >
        <button
          className="ps-name"
          type="button"
          title={label + (risk ? ' · 有隐藏的打码层' : '')}
          aria-label={`编辑${label}`}
          aria-pressed={activeId === id}
          disabled={blocked || hidden || locked}
          onKeyDown={(event) => {
            if (event.key === ' ') event.stopPropagation()
          }}
          onClick={() => (activeId ? selectPresetWindow(id, 'image') : editPreset(parent.id, id))}
        >
          <Icon className={risk ? 'ps-protected-icon ps-risk' : undefined} />
          <span>{label}</span>
          {locked && <Lock />}
          {hidden && <EyeOff />}
        </button>
      </div>
    )
  })
}

/** In either mode the only layer actions are choosing pictures within this preset. */
export function PresetWindowList({ edit }: { edit: PresetEdit }) {
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    list.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest' })
  }, [edit.windowId])
  return (
    <section className="ps-layers ps-preset-list" aria-label="预设子图">
      <h2>
        <Layers />
        预设子图<span>{edit.parent.preset.windows.length}</span>
      </h2>
      <div className="ps-list" ref={list}>
        <PresetRows parent={edit.parent} activeId={edit.windowId} />
      </div>
    </section>
  )
}
