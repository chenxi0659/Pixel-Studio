import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { DropdownMenu as Menu } from 'radix-ui'
import {
  AlignLeft,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ChevronRight,
  ClipboardPaste,
  Download,
  FolderOutput,
  Copy,
  Group,
  Layers,
  Paintbrush,
  Trash2,
  Ungroup,
  type LucideIcon,
} from 'lucide-react'
import type { Actions, Editor, Project } from '../model'
import { canvasContextTargets, trackContextPointers } from '../core/layerContext'
import { captureStyle, compatibleFields, styleChanges } from '../core/layerStyle'
import { redactionKey } from '../core/references'
import { useEditor } from '../core/store'
import { contextActions } from './layerActions'
import { Divider, guardMenuRelease } from './primitives'
import { StylePicker, type CopiedStyle } from './StylePicker'
import { alignModes } from './tools'

interface Context {
  windowId?: string
  hit: string
  project: Project
  ids: string[]
  x: number
  y: number
  origin?: HTMLElement | null
}

function available(state: Editor) {
  return (
    state.tool === 'select' &&
    !state.cropDraft &&
    !state.privacy &&
    !state.redactionGesture &&
    !state.presetEdit
  )
}

function current(state: Editor, ctx: Context) {
  return available(state) && state.project === ctx.project && state.selectedIds === ctx.ids
}

const inputSelector = 'input,textarea,select,[contenteditable],[role=slider]'

function layerContext(event: MouseEvent): Context | undefined {
  const target = event.target
  if (!(target instanceof Element) || target.closest(inputSelector)) return
  const row = target.closest<HTMLElement>('.ps-list .ps-row')
  const data = row?.dataset
  const hit =
    data?.redaction && data.sourceId
      ? redactionKey(data.sourceId, data.redaction)
      : (data?.presetParent ??
        data?.layer ??
        data?.top ??
        canvasContextTargets.get(event.nativeEvent))
  if (!hit) return
  event.preventDefault()
  if (
    event.buttons & ~2 ||
    !available(useEditor.getState()) ||
    document.querySelector('[role=dialog],[role=alertdialog],[role=menu]')
  )
    return
  const field = document.activeElement
  if (field instanceof HTMLElement && field.matches('input,textarea,select')) field.blur()
  const state = useEditor.getState()
  if (data?.presetWindow)
    return {
      project: state.project,
      ids: state.selectedIds,
      hit,
      windowId: data.presetWindow,
      x: event.clientX,
      y: event.clientY,
      origin: row?.querySelector('.ps-name'),
    }
  // A partially selected group header means the whole group, even when its top
  // member happens to be the current inline target. Keep a full multi-selection.
  if (!state.selectedIds.includes(hit) || (data?.group && data.selected !== 'true'))
    state.select(hit)
  const { project, selectedIds: ids } = useEditor.getState()
  if (!ids.includes(hit)) return
  const origin = row?.querySelector<HTMLElement>('.ps-name,.ps-group-name')
  return { project, ids, hit, x: event.clientX, y: event.clientY, origin }
}

/** Shared by the list and Fabric. Only the menu retains the selection snapshot;
 * the style clipboard keeps the chosen appearance until the document changes. */
export function useLayerMenu(
  busy: boolean,
  showInspector: () => void,
  exportLayers: Actions['exportLayers'],
) {
  const [context, setContext] = useState<Context>()
  const [picker, setPicker] = useState<{ source: CopiedStyle; origin?: HTMLElement | null }>()
  const [copied, setCopied] = useState<CopiedStyle>()
  const pointers = useRef(new Set<number>())
  useEffect(() => trackContextPointers(pointers.current), [])
  const epoch = useEditor((s) => s.documentEpoch)
  const valid = useEditor((s) => !context || current(s, context))
  useEffect(() => {
    setCopied(undefined)
    setPicker(undefined)
    setContext(undefined)
  }, [epoch])
  useEffect(() => {
    if (busy || !valid) setContext(undefined)
    if (!context) return
    const close = () => setContext(undefined)
    window.addEventListener('blur', close)
    return () => window.removeEventListener('blur', close)
  }, [busy, valid, context])
  return {
    guard(event: MouseEvent) {
      const target = event.target
      if (!pointers.current.size || !(target instanceof Element) || target.closest(inputSelector))
        return
      // Stop before the canvas settles fields or resolves a hit.
      if (target.closest('canvas,.ps-list .ps-row')) {
        event.preventDefault()
        event.stopPropagation()
      }
    },
    open(event: MouseEvent) {
      if (!busy) setContext(layerContext(event))
    },
    content: (
      <>
        {context && !busy && valid && (
          <LayerMenu
            exportLayers={exportLayers}
            ctx={context}
            copied={copied}
            copy={(source) => setPicker({ source, origin: context.origin })}
            close={() => setContext(undefined)}
            showInspector={showInspector}
          />
        )}
        {picker && !busy && (
          <StylePicker
            source={picker.source}
            origin={picker.origin}
            finish={(next) => {
              if (next) setCopied(next)
              setPicker(undefined)
            }}
          />
        )}
      </>
    ),
  }
}

function LayerMenu({
  ctx,
  exportLayers,
  copied,
  copy,
  close,
  showInspector,
}: {
  ctx: Context
  exportLayers: Actions['exportLayers']
  copied?: CopiedStyle
  copy: (style: CopiedStyle) => void
  close: () => void
  showInspector: () => void
}) {
  const { hit, project, ids } = ctx
  const escaped = useRef(false)
  const a = contextActions(project.layers, ids, hit)
  const id = ids[ids.length - 1]
  const source = a.targets.length === 1 ? a.targets[0] : undefined
  const applicable =
    copied && !a.blocked
      ? a.targets.filter((target) =>
          compatibleFields(copied.snapshot, target).some((field) => copied.fields.includes(field)),
        ).length
      : 0
  function item(
    label: string,
    Icon: LucideIcon,
    enabled: boolean,
    run: (s: Editor) => void,
    hint?: string,
  ) {
    return (
      <Menu.Item
        key={label}
        className="ps-item"
        disabled={!enabled}
        textValue={label}
        onSelect={() => {
          const state = useEditor.getState()
          if (current(state, ctx) && !document.querySelector('.ps-shell[inert]')) run(state)
        }}
      >
        <Icon />
        {label}
        {hint && <kbd aria-hidden>{hint}</kbd>}
      </Menu.Item>
    )
  }
  return (
    <Menu.Root open onOpenChange={(open) => !open && close()}>
      {/* A zero-size anchor lets Radix position the controlled menu at the hit,
          including collisions at the bottom and right edges of the viewport. */}
      <Menu.Trigger asChild>
        <span
          aria-hidden
          tabIndex={-1}
          style={{ position: 'fixed', left: ctx.x, top: ctx.y, pointerEvents: 'none' }}
        />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="ps-menu ps-layer-menu"
          aria-label="图层操作"
          aria-labelledby={undefined}
          align="start"
          collisionPadding={8}
          sideOffset={2}
          onPointerUpCapture={guardMenuRelease}
          onContextMenu={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            if (escaped.current) ctx.origin?.focus({ preventScroll: true })
          }}
          onEscapeKeyDown={() => {
            escaped.current = true
          }}
        >
          {ctx.windowId ? (
            item('导出子图 PNG', Download, true, () => exportLayers([hit], 'merged', ctx.windowId))
          ) : (
            <>
              {!a.child && (
                <>
                  {item('组合', Group, a.canGroup, (s) => s.group(), 'Ctrl+G')}
                  {item('解组', Ungroup, a.canUngroup, (s) => s.ungroup(), 'Ctrl+Shift+G')}
                  {a.inline
                    ? item('返回整组', Layers, true, (s) => s.select(hit))
                    : item('进入组内编辑', Layers, a.canEdit, (s) => {
                        showInspector()
                        s.editGroupMember(hit)
                      })}
                  <Menu.Sub>
                    <Menu.SubTrigger className="ps-item" disabled={a.blocked || !a.units}>
                      <AlignLeft />
                      对齐与分布
                      <ChevronRight className="ml-auto" />
                    </Menu.SubTrigger>
                    <Menu.Portal>
                      <Menu.SubContent
                        className="ps-menu ps-layer-menu"
                        collisionPadding={8}
                        sideOffset={3}
                        onEscapeKeyDown={() => {
                          escaped.current = true
                        }}
                      >
                        <Menu.Label className="ps-menu-label">
                          {a.units === 1 ? '对齐画布' : `对齐所选 ${a.units} 个对象`}
                        </Menu.Label>
                        {alignModes.map(([mode, label, Icon]) =>
                          item(label, Icon, !mode.startsWith('space') || a.units >= 3, (s) =>
                            s.align(mode),
                          ),
                        )}
                      </Menu.SubContent>
                    </Menu.Portal>
                  </Menu.Sub>
                  <Divider />
                </>
              )}
              {item('置顶', ArrowUpToLine, !!a.top, (s) => a.top && s.moveTo(id, a.top, true))}
              {item('上移一层', ArrowUp, a.canRaise, (s) => s.reorder(id, 1))}
              {item('下移一层', ArrowDown, a.canLower, (s) => s.reorder(id, -1))}
              {item(
                '置底',
                ArrowDownToLine,
                !!a.bottom,
                (s) => a.bottom && s.moveTo(id, a.bottom, false),
              )}
              <Divider />
              {!a.child && (
                <>
                  {item(ids.length > 1 ? '合并导出 PNG' : '导出图层 PNG', Download, true, () =>
                    exportLayers(ids, 'merged'),
                  )}
                  {ids.length > 1 &&
                    item('分别导出 PNG', FolderOutput, true, () => exportLayers(ids, 'separate'))}
                  {ids.length > 1 && (
                    <Menu.Label className="ps-menu-label">分别导出不包含其他层的遮挡</Menu.Label>
                  )}
                  <Divider />
                  {item('复制样式', Paintbrush, !!source, () => {
                    if (!source) return
                    const snapshot = captureStyle(source)
                    copy({ snapshot, fields: compatibleFields(snapshot, source) })
                  })}
                  {item(
                    '粘贴样式',
                    ClipboardPaste,
                    applicable > 0,
                    (s) => {
                      if (!copied) return
                      const updates = styleChanges(copied.snapshot, a.targets, copied.fields)
                      if (Object.keys(updates).length) s.patchMany(updates)
                    },
                    copied && !a.blocked ? `${applicable}/${a.targets.length} 层` : undefined,
                  )}
                  <Divider />
                </>
              )}
              {a.inline && (
                <Menu.Label className="ps-menu-label">
                  复制和删除将作用于整组（{a.moving.size} 层）
                </Menu.Label>
              )}
              {item('复制图层', Copy, !a.duplicateBlocked, (s) => s.duplicate(id), 'Ctrl+D')}
              {item('删除图层', Trash2, !a.deleteBlocked, (s) => s.remove(id), 'Delete')}
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
