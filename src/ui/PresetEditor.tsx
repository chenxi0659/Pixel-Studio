import { memo, useLayoutEffect, useRef } from 'react'
import { ChevronDown, Frame, Image } from 'lucide-react'
import { backgroundLock } from '../core/presetEdit'
import { isImageLayer } from '../core/references'
import { useEditor } from '../core/store'
import type { Layer, PresetEdit, PresetFrame, PresetMask } from '../model'
import { ColorControl } from './ColorControl'
import { Field } from './Field'
import { PresetChooser } from './PresetChooser'
import { PresetCount } from './PresetCount'
import { PresetImage } from './PresetImage'
import { RedactionWarning } from './PrivacyPanel'
import { Button } from './primitives'
import { hasHiddenRedactions } from './layerActions'

function hasVisibleHiddenRedactions(image: Layer) {
  return image.visible && image.opacity > 0 && hasHiddenRedactions(image)
}

function hasOtherHiddenRedactions(parent: PresetEdit['parent'], windowId: string) {
  const { background, windows } = parent.preset
  return (
    (background.kind === 'image' && hasVisibleHiddenRedactions(background.image)) ||
    windows.some(({ id, image }) => id !== windowId && hasVisibleHiddenRedactions(image))
  )
}

function WindowFields({ frame }: { frame: PresetFrame }) {
  const { updatePreset } = useEditor.getState()
  const { left, top, right, bottom } = frame
  const width = right - left
  const height = bottom - top
  function change(handle: 'move' | 'e' | 's', x: number, y: number) {
    updatePreset({ kind: 'window', handle, delta: { x, y } })
  }
  return (
    <>
      <p>
        窗口位置 <small>左上角 · 预设内像素</small>
      </p>
      <div className="ps-fields">
        <Field
          prefix="X"
          label="窗口位置 X"
          value={left}
          commit={(v) => change('move', v - left, 0)}
        />
        <Field
          prefix="Y"
          label="窗口位置 Y"
          value={top}
          commit={(v) => change('move', 0, v - top)}
        />
      </div>
      <div className="ps-fields">
        <Field
          prefix="W"
          label="窗口宽度"
          value={width}
          min={1}
          commit={(v) => change('e', v - width, 0)}
        />
        <Field
          prefix="H"
          label="窗口高度"
          value={height}
          min={1}
          commit={(v) => change('s', 0, v - height)}
        />
      </div>
      <small>移动时图片跟随，改宽高只调整边界。遇到相邻窗口会停下。</small>
    </>
  )
}

// The preview's selected sources already appear in the window group. Keep the
// potentially long list of other layers stable during a canvas gesture.
const OtherPictures = memo(function OtherPictures() {
  const layers = useEditor((s) => s.project.layers)
  const selected = new Set(useEditor((s) => s.selectedIds))
  const consumed = useEditor((s) => s.presetEdit?.reflow?.consumedIds)
  for (const id of consumed ?? []) selected.add(id)
  const images = layers.filter(
    (l) => isImageLayer(l) && !selected.has(l.id) && !l.locked && l.visible,
  )
  if (!images.length) return null
  return (
    <optgroup label="普通图片">
      {images.map((layer) => (
        <option key={layer.id} value={layer.id}>
          {layer.name}
        </option>
      ))}
    </optgroup>
  )
})

function Background({ mask }: { mask: PresetMask }) {
  const { updatePreset } = useEditor.getState()
  const { background, windows } = mask
  const lock = backgroundLock(background)
  const color = background.kind === 'solid' ? background.color : '#ffffff'
  const fill = (color: string) => updatePreset({ kind: 'background', value: 'solid', color })
  return (
    <div role="group" aria-label="预设背景">
      <p>
        预设背景 <small>固定在初始布局范围内</small>
      </p>
      {lock && (
        <>
          <small>更换背景前请先解锁。解锁只影响背景副本，打码的显隐保持不变。</small>
          <Button
            size="small"
            variant="outline"
            onClick={() => updatePreset({ kind: 'unlockBackground', target: lock })}
          >
            {lock === 'image' ? '解锁背景图片' : '解锁背景全部打码层'}
          </Button>
        </>
      )}
      <div className="ps-fields">
        <Button
          size="small"
          variant="outline"
          disabled={!!lock}
          aria-pressed={background.kind === 'transparent'}
          onClick={() => updatePreset({ kind: 'background', value: 'transparent' })}
        >
          透明
        </Button>
        <Button
          size="small"
          variant="outline"
          disabled={!!lock}
          aria-pressed={background.kind === 'solid'}
          onClick={() => fill(color)}
        >
          纯色
        </Button>
      </div>
      {background.kind === 'solid' && (
        <div className="ps-fields">
          <ColorControl label="预设背景颜色" value={color} commit={fill} />
        </div>
      )}
      <div className="ps-fields">
        <label className="ps-field ps-text-select">
          <Image />
          <select
            aria-label="背景图片来源"
            disabled={!!lock}
            title={background.kind === 'image' ? background.image.name : undefined}
            value=""
            onChange={(event) =>
              updatePreset({
                kind: 'background',
                value: 'image',
                sourceId: event.currentTarget.value,
              })
            }
          >
            <option value="" disabled>
              {background.kind === 'image'
                ? `图片 · ${background.image.name}`
                : '复制图片作为背景…'}
            </option>
            <optgroup label="窗口图片">
              {windows.map(({ image }, i) => (
                <option key={image.id} value={image.id} disabled={!image.visible || image.locked}>
                  窗口 {i + 1} · {image.name}
                </option>
              ))}
            </optgroup>
            <OtherPictures />
          </select>
          <ChevronDown />
        </label>
      </div>
      <small>选择图片后复制并等比铺满背景，后续修改来源不会影响副本。</small>
    </div>
  )
}

export function PresetEditor({ edit }: { edit: PresetEdit }) {
  const { exitPreset, applyPreset, selectPresetWindow } = useEditor.getState()
  const gesture = useEditor((s) => !!s.presetGesture)
  const { parent, mode, windowId, target, reflow } = edit
  const { windows } = parent.preset
  const item = windows.find((window) => window.id === windowId)
  const creating = mode === 'create'
  const panel = useRef<HTMLElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const count = useRef<HTMLButtonElement>(null)
  const wasReflow = useRef(false)
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0
  }, [windowId, target, mode])
  useLayoutEffect(() => {
    if (reflow) cancel.current?.focus({ preventScroll: true })
    else if (wasReflow.current) count.current?.focus()
    wasReflow.current = !!reflow
  }, [reflow])
  return (
    <section
      ref={panel}
      className="ps-properties ps-preset-editor"
      data-mode={mode}
      data-target={target}
      onKeyDown={(event) => {
        if (!(event.target instanceof HTMLButtonElement)) return
        if (event.key === ' ') event.stopPropagation()
        // A layout choice moves focus to Cancel before Enter is released.
        if (event.key === 'Enter' && event.repeat) event.preventDefault()
      }}
    >
      <h2>
        {reflow ? '重排预览' : creating ? '预设预览' : target === 'image' ? '子图属性' : '编辑预设'}
        <Button ref={cancel} size="small" variant="outline" onClick={exitPreset} disabled={gesture}>
          {creating ? '取消' : '退出编辑'}
        </Button>
        {creating && (
          <Button size="small" variant="default" onClick={applyPreset} disabled={gesture}>
            应用预设
          </Button>
        )}
      </h2>
      <fieldset disabled={gesture || !!parent.locked || !parent.visible}>
        <small>
          {reflow ? (
            <>
              {reflow.released.length
                ? `移出的 ${reflow.released.length} 张图片将作为普通图层保留在预设下方。`
                : `选中的 ${reflow.consumedIds.length} 张普通图片将移入预设。`}
              应用后生效，取消将返回原编辑状态。
            </>
          ) : creating ? (
            '应用前只预览，取消将保留原图层。'
          ) : (
            '每次修改立即生效，可逐步撤销。'
          )}
        </small>
        <div className="ps-fields">
          <label className="ps-field ps-text-select">
            <select
              aria-label="当前窗口"
              title={item?.image.name}
              value={windowId}
              onChange={(event) => selectPresetWindow(event.currentTarget.value, target)}
            >
              {windows.map(({ id, image }, i) => (
                <option key={id} value={id} disabled={!image.visible || image.locked}>
                  窗口 {i + 1} · {image.name}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        </div>
        <div className="ps-tabs" role="group" aria-label="编辑对象">
          <Button
            size="small"
            aria-pressed={target === 'window'}
            onClick={() => selectPresetWindow(windowId, 'window')}
          >
            <Frame />
            窗口
          </Button>
          <Button
            size="small"
            aria-pressed={target === 'image'}
            onClick={() => selectPresetWindow(windowId, 'image')}
          >
            <Image />
            图片
          </Button>
        </div>
        {target === 'image' && item ? (
          hasHiddenRedactions(item.image) ? (
            <RedactionWarning
              source={item.image}
              preset
              offerAll={hasOtherHiddenRedactions(parent, item.id)}
            />
          ) : hasOtherHiddenRedactions(parent, item.id) ? (
            <RedactionWarning source={parent} preset showAll />
          ) : null
        ) : (
          <RedactionWarning source={parent} preset />
        )}
        {!item || item.image.locked || !item.image.visible ? (
          <p>无法编辑隐藏或锁定的子图，请选择其他窗口。</p>
        ) : target === 'image' ? (
          <PresetImage key={item.id} item={item} />
        ) : (
          <WindowFields key={item.id} frame={item.frame} />
        )}
        {target === 'window' && <PresetChooser edit={edit} />}
        {mode === 'edit' && <PresetCount ref={count} edit={edit} />}
        {target === 'window' && <Background mask={parent.preset} />}
      </fieldset>
    </section>
  )
}
