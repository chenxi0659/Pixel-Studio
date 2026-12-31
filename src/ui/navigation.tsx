import { useEffect, useMemo, useRef, useState } from 'react'
import { Dialog } from 'radix-ui'
import {
  Check,
  Crop,
  Magnet,
  MoveUpRight,
  Pipette,
  Shield,
  FilePlus2,
  FolderOpen,
  Save,
  FilePenLine,
  FileClock,
  Download,
  Hand,
  ImagePlus,
  Keyboard,
  Monitor,
  Moon,
  MousePointer2,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  Sun,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import { AutosaveDialog } from './AutosaveDialog'
import { MaterialButton } from './MaterialButton'
import { ExportDialog, type ExportDraft } from './ExportDialog'
import { isInk } from '../ink'
import { isImageLayer } from '../core/references'
import { layerActions } from './layerActions'
import { useEditor } from '../core/store'
import { exportFormats, formats } from '../export/formats'
import type { Actions, DraftStatus, ExportFormat, ExportRegion } from '../model'
import { Button, Menu, Divider, Item } from './primitives'
import { applyTheme, currentTheme } from './theme'

interface Panels {
  collapsed: boolean
  toggle: () => void
  help: () => void
}
export function TopBar({
  autosaveMode,
  setAutosaveMode,
  projectWritable,
  projectConflict,
  draftStatus,
  dismissNotice,
  importImages,
  exportImage,
  copyImage,
  newProject,
  openProject,
  saveProject,
  saveProjectAs,
  projectName,
  busy,
  collapsed,
  toggle,
  help,
}: Actions & Panels & { draftStatus: DraftStatus }) {
  const cropping = useEditor((s) => !!s.cropDraft)
  const privacy = useEditor((s) => !!s.privacy)
  const drawing = useEditor((s) => ['annotate', 'marker', 'picker'].includes(s.tool))
  const layers = useEditor((s) => s.project.layers)
  const ids = useEditor((s) => s.selectedIds)
  const { duplicateBlocked, deleteBlocked } = useMemo(
    () => layerActions(layers, ids),
    [layers, ids],
  )
  const fileButton = useRef<HTMLButtonElement>(null)
  const [autosaveOpen, setAutosaveOpen] = useState(false)
  const [entry, setEntry] = useState<ExportFormat>()
  function openExport(format: ExportFormat) {
    dismissNotice()
    setEntry(format)
  }
  const epoch = useEditor((s) => s.documentEpoch)
  const [last, setLast] = useState<{ epoch: number; region: ExportRegion }>()
  const [retry, setRetry] = useState<ExportDraft>()
  useEffect(() => {
    if (!retry) return
    // A scope from a failed attempt cannot be reused on another document or selection.
    return useEditor.subscribe((state, prev) => {
      if (state.project !== prev.project || state.selectedIds !== prev.selectedIds)
        setRetry(undefined)
    })
  }, [retry])
  const redactionGesture = useEditor((s) => s.redactionGesture)
  const presetMode = useEditor((s) => s.presetEdit?.mode)
  const presetGesture = useEditor((s) => !!s.presetGesture)
  const historyBlocked = cropping || presetMode === 'create' || presetGesture
  const exportBlocked = !!busy || cropping || redactionGesture || !!presetMode
  const projectBlocked = exportBlocked || privacy
  const title = projectName || '未命名项目'
  const dirty = useEditor((s) => s.dirty)
  const canUndo = useEditor((s) => s.canUndo)
  const canRedo = useEditor((s) => s.canRedo)
  const selected = useEditor((s) => s.selectedId)
  const { undo, redo, duplicate, remove, zoomTo } = useEditor.getState()
  return (
    <header className="ps-header">
      <div className="ps-brand">
        <svg viewBox="2 1 12 14" width="23" height="26" aria-hidden>
          <path fill="var(--on)" fillRule="evenodd" d="M4 3h7v1h1v5h-1v1H6v3H4zm2 2v3h4V5z" />
          <path fill="#7755ec" d="M9 11h2v2H9z" />
        </svg>
        <strong>Pixel Studio</strong>
      </div>
      <nav>
        <Menu
          trigger={
            <Button ref={fileButton} size="small">
              文件
            </Button>
          }
        >
          <Item shortcut="Ctrl+N" action={newProject} disabled={projectBlocked}>
            <FilePlus2 />
            新建项目
          </Item>
          <Item shortcut="Ctrl+O" action={openProject} disabled={projectBlocked}>
            <FolderOpen />
            打开项目
          </Item>
          <Item shortcut="Ctrl+S" action={saveProject} disabled={projectBlocked}>
            <Save />
            保存项目
          </Item>
          <Item shortcut="Ctrl+Shift+S" action={saveProjectAs} disabled={projectBlocked}>
            <FilePenLine />
            另存为
          </Item>
          <Item action={() => setAutosaveOpen(true)} disabled={projectBlocked}>
            <FileClock />
            自动保存设置
          </Item>
          <Divider />
          <Item shortcut="Ctrl+I" action={importImages} disabled={projectBlocked}>
            <ImagePlus />
            导入图片
          </Item>
          {formats.map((format) => (
            <Item key={format} action={() => openExport(format)} disabled={exportBlocked}>
              <Download />
              导出 {exportFormats[format].name}
            </Item>
          ))}
          <Divider />
          <p className="ps-project-note">.pixproj 项目包含原图。分享打码图片时，请导出 PNG。</p>
        </Menu>
        <Menu trigger={<Button size="small">编辑</Button>}>
          <Item shortcut="Ctrl+Z" action={undo} disabled={!!busy || !canUndo || historyBlocked}>
            撤销
          </Item>
          <Item shortcut="Ctrl+Y" action={redo} disabled={!!busy || !canRedo || historyBlocked}>
            重做
          </Item>
          <Divider />
          <Item
            shortcut="Ctrl+D"
            action={() => selected && duplicate(selected)}
            disabled={projectBlocked || !selected || duplicateBlocked}
          >
            复制图层
          </Item>
          <Item
            shortcut="Delete"
            action={() => selected && remove(selected)}
            disabled={projectBlocked || !selected || deleteBlocked}
          >
            删除图层
          </Item>
        </Menu>
        <Menu trigger={<Button size="small">视图</Button>}>
          <Item shortcut="0" action={() => zoomTo('fit')}>
            适应窗口
          </Item>
          <Item shortcut="1" action={() => zoomTo(1)}>
            实际像素
          </Item>
          <Item disabled={cropping || privacy || drawing || !!presetMode} action={toggle}>
            {collapsed ? '展开' : '收起'}右侧面板
          </Item>
          <Divider />
          <Item shortcut="?" action={help} disabled={!!busy}>
            快捷键
          </Item>
        </Menu>
      </nav>
      {autosaveOpen && (
        <AutosaveDialog
          autosaveMode={autosaveMode}
          setAutosaveMode={setAutosaveMode}
          projectWritable={projectWritable}
          projectConflict={projectConflict}
          projectName={projectName}
          draftStatus={draftStatus}
          disabled={projectBlocked}
          close={() => setAutosaveOpen(false)}
          focusMenu={() => fileButton.current?.focus({ preventScroll: true })}
        />
      )}
      {entry && (
        <ExportDialog
          entry={entry}
          disabled={exportBlocked}
          exportImage={exportImage}
          copyImage={copyImage}
          remembered={last?.epoch === epoch ? last.region : undefined}
          remember={(region) => setLast({ epoch, region })}
          initial={retry}
          retry={setRetry}
          close={() => {
            setRetry(undefined)
            setEntry(undefined)
          }}
        />
      )}
      <div className="ps-project">
        <bdi title={title}>{title}</bdi>
        {dirty && <span title="有未保存的修改，请按 Ctrl+S 保存项目">未保存</span>}
      </div>
      <div className="ps-actions">
        <Button hint="撤销 (Ctrl+Z)" onClick={undo} disabled={!canUndo || historyBlocked}>
          <Undo2 />
        </Button>
        <Button hint="重做 (Ctrl+Y)" onClick={redo} disabled={!canRedo || historyBlocked}>
          <Redo2 />
        </Button>
        <i />
        <Button
          variant="outline"
          size="default"
          onClick={importImages}
          disabled={projectBlocked}
          title="Ctrl+I"
        >
          <ImagePlus />
          导入图片
        </Button>
        <div role="group" className="ps-formats" aria-label="导出图片">
          {formats.map((format) => (
            <Button
              key={format}
              variant={format === 'png' ? 'default' : 'outline'}
              size="default"
              onClick={() => openExport(format)}
              disabled={exportBlocked}
              title={format === 'png' ? '设置 PNG 导出 · Ctrl+E 快速导出整个画板' : undefined}
            >
              {format === 'png' && <Download />}
              导出 {exportFormats[format].name}
            </Button>
          ))}
        </div>
        <Button
          disabled={cropping || privacy || drawing || !!presetMode}
          hint={collapsed ? '展开右侧面板' : '收起右侧面板'}
          onClick={toggle}
        >
          {collapsed ? <PanelRightOpen /> : <PanelRightClose />}
        </Button>
      </div>
    </header>
  )
}

const themes = [
  ['dark', '深色', Moon],
  ['light', '浅色', Sun],
  ['system', '跟随系统', Monitor],
] as const
function ThemeMenu() {
  const [theme, setTheme] = useState(currentTheme)
  const Icon = themes.find((t) => t[0] === theme)?.[2] ?? Moon
  return (
    <Menu
      trigger={
        <Button aria-label="界面主题" title="界面主题">
          <Icon />
        </Button>
      }
    >
      {themes.map(([id, label, Glyph]) => (
        <Item
          key={id}
          action={() => {
            applyTheme(id)
            setTheme(id)
          }}
        >
          <Glyph />
          {label}
          {theme === id && <Check className="ml-auto" />}
        </Item>
      ))}
    </Menu>
  )
}

export function Rail({ help, busy }: Pick<Panels, 'help'> & Pick<Actions, 'busy'>) {
  const tool = useEditor((s) => s.tool)
  const cropping = useEditor((s) => !!s.cropDraft)
  const locked = useEditor((s) => !!s.cropDraft || !!s.presetEdit)
  const privacy = useEditor((s) => !!s.privacy)
  const canCrop = useEditor(
    (s) =>
      s.selectedIds.length === 1 &&
      s.project.layers.some(
        (l) => l.id === s.selectedId && !l.locked && l.visible && isImageLayer(l),
      ),
  )
  const editingImage = useEditor((s) => s.presetEdit?.target === 'image')
  const snap = useEditor((s) => s.snap)
  const { setTool, setSnap, beginCrop, configureAnnotation } = useEditor.getState()
  const startDrawing = () => {
    if (isInk(useEditor.getState().annotationStyle.kind)) configureAnnotation({ kind: 'arrow' })
    setTool('annotate')
  }
  return (
    <aside aria-label="工具栏" className="ps-rail">
      <Button
        disabled={locked}
        hint="选择 (V)"
        aria-pressed={!privacy && tool === 'select'}
        onClick={() => setTool('select')}
      >
        <MousePointer2 fill="currentColor" />
      </Button>
      <Button
        disabled={locked}
        hint="平移 (H)"
        aria-pressed={!privacy && tool === 'hand'}
        onClick={() => setTool('hand')}
      >
        <Hand />
      </Button>
      <i />
      <Button
        hint="裁剪 (C)"
        aria-pressed={cropping}
        disabled={!canCrop || locked || privacy}
        onClick={beginCrop}
      >
        <Crop />
      </Button>
      <Button
        hint="打码 (R)"
        aria-pressed={privacy}
        disabled={!canCrop || locked}
        onClick={privacy ? useEditor.getState().endPrivacy : useEditor.getState().beginPrivacy}
      >
        <Shield />
      </Button>
      <Button
        hint="智能吸附 (Alt 暂停)"
        aria-pressed={snap}
        disabled={(locked && !editingImage) || privacy}
        onClick={() => setSnap(!snap)}
      >
        <Magnet />
      </Button>
      <i />
      <Button
        hint="绘制标注 (A)"
        aria-pressed={tool === 'annotate' || tool === 'marker'}
        disabled={!!busy || locked || privacy}
        onClick={startDrawing}
      >
        <MoveUpRight />
      </Button>
      <Button
        hint="添加文字 (T)"
        aria-pressed={tool === 'text'}
        onClick={() => setTool('text')}
        disabled={!!busy || locked || privacy}
      >
        <Type />
      </Button>
      <Button
        hint="取色器 (I)"
        aria-pressed={tool === 'picker'}
        disabled={!!busy || locked || privacy}
        onClick={() => setTool('picker')}
      >
        <Pipette />
      </Button>
      <MaterialButton />
      <div className="ps-spacer" />
      <ThemeMenu />
      <Button hint="快捷键 (?)" onClick={help}>
        <Keyboard />
      </Button>
    </aside>
  )
}

const keys = [
  ['新建项目', 'Ctrl + N'],
  ['打开项目', 'Ctrl + O'],
  ['保存项目', 'Ctrl + S'],
  ['另存为', 'Ctrl + Shift + S'],
  ['导入图片', 'Ctrl + I'],
  ['快速导出整板 PNG（1×）', 'Ctrl + E'],
  ['撤销', 'Ctrl + Z'],
  ['重做', 'Ctrl + Y / Ctrl + Shift + Z'],
  ['复制图层', 'Ctrl + D'],
  ['删除图层', 'Delete'],
  ['选择 / 平移工具', 'V / H'],
  ['临时平移', '空格 + 拖动'],
  ['微调 / 大幅移动', '方向键 / Shift + 方向键'],
  ['缩放工作区', '鼠标滚轮'],
  ['适应窗口 / 实际像素', '0 / 1'],
  ['取消选择', 'Esc'],
  ['打码 / 退出打码', 'R / Esc、V、R'],
  ['删除选中打码区域', 'Delete'],
  ['全选', 'Ctrl + A'],
  ['复制 / 剪切 / 粘贴', 'Ctrl + C / X / V'],
  ['组合 / 解组', 'Ctrl + G / Ctrl + Shift + G'],
  ['图层多选 / 连选', 'Ctrl / Shift + 单击'],
  ['图层操作与样式复制', '选择工具下右键图层'],
  ['编辑组内属性', '右键成员 → 进入组内编辑'],
  ['重命名图层', '双击图层名'],
  ['图层排序', '拖动行首手柄'],
  ['裁剪 / 应用 / 取消', 'C / Enter / Esc'],
  ['重画裁剪框', 'Shift + 拖动'],
  ['移动蒙版内部图片', 'Ctrl + Alt + 拖动'],
  ['进入 / 退出多图预设编辑', '双击预设 / Esc'],
  ['暂停吸附', 'Alt + 拖动'],
  ['添加文字', 'T 后单击画布'],
  ['编辑文字', '双击文字'],
  ['绘制标注 / 取消', 'A / Esc'],
  ['序号标记', 'N'],
  ['取色器 / 退出取色', 'I / Esc'],
  ['自由画笔 / 荧光笔', 'B / J'],
  ['取消当前笔迹 / 退出绘制', 'Esc / V'],
  ['正方形、正圆或 45° 对齐', 'Shift + 拖动'],
]
export function Help({ open, onChange }: { open: boolean; onChange: (open: boolean) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={onChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Dialog.Content className="ps-help" aria-describedby={undefined}>
          <Dialog.Title>键盘与鼠标快捷键</Dialog.Title>
          <Dialog.Close asChild>
            <Button aria-label="关闭">
              <X />
            </Button>
          </Dialog.Close>
          {keys.map(([text, shortcut]) => (
            <div key={text}>
              {text}
              <kbd>{shortcut}</kbd>
            </div>
          ))}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
