import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  Frame,
  ImagePlus,
  Layers,
  Maximize,
  Minus,
  Plus,
  Scan,
  Upload,
} from 'lucide-react'
import type { Actions, AutosaveMode, DraftStatus } from '../model'
import { isImageLayer, resolveRedaction } from '../core/references'
import { effectNames } from './layerActions'
import { minimumZoom, useEditor } from '../core/store'
import { Button, HintProvider, Item, Menu } from './primitives'
import { TopBar, Rail, Help } from './navigation'
import { Inspector, type ImageTab } from './Inspector'
import { useLayerFolds } from './useLayerFolds'
import { useLayerMenu } from './LayerMenu'
import { OpenLibrary, type LibraryRequest } from './MaterialButton'
import { MaterialLibrary } from './MaterialLibrary'
import './editor.css'

function BoardOverlay({ busy, importImages }: Pick<Actions, 'busy' | 'importImages'>) {
  const { width, height, layers } = useEditor((s) => s.project)
  const { x, y, zoom } = useEditor((s) => s.view)
  const tool = useEditor((s) => s.tool)
  const w = width * zoom,
    h = height * zoom
  return (
    <div className="ps-board-overlay" style={{ left: x, top: y, width: w, height: h }}>
      {w > 110 && (
        <div className="ps-tag">
          {width} × {height}
        </div>
      )}
      {!layers.length && (tool === 'select' || tool === 'hand') && w >= 236 && h >= 158 && (
        <div className="ps-drop">
          <ImagePlus />
          <strong>拖放图片到这里</strong>
          <span>支持 PNG、JPEG、WebP 和 BMP</span>
          <Button
            variant="default"
            size="default"
            onClick={importImages}
            disabled={!!busy || tool === 'hand'}
          >
            <Upload />
            导入图片<kbd>Ctrl I</kbd>
          </Button>
        </div>
      )}
    </div>
  )
}

function draftLabel(status: DraftStatus, mode: AutosaveMode, writable: boolean, conflict: boolean) {
  if (status.kind === 'error' || status.kind === 'writing') {
    const message = status.kind === 'error' ? status.message : '正在写入项目文件…'
    return mode === 'off' ? `${message} · 自动保存已关闭` : message
  }
  const warning = conflict ? '项目文件已变更，请另存为 · ' : ''
  if (mode === 'off') return warning + '自动保存已关闭'
  const fallback = warning || (mode === 'both' && !writable ? '项目未获写入授权 · ' : '')
  switch (status.kind) {
    case 'idle':
      if (mode === 'draft' && !conflict) return ''
      return writable ? '自动保存草稿和项目' : `${fallback}仅保存草稿`
    case 'pending':
      return `${fallback}草稿待保存`
    case 'saving':
      return `${fallback}正在保存草稿…`
    case 'saved':
      return `${fallback}草稿已保存 ${new Date(status.savedAt).toLocaleTimeString('zh-CN')}`
    case 'project':
      return `草稿和项目已保存 ${new Date(status.savedAt).toLocaleTimeString('zh-CN')}`
  }
}

function StatusBar({
  draftStatus,
  autosaveMode,
  projectWritable,
  projectConflict,
}: Pick<Actions, 'autosaveMode' | 'projectWritable' | 'projectConflict'> & {
  draftStatus: DraftStatus
}) {
  const { width, height, layers } = useEditor((s) => s.project)
  const id = useEditor((s) => s.selectedId)
  const count = useEditor((s) => s.selectedIds.length)
  const placingText = useEditor((s) => s.tool === 'text')
  const presetMode = useEditor((s) => s.presetEdit?.mode)
  const selected = layers.find((layer) => layer.id === id)
  const child = resolveRedaction(layers, id)
  const { zoom } = useEditor((s) => s.view)
  const minZoom = useEditor((s) => minimumZoom(s.project))
  const { zoomTo } = useEditor.getState()
  const label = draftLabel(draftStatus, autosaveMode, projectWritable, projectConflict)
  return (
    <footer className="ps-status">
      <div className="ps-status-info">
        <Frame />
        {width} × {height} px
        <i />
        <Layers />
        {layers.length} 个图层
        {presetMode ? (
          <span role="status">
            {presetMode === 'create' ? '预设预览 · 尚未应用' : '预设编辑 · Esc 退出'}
          </span>
        ) : placingText ? (
          <>
            <i />
            <span role="status">单击画布添加文字，按 Esc 取消</span>
          </>
        ) : count > 1 ? (
          <span>已选择 {count} 个图层</span>
        ) : child ? (
          <>
            <i />
            <span>
              {effectNames[child.value.effect]} {child.index + 1} · {child.source.name}
            </span>
          </>
        ) : (
          selected && (
            <>
              <i />
              <span>
                {selected.name} · {Math.round(selected.width)} × {Math.round(selected.height)} px
              </span>
            </>
          )
        )}
      </div>
      <span
        className="draft-status"
        data-kind={draftStatus.kind}
        aria-live="polite"
        aria-atomic="true"
        title={
          draftStatus.kind === 'saved' && autosaveMode !== 'off'
            ? `${label}，本地草稿不能替代手动保存项目`
            : label
        }
      >
        {label}
      </span>
      <Button hint="缩小" disabled={zoom <= minZoom} onClick={() => zoomTo(zoom / 1.25)}>
        <Minus />
      </Button>
      <Menu
        align="end"
        trigger={
          <Button className="ps-zoom" size="small" aria-label="缩放比例">
            {Number(zoom < 0.02 ? (zoom * 100).toPrecision(2) : (zoom * 100).toFixed(1))}%
            <ChevronDown />
          </Button>
        }
      >
        {[25, 50, 75, 100, 150, 200, 400].map((value) => (
          <Item key={value} action={() => zoomTo(value / 100)}>
            {value}%{zoom === value / 100 && <Check />}
          </Item>
        ))}
      </Menu>
      <Button hint="放大" disabled={zoom >= 16} onClick={() => zoomTo(zoom * 1.25)}>
        <Plus />
      </Button>
      <i />
      <Button hint="适应窗口 (0)" onClick={() => zoomTo('fit')}>
        <Maximize />
      </Button>
      <Button hint="实际像素 (1)" size="small" onClick={() => zoomTo(1)}>
        <Scan />
        100%
      </Button>
    </footer>
  )
}

export function EditorShell({
  children,
  draftStatus,
  ...actions
}: Actions & { children: ReactNode; draftStatus: DraftStatus }) {
  const [hidden, setCollapsed] = useState(false)
  const folds = useLayerFolds()
  const textFocus = useEditor((s) => s.textFocus)
  useLayoutEffect(() => {
    // Mount the input before the next keystroke and keep it open after focus is consumed.
    if (textFocus) setCollapsed(false)
  }, [textFocus])
  const selectedImageId = useEditor((s) => {
    if (s.selectedIds.length !== 1) return null
    const child = resolveRedaction(s.project.layers, s.selectedId)
    if (child) return child.sourceId
    const layer = s.project.layers.find((item) => item.id === s.selectedId)
    return isImageLayer(layer) ? layer.id : null
  })
  const [imageTab, setImageTabState] = useState<{ id: string | null; tab: ImageTab }>({
    id: null,
    tab: 'transform',
  })
  useEffect(() => {
    setImageTabState((current) =>
      current.id === selectedImageId ? current : { id: selectedImageId, tab: 'transform' },
    )
  }, [selectedImageId])
  const setImageTab = (tab: ImageTab) => {
    if (selectedImageId) setImageTabState({ id: selectedImageId, tab })
  }
  const busy = !!actions.busy
  const layerMenu = useLayerMenu(busy, () => setCollapsed(false), actions.exportLayers)
  const cropping = useEditor((s) => !!s.cropDraft)
  const inPreset = useEditor((s) => !!s.presetEdit)
  const privacy = useEditor((s) => !!s.privacy)
  const drawing = useEditor((s) => ['annotate', 'marker', 'picker'].includes(s.tool))
  const collapsed = hidden && !cropping && !privacy && !drawing && !inPreset
  const [width, setWidth] = useState(288)
  const [helpOpen, setHelpOpen] = useState(false)
  const [library, setLibrary] = useState<LibraryRequest | null>(null)
  const help = () => setHelpOpen(true)
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.key !== '?' ||
        useEditor.getState().presetGesture ||
        document.querySelector('.ps-shell[inert]') ||
        document.querySelector('[role=menu], [role=dialog]')
      )
        return
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input,textarea,[contenteditable]')
      )
        return
      setHelpOpen(true)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const resize = (w: number) => setWidth(Math.max(260, Math.min(460, w)))
  return (
    <HintProvider>
      {/* While a file operation is running, block every pointer, focus and edit path into
          the editor. Keyboard shortcuts are separately gated by actions.busy in keys.ts. */}
      <div
        className="ps-shell"
        inert={busy}
        aria-busy={busy}
        onContextMenuCapture={layerMenu.guard}
        onContextMenu={layerMenu.open}
      >
        <TopBar
          {...actions}
          draftStatus={draftStatus}
          collapsed={collapsed}
          toggle={() => setCollapsed(!collapsed)}
          help={help}
        />
        <OpenLibrary.Provider value={busy ? null : setLibrary}>
          <div className="ps-body">
            <Rail {...actions} help={help} />
            <main className="ps-workspace">
              {children}
              <BoardOverlay {...actions} />
            </main>
            {!collapsed && (
              <div className="ps-side" style={{ width }}>
                <div
                  className="ps-split"
                  role="separator"
                  tabIndex={0}
                  aria-orientation="vertical"
                  aria-label="调整面板宽度"
                  aria-valuenow={width}
                  aria-valuemin={260}
                  aria-valuemax={460}
                  onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                  onPointerMove={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId))
                      resize(window.innerWidth - e.clientX)
                  }}
                  onKeyDown={(e) => {
                    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                      e.preventDefault()
                      e.stopPropagation()
                      resize(width + (e.key === 'ArrowLeft' ? 10 : -10))
                    }
                  }}
                  onDoubleClick={() => setWidth(288)}
                />
                <Inspector
                  {...actions}
                  imageTab={imageTab}
                  setImageTab={setImageTab}
                  folds={folds}
                />
              </div>
            )}
          </div>
        </OpenLibrary.Provider>
        <StatusBar
          draftStatus={draftStatus}
          autosaveMode={actions.autosaveMode}
          projectWritable={actions.projectWritable}
          projectConflict={actions.projectConflict}
        />
      </div>
      {layerMenu.content}
      <Help open={helpOpen} onChange={setHelpOpen} />
      {library && (
        <MaterialLibrary
          {...library}
          insert={actions.insertMaterial}
          close={() => setLibrary(null)}
        />
      )}
    </HintProvider>
  )
}
