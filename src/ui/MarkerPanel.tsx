import { ListOrdered, RotateCw } from 'lucide-react'
import { useEditor } from '../core/store'
import { markerTextColor, nextMarkerNumber } from '../marker'
import type { Layer, Marker } from '../model'
import { ColorControl } from './ColorControl'
import { DrawingTools } from './DrawingTools'
import { Field } from './Field'
import { Button } from './primitives'
import { Alignment } from './tools'

export function MarkerDot({ color, number }: Marker) {
  return (
    <b
      aria-hidden="true"
      className="ps-marker-dot"
      style={{
        backgroundColor: color,
        color: markerTextColor(color),
        fontSize: number >= 1000 ? 9 : number >= 100 ? 11 : 14,
      }}
    >
      {number}
    </b>
  )
}

export function MarkerPanel({ layer }: { layer?: Layer }) {
  const defaults = useEditor((s) => s.markerStyle)
  const number = useEditor((s) => layer?.marker?.number ?? nextMarkerNumber(s.project.layers))
  const { configureMarker, patch, setTool } = useEditor.getState()
  const color = layer?.marker?.color ?? defaults.color
  function change(values: Partial<Marker>) {
    if (!layer) {
      if (values.color) configureMarker({ color: values.color })
      return
    }
    const current = useEditor.getState().project.layers.find((item) => item.id === layer.id)
    if (current?.marker && !current.locked)
      patch(layer.id, { marker: { ...current.marker, ...values } })
  }

  return (
    <section className="ps-properties">
      <h2>
        <ListOrdered />
        {layer ? '序号属性' : '绘制标注'}
        <Button
          size="small"
          className="ps-back"
          onClick={() => setTool(layer ? 'marker' : 'select')}
        >
          {layer ? '继续放置' : '退出绘制'}
        </Button>
      </h2>
      {!layer && <DrawingTools active="marker" />}
      <div className="ps-marker-preview" aria-live="polite">
        {number ? (
          <>
            <MarkerDot color={color} number={number} />
            <span>
              {layer ? '当前编号' : '下一个编号'} {number}
            </span>
          </>
        ) : (
          '编号已用完，请删除或修改已有序号。'
        )}
      </div>
      {!layer && number > 0 && (
        <p>单击放置，拖动后松手确定位置。按 V 返回选择工具，可逐个修改编号。</p>
      )}
      {layer?.locked ? (
        <p>图层已锁定，在下方图层列表解锁后可编辑。</p>
      ) : (
        <>
          <div className="ps-fields">
            {layer && (
              <Field
                label="编号"
                prefix="编号"
                unit=""
                min={1}
                max={9999}
                step={1}
                value={number}
                commit={(number) => change({ number })}
              />
            )}
            <Field
              label="标记直径"
              prefix="直径"
              min={16}
              max={512}
              value={layer?.width ?? defaults.diameter}
              commit={(diameter) =>
                layer
                  ? patch(layer.id, { width: diameter, height: diameter })
                  : configureMarker({ diameter })
              }
            />
          </div>
          <div className="ps-fields">
            <ColorControl label="标记底色" value={color} commit={(color) => change({ color })} />
          </div>
          <p>底色变化时，数字自动切换黑白以保持清晰。</p>
          {layer && (
            <>
              <p className="ps-text-position">
                位置与旋转 <small>中心点</small>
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
