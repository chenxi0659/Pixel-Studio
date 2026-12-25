import {
  ArrowUpRight,
  Circle,
  Highlighter,
  Pencil,
  MoveUpRight,
  RotateCw,
  Slash,
  Square,
} from 'lucide-react'
import type { Annotation, Layer } from '../model'
import { isInk, inkOpacity } from '../ink'
import { useEditor } from '../core/store'
import { ColorControl } from './ColorControl'
import { Field } from './Field'
import { Button } from './primitives'
import { Alignment } from './tools'

const marks = {
  arrow: { label: '箭头', Icon: MoveUpRight },
  line: { label: '直线', Icon: Slash },
  rect: { label: '矩形', Icon: Square },
  ellipse: { label: '椭圆', Icon: Circle },
  pen: { label: '自由画笔', Icon: Pencil },
  highlighter: { label: '荧光笔', Icon: Highlighter },
}

export function AnnotationIcon({ kind }: { kind: Annotation['kind'] }) {
  const { Icon, label } = marks[kind]
  return <Icon className="ps-protected-icon" aria-label={label + '标注'} />
}

export function AnnotationPanel({ layer }: { layer?: Layer }) {
  const defaults = useEditor((s) => s.annotationStyle)
  const { configureAnnotation, patch, setTool } = useEditor.getState()
  const style = layer?.annotation ?? defaults
  const { kind, strokeWidth, color, fill } = style
  const freehand = isInk(kind)
  const closed = kind === 'rect' || kind === 'ellipse'
  const { Icon, label } = marks[kind]
  function change(values: Partial<Annotation>) {
    if (!layer) return configureAnnotation(values)
    const current = useEditor.getState().project.layers.find((item) => item.id === layer.id)
    if (current?.annotation && !current.locked) {
      patch(layer.id, { annotation: { ...current.annotation, ...values } })
    }
  }

  return (
    <section className="ps-properties ps-annotations">
      <h2>
        <Icon />
        {layer ? label + '属性' : '绘制标注'}
        <Button
          size="small"
          className="ps-back"
          onClick={() => setTool(layer ? 'annotate' : 'select')}
        >
          {layer ? (
            <>
              <ArrowUpRight />
              新标注
            </>
          ) : (
            '退出绘制'
          )}
        </Button>
      </h2>
      {!layer && (
        <>
          <div className="ps-tabs">
            {(Object.keys(marks) as Annotation['kind'][]).map((key) => {
              const { Icon: Shape, label: title } = marks[key]
              return (
                <Button
                  key={key}
                  size="small"
                  aria-label={title}
                  aria-pressed={kind === key}
                  onClick={() => change({ kind: key })}
                >
                  <Shape />
                  {title}
                </Button>
              )
            })}
          </div>
          {freehand ? (
            <p>单击画点，拖动画线。每笔独立成层，按 Esc 取消当前笔迹，按 V 退出绘制。</p>
          ) : (
            <p>
              在画布上拖动绘制。按住 Shift{' '}
              {closed ? (kind === 'rect' ? '绘制正方形' : '绘制正圆') : '按 45° 对齐'}，按 Esc
              取消。
            </p>
          )}
        </>
      )}
      {layer?.locked ? (
        <p>图层已锁定，在下方图层列表解锁后可编辑。</p>
      ) : (
        <>
          <p>
            {freehand ? '笔迹' : '描边'}
            {freehand && !layer && <small>默认不透明度 {inkOpacity(kind) * 100}%</small>}
          </p>
          <div className="ps-fields">
            <ColorControl label="标注颜色" value={color} commit={(color) => change({ color })} />
            <Field
              label="线宽"
              prefix="线宽"
              value={strokeWidth}
              min={1}
              max={64}
              commit={(strokeWidth) => change({ strokeWidth })}
            />
          </div>
          {closed && (
            <div className="ps-fields">
              <label className="ps-text-toggle">
                <input
                  type="checkbox"
                  aria-label="启用填充"
                  checked={!!fill}
                  onChange={(e) => change({ fill: e.currentTarget.checked ? color : null })}
                />
                填充
              </label>
              <ColorControl
                label="填充颜色"
                value={fill ?? color}
                disabled={!fill}
                commit={(fill) => change({ fill })}
              />
            </div>
          )}
          {layer && (
            <>
              <p className="ps-text-position">
                {freehand ? '位置与旋转' : '位置与尺寸'} <small>中心点</small>
              </p>
              <div className="ps-fields">
                <Field
                  label="位置 X"
                  prefix="X"
                  value={layer.x}
                  commit={(x) => patch(layer.id, { x })}
                />
                <Field
                  label="位置 Y"
                  prefix="Y"
                  value={layer.y}
                  commit={(y) => patch(layer.id, { y })}
                />
              </div>
              {!freehand && (
                <div className="ps-fields">
                  <Field
                    label={closed ? '标注宽度' : '标注长度'}
                    prefix={closed ? 'W' : '长度'}
                    min={1}
                    value={layer.width}
                    commit={(width) => patch(layer.id, { width })}
                  />
                  {closed && (
                    <Field
                      label="标注高度"
                      prefix="H"
                      min={1}
                      value={layer.height}
                      commit={(height) => patch(layer.id, { height })}
                    />
                  )}
                </div>
              )}
              <div className="ps-fields">
                <Field
                  label="旋转角度"
                  prefix={<RotateCw />}
                  unit="°"
                  value={layer.rotation}
                  commit={(rotation) => patch(layer.id, { rotation })}
                />
                <Field
                  label="不透明度"
                  prefix="不透明度"
                  unit="%"
                  min={0}
                  max={100}
                  value={layer.opacity * 100}
                  commit={(p) => patch(layer.id, { opacity: p / 100 })}
                />
              </div>
              <Alignment count={1} />
            </>
          )}
        </>
      )}
    </section>
  )
}
