import { Pipette } from 'lucide-react'
import { useEditor } from '../core/store'
import type { Layer, PixelSample } from '../model'
import { Button } from './primitives'

function exitPicker() {
  useEditor.getState().setTool('select')
}

function Sample({ label, pixel }: { label: '实时' | '已取'; pixel: PixelSample | null }) {
  return (
    <div className="ps-pixel">
      <div className="ps-pixel-chip" aria-hidden="true">
        {pixel && <i style={{ backgroundColor: pixel.hex, opacity: pixel.alpha / 255 }} />}
      </div>
      <div>
        <span>{label}</span>
        <input
          readOnly
          aria-label={label + '颜色'}
          placeholder="—"
          value={pixel?.hex ?? ''}
          disabled={!pixel}
          title="选中后按 Ctrl+C 复制色值"
          onClick={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey)
              return
            if (event.key === 'Escape' || event.key.toLowerCase() === 'v') {
              event.preventDefault()
              exitPicker()
            }
          }}
        />
        <small>{pixel ? 'X ' + pixel.x + ' · Y ' + pixel.y : '等待取色'}</small>
      </div>
      <div className="ps-pixel-alpha">
        <span>Alpha</span>
        <strong aria-label={label + ' Alpha'}>{pixel?.alpha ?? '—'}</strong>
      </div>
    </div>
  )
}

// Limit pointer-driven updates to the live swatch.
function LiveSample() {
  const pixel = useEditor((s) => s.hoverPixel)
  return <Sample label="实时" pixel={pixel} />
}

export function PickerPanel({ layer }: { layer?: Layer }) {
  const picked = useEditor((s) => s.picked)
  const error = useEditor((s) => s.pickerError)
  const apply = useEditor((s) => s.applyPicked)
  const ready = !!picked?.alpha
  const editable =
    layer?.visible && !layer.locked && (layer.annotation || layer.text || layer.marker)
  const kind = layer?.annotation?.kind
  const fill = kind === 'rect' || kind === 'ellipse'
  return (
    <section className="ps-properties ps-picker">
      <h2>
        <Pipette />
        取色器
        <Button size="small" className="ps-back" onClick={exitPicker}>
          退出取色
        </Button>
      </h2>
      <LiveSample />
      <Sample label="已取" pixel={picked} />
      {error && <p role="alert">{error}</p>}
      <p>
        {!picked
          ? '单击画板拾取合成颜色。选中色值后按 Ctrl+C 复制。'
          : !ready
            ? '此处完全透明，请重新取色。'
            : '只应用 RGB 颜色，保留图层原有的不透明度。'}
      </p>
      <div className="ps-picker-actions">
        <Button
          variant="default"
          size="small"
          disabled={!ready || !editable}
          onClick={() => apply('selected')}
        >
          应用到选中图层
        </Button>
        <Button
          variant="outline"
          size="small"
          disabled={!ready || !editable || !fill}
          onClick={() => apply('fill')}
        >
          应用到填充
        </Button>
        <Button
          variant="outline"
          size="small"
          disabled={!ready}
          onClick={() => apply('annotation')}
        >
          用于标注
        </Button>
        <Button variant="outline" size="small" disabled={!ready} onClick={() => apply('marker')}>
          用于序号
        </Button>
      </div>
      {!editable && <p>更改已有颜色前，请单选可见且未锁定的文字、标注或序号图层。</p>}
    </section>
  )
}
