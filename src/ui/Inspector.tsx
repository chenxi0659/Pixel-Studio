import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowRightLeft,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Frame,
  Image,
  Layers,
  Link2,
  Plus,
  RotateCw,
  Trash2,
  Unlink2,
} from 'lucide-react'
import type { Actions, Layer } from '../model'
import { useEditor } from '../core/store'
import { getAsset } from '../assets'
import { Button, Item, Menu } from './primitives'

type FieldProps = {
  label: string
  prefix: React.ReactNode
  value: number
  commit: (value: number) => void
  unit?: string
  min?: number
  max?: number
}
function Field({ label, prefix, value, commit, unit = 'px', min, max }: FieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const display = Number(value.toFixed(3)).toString()
  return (
    <label className="ps-field">
      <span>{prefix}</span>
      <input
        type="number"
        step="any"
        min={min}
        max={max}
        aria-label={label}
        value={draft ?? display}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.currentTarget.value = display
            e.currentTarget.blur()
          }
        }}
        onFocus={(event) => event.target.select()}
        onBlur={(e) => {
          const number = e.currentTarget.valueAsNumber
          if (
            draft !== null &&
            e.currentTarget.value !== display &&
            Number.isFinite(number) &&
            e.currentTarget.validity.valid
          )
            commit(number)
          setDraft(null)
        }}
      />
      <small>{unit}</small>
    </label>
  )
}
const presets = [
  ['1080P', 1920, 1080],
  ['1440P', 2560, 1440],
  ['4K', 3840, 2160],
  ['8K', 7680, 4320],
  ['方形', 1080, 1080],
  ['竖屏', 1080, 1920],
] as const
function BoardProperties() {
  const { width, height } = useEditor((s) => s.project)
  const current = presets.find(([, w, h]) => w === width && h === height)
  const [error, setError] = useState('')
  function resize(w: number, h: number) {
    try {
      useEditor.getState().resize(w, h)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : '画布尺寸无效')
    }
  }
  return (
    <section className="ps-properties">
      <h2>
        <Frame />
        画布属性
      </h2>
      <p>尺寸预设</p>
      <Menu
        trigger={
          <Button className="ps-preset" size="default" variant="outline" aria-label="尺寸预设">
            {current ? current[0] : '自定义'}
            <span>
              {width} × {height}
            </span>
            <ChevronDown />
          </Button>
        }
      >
        {presets.map(([name, w, h]) => (
          <Item key={name} action={() => resize(w, h)} shortcut={w + ' × ' + h}>
            {name}
            {current?.[0] === name && <Check />}
          </Item>
        ))}
      </Menu>
      <div className="ps-fields">
        <Field label="画布宽度" prefix="W" value={width} commit={(w) => resize(w, height)} />
        <Field label="画布高度" prefix="H" value={height} commit={(h) => resize(width, h)} />
        <Button hint="交换宽高" onClick={() => resize(height, width)}>
          <ArrowRightLeft />
        </Button>
      </div>
      {error && (
        <div className="ps-error" role="alert">
          {error}
        </div>
      )}
      <div className="ps-background">
        背景
        <span>
          <i />
          透明
        </span>
      </div>
    </section>
  )
}

function LayerProperties({ layer }: { layer: Layer }) {
  const { id, x, y, width, height, rotation, opacity } = layer
  const { patch, select } = useEditor.getState()
  const [linked, setLinked] = useState(true)
  const { image, file } = getAsset(layer.assetId)
  return (
    <section className="ps-properties">
      <h2>
        <Image />
        图片属性
        <Button size="small" className="ps-back" onClick={() => select(null)}>
          画布属性
        </Button>
      </h2>
      <p>
        位置 <small>中心点</small>
      </p>
      <div className="ps-fields">
        <Field prefix="X" label="位置 X" value={x} commit={(x) => patch(id, { x })} />
        <Field prefix="Y" label="位置 Y" value={y} commit={(y) => patch(id, { y })} />
      </div>
      <p>尺寸</p>
      <div className="ps-fields">
        <Field
          prefix="W"
          label="图片宽度"
          min={0.001}
          value={width}
          commit={(w) => patch(id, { width: w, height: linked ? (height * w) / width : height })}
        />
        <Field
          prefix="H"
          label="图片高度"
          min={0.001}
          value={height}
          commit={(h) => patch(id, { width: linked ? (width * h) / height : width, height: h })}
        />
        <Button hint="锁定宽高比" aria-pressed={linked} onClick={() => setLinked(!linked)}>
          {linked ? <Link2 /> : <Unlink2 />}
        </Button>
      </div>
      <div className="ps-fields">
        <Field
          prefix={<RotateCw />}
          label="旋转角度"
          unit="°"
          value={rotation}
          commit={(rotation) => patch(id, { rotation })}
        />
        <Field
          prefix="不透明度"
          label="不透明度"
          unit="%"
          min={0}
          max={100}
          value={opacity * 100}
          commit={(p) => patch(id, { opacity: p / 100 })}
        />
      </div>
      <div className="ps-original" title={file.name}>
        原图 {image.naturalWidth} × {image.naturalHeight} ·{' '}
        {file.type.split('/')[1]?.toUpperCase() ?? file.name.split('.').pop()} ·{' '}
        {file.size >= 1048576
          ? (file.size / 1048576).toFixed(1) + ' MB'
          : Math.ceil(file.size / 1024) + ' KB'}
      </div>
    </section>
  )
}

function LayerRow({ layer, selected }: { layer: Layer; selected: boolean }) {
  const { select, patch } = useEditor.getState()
  const { id, visible, name } = layer
  return (
    <div className="ps-row" data-active={selected} data-hidden={!visible}>
      <button
        type="button"
        aria-pressed={selected}
        className="ps-name"
        onClick={() => select(id)}
        title={name}
      >
        <img alt="" draggable={false} src={getAsset(layer.assetId).image.src} />
        <span>{name}</span>
      </button>
      <Button
        hint={visible ? '隐藏图层' : '显示图层'}
        onClick={() => patch(id, { visible: !visible })}
      >
        {visible ? <Eye /> : <EyeOff />}
      </Button>
    </div>
  )
}
export function Inspector({ importImages, busy }: Pick<Actions, 'importImages' | 'busy'>) {
  const layers = useEditor((s) => s.project.layers)
  const id = useEditor((s) => s.selectedId)
  const index = layers.findIndex((layer) => layer.id === id)
  const { reorder, duplicate, remove } = useEditor.getState()
  return (
    <aside className="ps-inspector" aria-label="属性与图层">
      {index < 0 ? <BoardProperties /> : <LayerProperties key={id} layer={layers[index]} />}
      <section className="ps-layers">
        <h2>
          <Layers />
          图层<span>{layers.length}</span>
          <Button hint="添加图片图层" disabled={!!busy} onClick={importImages}>
            <Plus />
          </Button>
        </h2>
        {layers.length ? (
          <div className="ps-list">
            {[...layers].reverse().map((layer) => (
              <LayerRow layer={layer} selected={layer.id === id} key={layer.id} />
            ))}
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
              disabled={!id || index === layers.length - 1}
              onClick={() => id && reorder(id, 1)}
            >
              <ArrowUp />
            </Button>
            <Button
              hint="下移一层"
              disabled={!id || index <= 0}
              onClick={() => id && reorder(id, -1)}
            >
              <ArrowDown />
            </Button>
            <Button hint="复制图层 (Ctrl+D)" disabled={!id} onClick={() => id && duplicate(id)}>
              <Copy />
            </Button>
            <Button hint="删除图层 (Delete)" disabled={!id} onClick={() => id && remove(id)}>
              <Trash2 />
            </Button>
          </div>
        )}
      </section>
    </aside>
  )
}
