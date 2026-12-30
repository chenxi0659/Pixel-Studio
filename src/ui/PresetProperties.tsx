import { LayoutDashboard, Pencil, Ungroup } from 'lucide-react'
import { backgroundLock } from '../core/presetEdit'
import { useEditor } from '../core/store'
import type { Layer, PresetMask } from '../model'
import { Field } from './Field'
import { RedactionWarning } from './PrivacyPanel'
import { Button } from './primitives'
import { Alignment } from './tools'

export function PresetProperties({ layer, mask }: { layer: Layer; mask: PresetMask }) {
  const { id, width, height, x, y, opacity } = layer
  const { patch, select, editPreset, remove, unlockPresetBackground } = useEditor.getState()
  const lock = backgroundLock(mask.background)
  const selecting = useEditor((s) => s.tool === 'select' || s.tool === 'hand')
  const editable = mask.windows.some(({ image }) => image.visible && !image.locked)
  return (
    <section className="ps-properties">
      <h2>
        <LayoutDashboard />
        多图预设 · {mask.windows.length} 张
        <Button size="small" className="ps-back" onClick={() => select(null)}>
          画布属性
        </Button>
      </h2>
      <RedactionWarning source={layer} preset={selecting && !layer.locked && layer.visible} />
      {layer.locked || !layer.visible ? (
        <p>请先在图层列表{layer.locked ? '解锁' : '显示'}预设。</p>
      ) : (
        <>
          <Button
            size="default"
            variant="default"
            className="ps-preset-choose"
            disabled={!selecting || !editable}
            onClick={() => editPreset(id)}
          >
            <Pencil />
            编辑预设
          </Button>
          {!editable && <p>所有子图均已隐藏或锁定，无法编辑预设。</p>}
          <div className="ps-fields">
            <Button
              size="small"
              variant="outline"
              disabled={!selecting || !!lock}
              onClick={() => remove(id)}
            >
              <Ungroup />
              解除预设
            </Button>
          </div>
          {lock ? (
            <>
              <small>解除预设前请先解锁背景。</small>
              <Button
                size="small"
                variant="outline"
                disabled={!selecting}
                onClick={() => unlockPresetBackground(id, lock)}
              >
                {lock === 'image' ? '解锁背景图片' : '解锁背景全部打码层'}
              </Button>
            </>
          ) : (
            <small>解除或删除预设将移除背景，保留全部完整图片。</small>
          )}
          <p>
            位置 <small>窗口外框中心点</small>
          </p>
          <div className="ps-fields">
            <Field prefix="X" label="预设位置 X" value={x} commit={(x) => patch(id, { x })} />
            <Field prefix="Y" label="预设位置 Y" value={y} commit={(y) => patch(id, { y })} />
          </div>
          <p>
            尺寸 <small>等比缩放</small>
          </p>
          <div className="ps-fields">
            <Field
              prefix="W"
              label="预设宽度"
              value={width}
              min={0.001}
              commit={(w) => patch(id, { width: w, height: height * (w / width) })}
            />
            <Field
              prefix="H"
              label="预设高度"
              value={height}
              min={0.001}
              commit={(h) => patch(id, { width: width * (h / height), height: h })}
            />
          </div>
          <div className="ps-fields">
            <Field
              prefix="不透明度"
              label="预设不透明度"
              unit="%"
              min={0}
              max={100}
              value={opacity * 100}
              commit={(p) => patch(id, { opacity: p / 100 })}
            />
          </div>
          <Alignment count={1} />
        </>
      )}
    </section>
  )
}
