import { useState } from 'react'
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  Frame,
  Crop,
  FlipHorizontal,
  FlipVertical,
  Undo2,
  Image,
  Link2,
  RotateCw,
  Unlink2,
} from 'lucide-react'
import type { Actions, Layer } from '../model'
import { layerContent, resolveRedaction } from '../core/references'
import { useEditor } from '../core/store'
import { getAsset } from '../assets'
import { Button, Item, Menu } from './primitives'

import { DecorationPanel } from './DecorationPanel'
import { AdjustmentPanel } from './AdjustmentPanel'
import { PrivacyPanel, RedactionProperties, RedactionWarning } from './PrivacyPanel'
import { Field } from './Field'
import { LayerPanel } from './LayerPanel'
import type { LayerFolds } from './useLayerFolds'
import { MarkerPanel } from './MarkerPanel'
import { PresetProperties } from './PresetProperties'
import { PresetEditor } from './PresetEditor'
import { PresetWindowList } from './PresetRows'
import { PickerPanel } from './PickerPanel'
import { AnnotationPanel } from './AnnotationPanel'
import { TextProperties } from './TextPanel'
import { Alignment, CropProperties, MaskProperties, MultiProperties } from './tools'
import { PhotoMosaic } from './PhotoMosaic'
import { resolutions } from './resolutions'

const presets = [...resolutions, ['方形', 1080, 1080], ['竖屏', 1080, 1920]] as const
export type ImageTab = 'transform' | 'mask' | 'adjust' | 'decorate'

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
      <PhotoMosaic />
    </section>
  )
}

function LayerProperties({
  layer,
  assetId,
  tab,
  setTab,
}: {
  layer: Layer
  assetId: string
  tab: ImageTab
  setTab: (tab: ImageTab) => void
}) {
  const { id, x, y, width, height, rotation, opacity } = layer
  const { patch, select } = useEditor.getState()
  const [linked, setLinked] = useState(true)
  const { image, file } = getAsset(assetId)
  return (
    <section className="ps-properties">
      <h2>
        <Image />
        图片属性
        <Button size="small" className="ps-back" onClick={() => select(null)}>
          画布属性
        </Button>
      </h2>
      <RedactionWarning source={layer} />
      {layer.locked ? (
        <p>图层已锁定，在下方图层列表解锁后可编辑。</p>
      ) : (
        <>
          <div className="ps-fields ps-tools ps-image-tools">
            <Button
              size="small"
              variant="outline"
              disabled={!layer.visible}
              onClick={useEditor.getState().beginCrop}
            >
              <Crop />
              裁剪
            </Button>
            <Button
              size="small"
              variant="outline"
              disabled={!layer.visible}
              onClick={useEditor.getState().beginPrivacy}
            >
              打码
            </Button>
            <Button
              hint="恢复原图框"
              disabled={!layer.crop || !layer.visible}
              onClick={useEditor.getState().resetCrop}
            >
              <Undo2 />
            </Button>
            <Button
              hint="水平翻转"
              aria-pressed={!!layer.flipX}
              onClick={() => patch(id, { flipX: !layer.flipX })}
            >
              <FlipHorizontal />
            </Button>
            <Button
              hint="垂直翻转"
              aria-pressed={!!layer.flipY}
              onClick={() => patch(id, { flipY: !layer.flipY })}
            >
              <FlipVertical />
            </Button>
          </div>
          <div className="ps-tabs ps-image-tabs">
            <Button
              size="small"
              aria-pressed={tab === 'transform'}
              onClick={() => setTab('transform')}
            >
              变换
            </Button>
            <Button size="small" aria-pressed={tab === 'mask'} onClick={() => setTab('mask')}>
              形状蒙版
            </Button>
            <Button size="small" aria-pressed={tab === 'adjust'} onClick={() => setTab('adjust')}>
              调整
            </Button>
            <Button
              size="small"
              aria-pressed={tab === 'decorate'}
              onClick={() => setTab('decorate')}
            >
              装饰
            </Button>
          </div>
          {tab === 'mask' ? (
            <MaskProperties layer={layer} />
          ) : tab === 'adjust' ? (
            <AdjustmentPanel layer={layer} />
          ) : tab === 'decorate' ? (
            <DecorationPanel layer={layer} />
          ) : (
            <>
              {' '}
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
                  commit={(w) =>
                    patch(id, { width: w, height: linked ? (height * w) / width : height })
                  }
                />
                <Field
                  prefix="H"
                  label="图片高度"
                  min={0.001}
                  value={height}
                  commit={(h) =>
                    patch(id, { width: linked ? (width * h) / height : width, height: h })
                  }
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
              <Alignment count={1} />
            </>
          )}
        </>
      )}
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

export function Inspector({
  importImages,
  busy,
  folds,
  imageTab,
  setImageTab,
}: Pick<Actions, 'importImages' | 'busy'> & {
  folds: LayerFolds
  imageTab: { id: string | null; tab: ImageTab }
  setImageTab: (tab: ImageTab) => void
}) {
  const layers = useEditor((s) => s.project.layers)
  const ids = useEditor((s) => s.selectedIds)
  const cropping = useEditor((s) => !!s.cropDraft)
  const tool = useEditor((s) => s.tool)
  const privacy = useEditor((s) => s.privacy)
  const edit = useEditor((s) => s.presetEdit)
  if (edit) {
    return (
      <aside className="ps-inspector" aria-label="属性与图层">
        <PresetEditor edit={edit} />
        <PresetWindowList edit={edit} />
      </aside>
    )
  }
  const picked = new Set(ids)
  const selected = layers.filter((l) => picked.has(l.id))
  const child = ids.length === 1 ? resolveRedaction(layers, ids[0]) : undefined
  const content = selected.length === 1 ? layerContent(selected[0]) : undefined
  const member =
    content &&
    selected[0].groupId &&
    layers.some((l) => l !== selected[0] && l.groupId === selected[0].groupId)
      ? selected[0]
      : null
  return (
    <aside className="ps-inspector" aria-label="属性与图层">
      {member && tool !== 'picker' && !cropping && !privacy && (
        <div className="ps-member-edit">
          <span title={member.name}>组内编辑 · {member.name}</span>
          <Button
            variant="outline"
            size="small"
            onClick={() => useEditor.getState().select(member.id)}
          >
            返回整组
          </Button>
          <small>属性和样式只改当前成员。移动图层、复制图层、删除、排序和对齐作用于整组。</small>
        </div>
      )}
      {privacy && content?.kind === 'image' ? (
        <PrivacyPanel layer={selected[0]} privacy={privacy} />
      ) : cropping ? (
        <CropProperties />
      ) : tool === 'picker' ? (
        <PickerPanel layer={selected.length === 1 ? selected[0] : undefined} />
      ) : tool === 'marker' ? (
        <MarkerPanel />
      ) : tool === 'annotate' ? (
        <AnnotationPanel />
      ) : child ? (
        <RedactionProperties key={child.id} child={child} />
      ) : selected.length === 0 ? (
        <BoardProperties />
      ) : content ? (
        content.kind === 'marker' ? (
          <MarkerPanel key={selected[0].id} layer={selected[0]} />
        ) : content.kind === 'annotation' ? (
          <AnnotationPanel key={selected[0].id} layer={selected[0]} />
        ) : content.kind === 'text' ? (
          <TextProperties key={selected[0].id} layer={selected[0]} busy={!!busy} />
        ) : content.kind === 'image' ? (
          <LayerProperties
            key={selected[0].id}
            layer={selected[0]}
            assetId={content.value}
            tab={imageTab.id === selected[0].id ? imageTab.tab : 'transform'}
            setTab={setImageTab}
          />
        ) : (
          <PresetProperties key={selected[0].id} layer={selected[0]} mask={content.value} />
        )
      ) : (
        <MultiProperties selected={selected} />
      )}
      <LayerPanel
        folds={folds}
        importImages={importImages}
        busy={busy}
        layers={layers}
        ids={ids}
        cropping={cropping}
        privacy={privacy}
      />
    </aside>
  )
}
