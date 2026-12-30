import { useState } from 'react'
import {
  Brush,
  ArrowLeft,
  Droplets,
  Grid3X3,
  Plus,
  RectangleHorizontal,
  Shield,
  Square,
  Trash2,
} from 'lucide-react'
import { useEditor } from '../core/store'
import type { Layer, Privacy, RedactionLayer, RedactionOptions, Region } from '../model'
import { Button } from './primitives'
import { Field } from './Field'
import { effectNames, hasHiddenRedactions } from './layerActions'
import { redactionLayers } from '../core/references'
import { RedactionRows } from './RedactionRows'

const effects = [
  ['solid', Square],
  ['pixelate', Grid3X3],
  ['blur', Droplets],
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
function EffectControls({
  value,
  change,
  disabled,
}: {
  value: RedactionOptions & { kind: Region['kind'] }
  change: (options: Partial<RedactionOptions>) => void
  disabled: boolean
}) {
  const { kind, effect, brushSize, strength, color } = value
  return (
    <fieldset className="ps-redaction-controls" disabled={disabled} aria-label="打码效果">
      <div className="ps-effects">
        {effects.map(([mode, Icon]) => (
          <Button
            key={mode}
            size="small"
            variant="outline"
            aria-pressed={effect === mode}
            onClick={() => change({ effect: mode })}
          >
            <Icon />
            {effectNames[mode]}
          </Button>
        ))}
      </div>
      <div>
        {effect === 'solid' ? (
          <Color value={color} commit={(color) => change({ color })} />
        ) : (
          <Amount
            key={effect}
            label={effect === 'blur' ? '模糊半径' : '马赛克格宽'}
            max={80}
            value={strength}
            commit={(strength) => change({ strength })}
          />
        )}
        {kind === 'brush' && (
          <Amount
            label="画笔大小"
            value={brushSize}
            max={300}
            commit={(brushSize) => change({ brushSize })}
          />
        )}
      </div>
    </fieldset>
  )
}

export function RedactionWarning({
  source,
  preset = false,
  showAll = false,
  offerAll = false,
}: {
  source: Layer
  preset?: boolean
  showAll?: boolean
  offerAll?: boolean
}) {
  return hasHiddenRedactions(source) ? (
    <>
      <p className="ps-redaction-warning" role="alert">
        有打码层已隐藏，可能露出原图内容。请显示全部打码层后再导出这张图片。
      </p>
      {preset && (
        <>
          <Button
            size="small"
            variant="outline"
            onClick={() => useEditor.getState().showPresetRedactions(showAll)}
          >
            {showAll || source.preset ? '显示全部打码层' : '显示此图的打码层'}
          </Button>
          {offerAll && (
            <Button
              size="small"
              variant="outline"
              onClick={() => useEditor.getState().showPresetRedactions(true)}
            >
              显示全部打码层
            </Button>
          )}
        </>
      )}
    </>
  ) : null
}

function PrivacyNote({ effect }: Pick<RedactionOptions, 'effect'>) {
  return (
    <p className="ps-privacy-note">
      {effect === 'solid'
        ? '纯色遮挡仅作用于来源图片，受图片透明度和蒙版影响。'
        : '模糊和马赛克仍可能泄露信息，敏感内容请用纯色遮挡。'}
      项目保留原图，分享前请检查导出结果。
    </p>
  )
}

export function RedactionProperties({ child }: { child: RedactionLayer }) {
  const { select, patchRedaction } = useEditor.getState()
  const { source, value, index, locked } = child
  return (
    <section className="ps-properties ps-privacy">
      <h2>
        <Shield />
        打码层属性
        <Button size="small" className="ps-back" onClick={() => select(source.id)}>
          <ArrowLeft />
          返回来源
        </Button>
      </h2>
      <p className="ps-redaction-source" title={source.name}>
        {value.kind === 'brush' ? '画笔' : '矩形'} {index + 1} · 来源：<bdi>{source.name}</bdi>
      </p>
      <RedactionWarning source={source} />
      {source.locked ? (
        <p>来源图片已锁定，解锁后可编辑打码层。</p>
      ) : locked ? (
        <p>打码层已锁定，在下方列表解锁后可编辑。</p>
      ) : !source.visible ? (
        <p>来源图片已隐藏，显示后可在画布上调整打码层。</p>
      ) : null}
      <EffectControls
        value={value}
        change={(changes) => patchRedaction(child.id, changes)}
        disabled={locked || !!source.locked || !source.visible || !child.visible}
      />
      <p>同一图片内可上下移。纯色遮挡始终盖住模糊和马赛克，多个纯色按列表顺序叠放。</p>
      <PrivacyNote effect={value.effect} />
    </section>
  )
}

export function PrivacyPanel({ layer, privacy }: { layer: Layer; privacy: Privacy }) {
  const { configurePrivacy, selectRedaction, removeRedaction } = useEditor.getState()
  const { kind, effect, activeId } = privacy
  const regions = layer.redactions ?? []
  const activeIndex = regions.findIndex((region) => region.id === activeId)
  const locked = !!regions[activeIndex]?.layerState?.locked
  return (
    <section className="ps-properties ps-privacy">
      <h2>
        <Shield />
        图片打码
        <small>Esc / V / R 退出</small>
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
          ? '拖动绘制，松开即新增打码层。'
          : locked
            ? '选中区域已锁定。点新增区域设置下一笔。'
            : `正在调整区域 ${activeIndex + 1}，继续绘制将新增打码层。`}
      </p>
      <EffectControls
        key={activeId ?? ''}
        value={privacy}
        change={configurePrivacy}
        disabled={locked}
      />
      <RedactionWarning source={layer} />
      <h2>
        打码区域 <small>{regions.length}</small>
        <Button hint="新增区域" disabled={!activeId} onClick={() => selectRedaction(null)}>
          <Plus />
        </Button>
      </h2>
      {regions.length === 0 && <p>尚未添加打码区域</p>}
      <div className="ps-region-list">
        <RedactionRows rows={redactionLayers(layer)} label="绘制区域范围" activeId={activeId}>
          {({ value: region, index }) => {
            const n = index + 1
            const Icon = region.kind === 'rect' ? RectangleHorizontal : Brush
            return (
              <div
                key={region.id}
                className="ps-row"
                data-active={activeId === region.id}
                data-hidden={!!region.layerState?.hidden}
              >
                <button
                  className="ps-name"
                  disabled={!!region.layerState?.locked || !!region.layerState?.hidden}
                  aria-pressed={activeId === region.id}
                  onClick={() => selectRedaction(region.id)}
                >
                  <Icon />
                  区域 {n} <small>{effectNames[region.effect]}</small>
                </button>
                <Button
                  hint={'删除区域 ' + n}
                  disabled={!!region.layerState?.locked}
                  onClick={() => removeRedaction(region.id)}
                >
                  <Trash2 />
                </Button>
              </div>
            )
          }}
        </RedactionRows>
      </div>
      <PrivacyNote effect={effect} />
    </section>
  )
}
