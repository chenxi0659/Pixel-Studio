import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import {
  ArrowDown,
  ArrowUp,
  Brush,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Group,
  LayoutDashboard,
  Layers,
  Lock,
  LockOpen,
  Plus,
  RectangleHorizontal,
  Shield,
  ShieldAlert,
  Trash2,
  Type,
} from 'lucide-react'
import type { Actions, Layer, Privacy, RedactionLayer } from '../model'
import { getAsset } from '../assets'
import { observeThumbnail } from '../assets/preview'
import { layerContent, redactionLayers } from '../core/references'
import { useEditor } from '../core/store'
import { effectNames, hasHiddenRedactions, layerActions } from './layerActions'
import { layerTree } from './layerTree'
import { BranchToggle, GroupRow } from './LayerBranch'
import type { LayerFolds } from './useLayerFolds'
import { RedactionRows } from './RedactionRows'
import { PresetRows } from './PresetRows'
import { MarkerDot } from './MarkerPanel'
import { AnnotationIcon } from './AnnotationPanel'
import { Button } from './primitives'

interface PanelProps extends Pick<Actions, 'importImages' | 'busy'> {
  folds: LayerFolds
  layers: Layer[]
  ids: string[]
  cropping: boolean
  privacy: Privacy | null
}
function dragTarget(e: PointerEvent) {
  const row = document
    .elementFromPoint(e.clientX, e.clientY)
    ?.closest<HTMLElement>('[data-layer],[data-group]')
  if (!row) return
  const bounds = row.getBoundingClientRect()
  // An expanded segment already exposes its last row as a separate drop target.
  const above =
    (!!row.dataset.group && !!row.querySelector('[aria-expanded=true]')) ||
    e.clientY < bounds.top + bounds.height / 2
  const id = row.dataset.layer ?? (above ? row.dataset.top : row.dataset.bottom)
  if (id) return { id, above, header: !!row.dataset.group }
}

const LayerThumbnail = memo(function LayerThumbnail({ image }: { image: HTMLImageElement }) {
  return (
    <img
      ref={(target) => (target ? observeThumbnail(image, target) : undefined)}
      alt=""
      draggable={false}
    />
  )
})

function thumbnail(layer: Layer) {
  if (hasHiddenRedactions(layer))
    return (
      <ShieldAlert className="ps-protected-icon ps-risk" aria-label="有隐藏的打码层，无法导出" />
    )
  if (layer.redactions?.length) return <Shield className="ps-protected-icon" aria-label="已打码" />
  const content = layerContent(layer)
  switch (content.kind) {
    case 'preset':
      return <LayoutDashboard className="ps-protected-icon" aria-label="多图预设" />
    case 'image':
      return <LayerThumbnail image={getAsset(content.value).image} />
    case 'marker':
      return <MarkerDot {...content.value} />
    case 'annotation':
      return <AnnotationIcon kind={content.value.kind} />
    case 'text':
      return <Type className="ps-protected-icon" aria-label="文字图层" />
  }
}

function RedactionRow({ child, active }: { child: RedactionLayer; active: boolean }) {
  const { select, patchRedaction } = useEditor.getState()
  const { id, value, source, visible, locked, index } = child
  const Icon = value.kind === 'rect' ? RectangleHorizontal : Brush
  const name = `${effectNames[value.effect]} ${index + 1}`
  return (
    <div
      className="ps-row ps-redaction-row"
      data-source-id={source.id}
      data-redaction={value.id}
      data-active={active}
      data-hidden={!visible || !source.visible}
    >
      <button
        type="button"
        className="ps-name"
        title={`${name} · ${value.kind === 'rect' ? '矩形' : '画笔'} · ${source.name}`}
        aria-pressed={active}
        onClick={() => select(id)}
      >
        <Icon />
        <span>{name}</span>
      </button>
      <Button
        hint={locked ? '解锁打码层' : '锁定打码层'}
        disabled={!!source.locked}
        onClick={() => patchRedaction(id, { locked: !locked })}
      >
        {locked ? <Lock /> : <LockOpen />}
      </Button>
      <Button
        hint={visible ? '隐藏打码层' : '显示打码层'}
        disabled={!!source.locked}
        onClick={() => patchRedaction(id, { visible: !visible })}
      >
        {visible ? <Eye /> : <EyeOff />}
      </Button>
    </div>
  )
}

export function LayerPanel({
  layers,
  ids,
  cropping,
  privacy,
  busy,
  importImages,
  folds,
}: PanelProps) {
  const { toggle, select, selectMany, patch, moveTo, duplicate, remove, reorder, endPrivacy } =
    useEditor.getState()
  const epoch = useEditor((s) => s.documentEpoch)
  const [editing, setEditing] = useState<{ id: string; epoch: number } | null>(null)
  const [target, setTarget] = useState<ReturnType<typeof dragTarget>>()
  const list = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    grip: HTMLButtonElement
    pointerId: number
    interrupted?: boolean
  } | null>(null)
  function cancel() {
    if (!drag.current) return
    const { grip, pointerId } = drag.current
    drag.current = null
    if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId)
    setTarget(undefined)
  }
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (!drag.current || ['Control', 'Shift', 'Meta', 'Alt'].includes(event.key)) return
      if (event.key === 'Escape') event.preventDefault()
      cancel()
    }
    const unsubscribe = useEditor.subscribe((state, previous) => {
      if (
        state.project !== previous.project ||
        state.selectedIds !== previous.selectedIds ||
        state.privacy !== previous.privacy
      )
        cancel()
    })
    window.addEventListener('keydown', keydown, true)
    window.addEventListener('blur', cancel)
    return () => {
      unsubscribe()
      window.removeEventListener('keydown', keydown, true)
      window.removeEventListener('blur', cancel)
    }
  }, [])
  const active = ids.at(-1)
  const picked = new Set(ids)
  const { child, moving, blocked, deleteBlocked, duplicateBlocked } = layerActions(layers, ids)
  const activeSource = child?.sourceId ?? (privacy?.activeId ? active : undefined)
  const rows = layerTree(layers, folds.collapsed, picked, activeSource)
  // A grip can start a new selection before the row has been selected.
  const lockedGroups = new Set<string>()
  for (const l of layers) if (l.locked && l.groupId) lockedGroups.add(l.groupId)
  const selected = layers.filter((l) => picked.has(l.id))
  const member = child?.source ?? (selected.length === 1 ? selected[0] : null)
  const hidden =
    (member?.groupId && folds.collapsed.has(`group:${member.groupId}`)) ||
    (activeSource && folds.collapsed.has(`source:${activeSource}`))
  const reveal = hidden
    ? null
    : activeSource
      ? (child?.id ?? privacy?.activeId)
      : member?.groupId
        ? active
        : null
  useLayoutEffect(() => {
    if (!reveal || drag.current) return
    const row = activeSource ? '[data-redaction]' : '[data-layer]'
    list.current?.querySelector(`${row}[data-active=true]`)?.scrollIntoView({ block: 'nearest' })
  }, [reveal, activeSource])
  const anchor = layers.findIndex((l) => l.id === active)
  function fold(key: string) {
    cancel()
    folds.toggle(key)
  }
  function pick(event: MouseEvent, id: string, index: number) {
    if (privacy) endPrivacy()
    if (child) select(id)
    else if (event.ctrlKey || event.metaKey) toggle(id)
    else if (event.shiftKey && anchor >= 0) {
      const range = layers.slice(Math.min(anchor, index), Math.max(anchor, index) + 1)
      selectMany((index < anchor ? range.reverse() : range).map((l) => l.id))
    } else select(id)
  }
  function canMove(direction: number) {
    if (!active || blocked || privacy) return false
    if (child) return !!child.source.redactions?.[child.index + direction]
    return !moving.has(direction > 0 ? layers[layers.length - 1].id : layers[0].id)
  }
  return (
    <section className="ps-layers" inert={cropping}>
      <h2>
        <Layers />
        图层<span>{layers.length}</span>
        <Button
          hint="添加图片图层"
          disabled={!!busy || cropping || !!privacy}
          onClick={importImages}
        >
          <Plus />
        </Button>
        <Button
          className="ps-delete-layer"
          hint="删除图层 (Delete)"
          disabled={!!busy || cropping || !!privacy || !active || deleteBlocked}
          onClick={() => active && remove(active)}
        >
          <Trash2 />
        </Button>
      </h2>
      {layers.length ? (
        <div className="ps-list" key={epoch} ref={list}>
          {rows.flatMap((row) => {
            if (row.kind === 'group') {
              const key = `group:${row.group.id}`
              const over =
                target?.header && target.id === (target.above ? row.top.id : row.bottom.id)
              return [
                <GroupRow
                  key={`${key}:${row.top.id}`}
                  row={row}
                  expanded={!folds.collapsed.has(key)}
                  toggle={() => fold(key)}
                  select={(event) => {
                    if ((event.ctrlKey || event.metaKey) && row.group.selected < row.group.count)
                      selectMany([...ids, row.top.id])
                    else pick(event, row.top.id, layers.indexOf(row.top))
                  }}
                  drop={over ? (target.above ? 'above' : 'below') : undefined}
                />,
              ]
            }
            const { layer, index } = row
            const { id, name, visible, locked, groupId } = layer
            const over = target?.id === id && !target.header
            const key = layer.preset ? `preset:${id}` : `source:${id}`
            const expanded = !folds.collapsed.has(key)
            return [
              <div
                key={id}
                className="ps-row"
                data-layer={id}
                data-member={!!groupId}
                data-contains={!expanded && activeSource === id}
                data-active={picked.has(id)}
                data-hidden={!visible}
                data-drop={over ? (target.above ? 'above' : 'below') : undefined}
              >
                <button
                  type="button"
                  aria-label="拖动排序"
                  title="拖动排序"
                  className="ps-grip"
                  disabled={
                    !!privacy ||
                    locked ||
                    (!!groupId && lockedGroups.has(groupId)) ||
                    (picked.has(id) && blocked)
                  }
                  onPointerDown={(e) => {
                    if (e.button !== 0 || !e.isPrimary || drag.current) return
                    if (!picked.has(id)) select(id)
                    e.currentTarget.setPointerCapture(e.pointerId)
                    drag.current = { grip: e.currentTarget, pointerId: e.pointerId }
                  }}
                  onPointerMove={(e) => {
                    if (drag.current?.pointerId !== e.pointerId) return
                    if (drag.current.interrupted) return
                    if (e.buttons !== 1) {
                      // Keep capture until the last button is up so the trailing
                      // contextmenu cannot target a different row.
                      drag.current.interrupted = true
                      setTarget(undefined)
                      return
                    }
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
                    if (drag.current?.pointerId !== e.pointerId) return
                    if (drag.current.interrupted || e.button !== 0) return cancel()
                    drag.current = null
                    const dest = dragTarget(e)
                    if (dest && !moving.has(dest.id)) moveTo(id, dest.id, dest.above)
                    setTarget(undefined)
                  }}
                  onLostPointerCapture={(e) => {
                    if (drag.current?.pointerId !== e.pointerId) return
                    cancel()
                  }}
                  onPointerCancel={(e) => {
                    if (drag.current?.pointerId === e.pointerId) cancel()
                  }}
                >
                  <GripVertical />
                </button>
                {!!layer.redactions?.length && (
                  <BranchToggle
                    label={`${name} 的打码层（${layer.redactions.length}）`}
                    expanded={expanded}
                    toggle={() => fold(key)}
                  />
                )}
                {layer.preset && (
                  <BranchToggle
                    label={`${name} 的子图（${layer.preset.windows.length}）`}
                    expanded={expanded}
                    toggle={() => fold(key)}
                  />
                )}
                {editing?.epoch === epoch && editing.id === id ? (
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
                    onClick={(e) => pick(e, id, index)}
                    onDoubleClick={() => setEditing({ id, epoch })}
                    onKeyDown={(e) => {
                      if (e.key === 'F2') setEditing({ id, epoch })
                    }}
                  >
                    {thumbnail(layer)}
                    {groupId && <Group aria-label="组合成员" />}
                    <span>{name}</span>
                  </button>
                )}
                <Button
                  hint={
                    groupId ? (locked ? '解锁组合' : '锁定组合') : locked ? '解锁图层' : '锁定图层'
                  }
                  disabled={!!privacy}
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
                  disabled={!!privacy}
                  onClick={() => patch(id, { visible: !visible })}
                >
                  {visible ? <Eye /> : <EyeOff />}
                </Button>
              </div>,
              expanded && layer.preset ? <PresetRows key={key} parent={layer} /> : null,
              expanded && layer.redactions?.length ? (
                <RedactionRows
                  key={`${id}:rows`}
                  rows={redactionLayers(layer)}
                  label={`${name} 的打码层范围`}
                  activeId={
                    child?.sourceId === id
                      ? child.value.id
                      : id === active
                        ? privacy?.activeId
                        : null
                  }
                >
                  {(item) => (
                    <RedactionRow
                      key={item.id}
                      child={item}
                      active={
                        item.id === active || (id === active && privacy?.activeId === item.value.id)
                      }
                    />
                  )}
                </RedactionRows>
              ) : null,
            ]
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
            disabled={!active || duplicateBlocked || !!privacy}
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
        </div>
      )}
    </section>
  )
}
