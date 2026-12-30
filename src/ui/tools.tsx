import {
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  AlignHorizontalJustifyStart,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  Group,
  Ungroup,
  Crop,
  Check,
  RectangleHorizontal,
  RectangleEllipsis,
  Circle,
  Heart,
  Triangle,
  Pentagon,
  Hexagon,
  Star,
  Diamond,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react'
import { canCollage } from '../collageOptions'
import { ArtCollagePanel } from './ArtCollagePanel'
import { CollagePanel } from './CollagePanel'
import { PresetChooser } from './PresetChooser'
import { selectionUnitKey } from '../core/references'
import { useEditor } from '../core/store'
import type { Layer, Mask, Align } from '../model'
import { Button } from './primitives'
import { Field } from './Field'

export const alignModes: [Align, string, LucideIcon][] = [
  ['left', '左对齐', AlignHorizontalJustifyStart],
  ['center', '水平居中', AlignHorizontalJustifyCenter],
  ['right', '右对齐', AlignHorizontalJustifyEnd],
  ['top', '顶对齐', AlignVerticalJustifyStart],
  ['middle', '垂直居中', AlignVerticalJustifyCenter],
  ['bottom', '底对齐', AlignVerticalJustifyEnd],
  ['spaceX', '水平等间距', AlignHorizontalDistributeCenter],
  ['spaceY', '垂直等间距', AlignVerticalDistributeCenter],
]
export function Alignment({ count }: { count: number }) {
  return (
    <>
      <p>{count === 1 ? '对齐画布' : '对齐所选对象'}</p>
      <div className="ps-align">
        {alignModes.slice(0, 6).map(([mode, label, Icon]) => (
          <Button key={mode} hint={label} onClick={() => useEditor.getState().align(mode)}>
            <Icon />
          </Button>
        ))}
      </div>
      {count > 1 && (
        <div className="ps-fields">
          {alignModes.slice(6).map(([mode, label, Icon]) => (
            <Button
              size="small"
              variant="outline"
              key={mode}
              disabled={count < 3}
              onClick={() => useEditor.getState().align(mode)}
            >
              <Icon />
              {label}
            </Button>
          ))}
        </div>
      )}
    </>
  )
}
export function MultiProperties({ selected }: { selected: Layer[] }) {
  const { select, group, ungroup } = useEditor.getState()
  const allSelected = useEditor((state) => state.project.layers.length === selected.length)
  const placingText = useEditor((state) => state.tool === 'text')
  const mixed = selected.some((l) => l.visible !== selected[0].visible)
  const hasPreset = selected.some((l) => l.preset)
  const count = new Set(selected.map(selectionUnitKey)).size
  return (
    <section className="ps-properties">
      <h2>
        <Group />
        {count === 1 ? '组合' : '已选择'} · {selected.length} 层
        <Button className="ps-back" size="small" onClick={() => select(null)}>
          画布属性
        </Button>
      </h2>
      {canCollage(selected) ? (
        <>
          <PresetChooser selected={selected} />
          <CollagePanel
            selectionKey={JSON.stringify(selected.map((l) => l.id))}
            allSelected={allSelected}
          />
          {!placingText && <ArtCollagePanel />}
        </>
      ) : (
        <small className="ps-collage-help">
          快速拼图、自动拼图和艺术拼贴需选择 2–100 张可见、未锁定且未组合的图片。
        </small>
      )}
      {selected.some((l) => l.locked) ? (
        <p>选择包含锁定图层，请先解锁。</p>
      ) : (
        <>
          <div className="ps-fields">
            <Button
              variant="outline"
              size="small"
              disabled={hasPreset || count === 1 || mixed}
              onClick={group}
            >
              <Group />
              组合
            </Button>
            <Button
              variant="outline"
              size="small"
              disabled={hasPreset || !selected.some((l) => l.groupId)}
              onClick={ungroup}
            >
              <Ungroup />
              解组
            </Button>
          </div>
          {hasPreset ? (
            <p>多图预设不能加入组合。请单选预设后等比缩放。</p>
          ) : (
            mixed && <p>组合前请统一所选图层的显隐状态。</p>
          )}
          <Alignment count={count} />
        </>
      )}
    </section>
  )
}

const shapes: [Mask, string, LucideIcon][] = [
  ['rect', '矩形', RectangleHorizontal],
  ['rounded', '圆角矩形', RectangleEllipsis],
  ['circle', '圆形', Circle],
  ['ellipse', '椭圆形', Circle],
  ['heart', '心形', Heart],
  ['triangle', '三角形', Triangle],
  ['pentagon', '五边形', Pentagon],
  ['hexagon', '六边形', Hexagon],
  ['star', '星形', Star],
  ['diamond', '菱形', Diamond],
]
export function MaskProperties({ layer }: { layer: Layer }) {
  const { patch } = useEditor.getState()
  const { id, mask, maskAngle = 0, innerZoom = 1, innerX = 0, innerY = 0 } = layer
  return (
    <>
      <div className="ps-shapes">
        {shapes.map(([shape, label, Icon]) => (
          <Button
            key={shape}
            hint={label}
            aria-pressed={shape === mask}
            onClick={() => patch(id, { mask: shape })}
          >
            <Icon style={shape === 'ellipse' ? { transform: 'scaleY(.65)' } : undefined} />
          </Button>
        ))}
      </div>
      {mask ? (
        <>
          {' '}
          <div className="ps-fields">
            <Field
              prefix="角度"
              label="蒙版旋转"
              unit="°"
              value={maskAngle}
              commit={(value) => patch(id, { maskAngle: value })}
            />
            <Field
              prefix="缩放"
              label="内部缩放"
              min={10}
              max={1000}
              unit="%"
              value={innerZoom * 100}
              commit={(value) => patch(id, { innerZoom: value / 100 })}
            />
          </div>
          <div className="ps-fields">
            <Field
              prefix="X"
              label="内部水平偏移"
              unit="%"
              min={-100}
              max={100}
              value={innerX * 100}
              commit={(value) => patch(id, { innerX: value / 100 })}
            />
            <Field
              prefix="Y"
              label="内部垂直偏移"
              unit="%"
              min={-100}
              max={100}
              value={innerY * 100}
              commit={(value) => patch(id, { innerY: value / 100 })}
            />
          </div>
          <p>按住 Ctrl + Alt 拖动图片，或输入图框偏移百分比（±100%）。</p>
          <Button
            size="small"
            variant="outline"
            onClick={() =>
              patch(id, { mask: undefined, maskAngle: 0, innerZoom: 1, innerX: 0, innerY: 0 })
            }
          >
            <RotateCcw />
            移除蒙版并重置内容
          </Button>
        </>
      ) : (
        <p>当前无蒙版。选择上方形状后，可独立调整蒙版和内部图片。</p>
      )}
    </>
  )
}

const ratios: [string, number | null][] = [
  ['自由', null],
  ['1:1', 1],
  ['4:3', 4 / 3],
  ['3:2', 1.5],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
]
export function CropProperties() {
  const ratio = useEditor((s) => s.cropRatio)
  const { setCropRatio, applyCrop, cancelCrop } = useEditor.getState()
  return (
    <section className="ps-properties">
      <h2>
        <Crop />
        裁剪图片
      </h2>
      <div className="ps-ratios">
        {ratios.map(([label, value]) => (
          <Button
            size="small"
            variant="outline"
            key={label}
            aria-pressed={ratio === value}
            onClick={() => setCropRatio(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <p>按住 Shift 拖动可重画裁剪框。裁剪时暂不显示蒙版和内部变换。</p>
      <div className="ps-fields">
        <Button size="default" variant="outline" onClick={cancelCrop}>
          取消
        </Button>
        <Button size="default" variant="default" onClick={applyCrop}>
          <Check />
          应用裁剪
        </Button>
      </div>
    </section>
  )
}
