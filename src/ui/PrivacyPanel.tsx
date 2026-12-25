import { useState } from 'react'
import {
  Brush,
  Check,
  Droplets,
  Grid3X3,
  Plus,
  RectangleHorizontal,
  Shield,
  Square,
  Trash2,
} from 'lucide-react'
import { useEditor } from '../core/store'
import type { Layer, Privacy } from '../model'
import { Button } from './primitives'
import { Field } from './Field'

const effects = [
  ['solid', '纯色遮挡', Square],
  ['pixelate', '马赛克', Grid3X3],
  ['blur', '模糊', Droplets],
] as const

function Amount({
  label,
  value,
  max,
  commit,
}: {
  label: string
  value: number
  max: number
  commit: (value: number) => void
}) {
  const [preview, setPreview] = useState<number | null>(null)
  const apply = () => {
    if (preview !== null && preview !== value) commit(preview)
    setPreview(null)
  }
  return (
    <div className="ps-fields ps-redact-amount">
      <input
        type="range"
        aria-label={label + '滑块'}
        min={2}
        max={max}
        value={preview ?? value}
        onChange={(e) => setPreview(e.target.valueAsNumber)}
        onPointerUp={apply}
        onKeyUp={apply}
        onBlur={apply}
        onPointerCancel={() => setPreview(null)}
      />
      <Field
        prefix={label}
        label={label}
        min={2}
        max={max}
        value={preview ?? value}
        commit={commit}
      />
    </div>
  )
}

function Color({ value, commit }: { value: string; commit: (color: string) => void }) {
  // Native color pickers emit many input events. Commit the final change only.
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <div className="ps-fields ps-colors">
      <label className="ps-field">
        <input
          type="color"
          aria-label="遮挡颜色"
          value={draft ?? value}
          onInput={(e) => setDraft(e.currentTarget.value)}
          ref={(node) => {
            if (!node) return
            const accept = () => {
              setDraft(null)
              commit(node.value)
            }
            node.addEventListener('change', accept)
            return () => node.removeEventListener('change', accept)
          }}
        />
        {(draft ?? value).toUpperCase()}
      </label>
      {['#111111', '#ffffff', '#666666', '#de4343'].map((color, i) => (
        <button
          type="button"
          key={color}
          style={{ backgroundColor: color }}
          aria-label={['黑色', '白色', '灰色', '红色'][i]}
          aria-pressed={value === color}
          onClick={() => {
            setDraft(null)
            commit(color)
          }}
        />
      ))}
    </div>
  )
}
export function PrivacyPanel({ layer, privacy }: { layer: Layer; privacy: Privacy }) {
  const { configurePrivacy, selectRedaction, endPrivacy, removeRedaction } = useEditor.getState()
  const { kind, effect, brushSize, strength, color, activeId } = privacy
  const regions = layer.redactions ?? []
  const activeIndex = regions.findIndex((region) => region.id === activeId)
  return (
    <section className="ps-privacy">
      <h2>
        <Shield />
        图片打码
        <Button variant="default" size="small" onClick={endPrivacy}>
          <Check />
          完成
        </Button>
      </h2>
      <div className="ps-tabs">
        <Button
          size="small"
          aria-pressed={kind === 'rect'}
          onClick={() => configurePrivacy({ kind: 'rect' })}
        >
          <RectangleHorizontal />
          矩形
        </Button>
        <Button
          size="small"
          aria-pressed={kind === 'brush'}
          onClick={() => configurePrivacy({ kind: 'brush' })}
        >
          <Brush />
          画笔
        </Button>
      </div>
      <p>
        {activeIndex < 0
          ? '拖动鼠标绘制新区域'
          : '正在调整区域 ' + (activeIndex + 1) + '，继续绘制将新增区域。'}
      </p>
      <div className="ps-effects">
        {effects.map(([mode, label, Icon]) => (
          <Button
            key={mode}
            size="small"
            variant="outline"
            aria-pressed={effect === mode}
            onClick={() => configurePrivacy({ effect: mode })}
          >
            <Icon />
            {label}
          </Button>
        ))}
      </div>
      <div key={activeId ?? 'new'}>
        {effect === 'solid' ? (
          <Color value={color} commit={(color) => configurePrivacy({ color })} />
        ) : (
          <Amount
            key={effect}
            label={effect === 'blur' ? '模糊半径' : '马赛克格宽'}
            max={80}
            value={strength}
            commit={(strength) => configurePrivacy({ strength })}
          />
        )}
        {kind === 'brush' && (
          <Amount
            label="画笔大小"
            value={brushSize}
            max={300}
            commit={(brushSize) => configurePrivacy({ brushSize })}
          />
        )}
      </div>
      <p className="ps-privacy-note">
        {effect === 'solid'
          ? '纯色遮挡不透明，仅作用于当前图片。'
          : '模糊和马赛克仍可能泄露信息，敏感内容请用纯色遮挡。'}
        编辑时保留原图，分享前请检查导出的 PNG。
      </p>
      <h2>
        打码区域 <small>{regions.length}</small>
        <Button hint="新增区域" disabled={!activeId} onClick={() => selectRedaction(null)}>
          <Plus />
        </Button>
      </h2>
      {regions.length === 0 && <p>尚未添加打码区域</p>}
      {[...regions].reverse().map((region, i) => {
        const n = regions.length - i
        const Icon = region.kind === 'rect' ? RectangleHorizontal : Brush
        const label = effects.find(([mode]) => region.effect === mode)?.[1]
        return (
          <div key={region.id} className="ps-row" data-active={activeId === region.id}>
            <button
              className="ps-name"
              aria-pressed={activeId === region.id}
              onClick={() => selectRedaction(region.id)}
            >
              <Icon />
              区域 {n} <small>{label}</small>
            </button>
            <Button hint={'删除区域 ' + n} onClick={() => removeRedaction(region.id)}>
              <Trash2 />
            </Button>
          </div>
        )
      })}
    </section>
  )
}
