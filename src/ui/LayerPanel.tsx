import { useRef, useState, type PointerEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Shield,
  Group,
  Layers,
  Lock,
  LockOpen,
  Plus,
  Trash2,
  Type,
} from 'lucide-react'
import type { Actions, Layer } from '../model'
import { getAsset } from '../assets'
import { useEditor } from '../core/store'
import { expandGroupSelection } from '../core/selection'
import { MarkerDot } from './MarkerPanel'
import { AnnotationIcon } from './AnnotationPanel'
import { Button } from './primitives'

interface PanelProps extends Pick<Actions, 'importImages' | 'busy'> {
  layers: Layer[]
  ids: string[]
  cropping: boolean
}
function dragTarget(e: PointerEvent) {
  const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-layer]')
  if (!row?.dataset.layer) return
  const bounds = row.getBoundingClientRect()
  return { id: row.dataset.layer, above: e.clientY < bounds.top + bounds.height / 2 }
}

export function LayerPanel({ layers, ids, cropping, busy, importImages }: PanelProps) {
  const { toggle, select, selectMany, patch, moveTo, duplicate, remove, reorder } =
    useEditor.getState()
  const [editing, setEditing] = useState<string | null>(null)
  const [target, setTarget] = useState<ReturnType<typeof dragTarget>>()
  const list = useRef<HTMLDivElement>(null)
  const active = ids.at(-1)
  const picked = new Set(ids)
  // Inline text editing narrows selectedIds to one member without dissolving
  // its group, but reorder still moves the whole group. Use the expanded set
  // for boundary checks and drop-target exclusion.
  const moving = new Set(expandGroupSelection(layers, ids))
  const blocked = layers.some((l) => picked.has(l.id) && l.locked)
  const selected = layers.filter((l) => picked.has(l.id))
  const anchor = layers.findIndex((l) => l.id === active)
  function canMove(direction: number) {
    return (
      active && !blocked && !moving.has(direction > 0 ? layers[layers.length - 1].id : layers[0].id)
    )
  }
  return (
    <section className="ps-layers" inert={cropping}>
      <h2>
        <Layers />
        图层<span>{layers.length}</span>
        <Button hint="添加图片图层" disabled={!!busy || cropping} onClick={importImages}>
          <Plus />
        </Button>
        <Button
          hint="添加文字图层"
          disabled={!!busy || cropping}
          onClick={() => useEditor.getState().addText()}
        >
          <Type />
        </Button>
      </h2>
      {layers.length ? (
        <div className="ps-list" ref={list}>
          {[...layers]
            .reverse()
            .map(({ id, name, assetId, visible, locked, groupId, redactions, text, annotation, marker }, index) => {
              const over = target?.id === id
              return (
                <div
                  key={id}
                  className="ps-row"
                  data-layer={id}
                  data-active={picked.has(id)}
                  data-hidden={!visible}
                  data-drop={over ? (target.above ? 'above' : 'below') : undefined}
                >
                  <button
                    type="button"
                    aria-label="拖动排序"
                    title="拖动排序"
                    className="ps-grip"
                    disabled={locked || (picked.has(id) && blocked)}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return
                      e.currentTarget.setPointerCapture(e.pointerId)
                      if (!picked.has(id)) select(id)
                    }}
                    onPointerMove={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                      const pane = list.current
                      if (pane) {
                        const b = pane.getBoundingClientRect()
                        if (e.clientY < b.top + 15) pane.scrollTop -= 12
                        if (e.clientY > b.bottom - 15) pane.scrollTop += 12
                      }
                      const dest = dragTarget(e)
                      setTarget(dest && !moving.has(dest.id) ? dest : undefined)
                    }}
                    onPointerUp={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                      const dest = dragTarget(e)
                      if (dest && !moving.has(dest.id)) moveTo(id, dest.id, dest.above)
                      setTarget(undefined)
                    }}
                    onLostPointerCapture={() => setTarget(undefined)}
                  >
                    <GripVertical />
                  </button>
                  {editing === id ? (
                    <input
                      autoFocus
                      className="ps-rename"
                      aria-label="图层名称"
                      defaultValue={name}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return
                        if (e.key === 'Escape') {
                          e.currentTarget.value = name
                          e.currentTarget.blur()
                        }
                        if (e.key === 'Enter') e.currentTarget.blur()
                      }}
                      onBlur={(e) => {
                        const value = e.currentTarget.value.trim()
                        if (value && value !== name) patch(id, { name: value })
                        setEditing(null)
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="ps-name"
                      aria-pressed={picked.has(id)}
                      title={name + ' · 双击重命名'}
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey) toggle(id)
                        else if (e.shiftKey && anchor >= 0) {
                          const position = layers.length - 1 - index
                          const range = layers.slice(
                            Math.min(anchor, position),
                            Math.max(anchor, position) + 1,
                          )
                          selectMany((position < anchor ? range.reverse() : range).map((l) => l.id))
                        } else select(id)
                      }}
                      onDoubleClick={() => setEditing(id)}
                      onKeyDown={(e) => {
                        if (e.key === 'F2') setEditing(id)
                      }}
                    >
                      {redactions?.length ? (
                        <Shield className="ps-protected-icon" aria-label="已打码" />
                      ) : marker ? (
                        <MarkerDot {...marker} />
                      ) : annotation ? (
                        <AnnotationIcon kind={annotation.kind} />
                      ) : text ? (
                        <Type className="ps-protected-icon" aria-label="文字图层" />
                      ) : (
                        <img alt="" draggable={false} src={getAsset(assetId ?? '').image.src} />
                      )}
                      {groupId && <Group aria-label="组合成员" />}
                      <span>{name}</span>
                    </button>
                  )}
                  <Button
                    hint={
                      groupId
                        ? locked
                          ? '解锁组合'
                          : '锁定组合'
                        : locked
                          ? '解锁图层'
                          : '锁定图层'
                    }
                    onClick={() => patch(id, { locked: !locked })}
                  >
                    {locked ? <Lock /> : <LockOpen />}
                  </Button>
                  <Button
                    hint={
                      groupId
                        ? visible
                          ? '隐藏组合'
                          : '显示组合'
                        : visible
                          ? '隐藏图层'
                          : '显示图层'
                    }
                    onClick={() => patch(id, { visible: !visible })}
                  >
                    {visible ? <Eye /> : <EyeOff />}
                  </Button>
                </div>
              )
            })}
        </div>
      ) : (
        <div className="ps-empty">
          <Layers />
          暂无图层
        </div>
      )}
      {layers.length > 0 && (
        <div className="ps-layer-actions">
          <Button
            hint="上移一层"
            disabled={!canMove(1)}
            onClick={() => active && reorder(active, 1)}
          >
            <ArrowUp />
          </Button>
          <Button
            hint="下移一层"
            disabled={!canMove(-1)}
            onClick={() => active && reorder(active, -1)}
          >
            <ArrowDown />
          </Button>
          <Button
            hint="复制图层 (Ctrl+D)"
            disabled={!active || blocked}
            onClick={() => active && duplicate(active)}
          >
            <Copy />
          </Button>
          {selected.length > 1 && (
            <Button
              hint={blocked ? '解锁所选图层' : '锁定所选图层'}
              onClick={() =>
                useEditor
                  .getState()
                  .patchMany(Object.fromEntries(ids.map((id) => [id, { locked: !blocked }])))
              }
            >
              {blocked ? <LockOpen /> : <Lock />}
            </Button>
          )}
          <Button
            hint="删除图层 (Delete)"
            disabled={!active || blocked}
            onClick={() => active && remove(active)}
          >
            <Trash2 />
          </Button>
        </div>
      )}
    </section>
  )
}
