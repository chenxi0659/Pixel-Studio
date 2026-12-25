import { useEffect, useRef, useState } from 'react'
import {
  Bold,
  ChevronDown,
  Italic,
  RotateCw,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Type,
  Underline,
} from 'lucide-react'
import type { Layer, TextData } from '../model'
import { useEditor } from '../core/store'
import { FONT_OPTIONS } from '../text'
import { Field } from './Field'
import { Button } from './primitives'
import { Alignment } from './tools'

const textAligns = [
  ['left', '文本左对齐', TextAlignStart],
  ['center', '文本居中', TextAlignCenter],
  ['right', '文本右对齐', TextAlignEnd],
] as const

function ColorControl({
  label,
  value,
  commit,
  disabled = false,
}: {
  label: string
  value: string
  commit: (color: string) => void
  disabled?: boolean
}) {
  // Native color pickers emit many input events. Commit the final change only.
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="ps-field ps-text-color">
      <input
        type="color"
        aria-label={label}
        disabled={disabled}
        value={draft ?? value}
        onInput={(event) => setDraft(event.currentTarget.value)}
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
      <span>{(draft ?? value).toUpperCase()}</span>
    </label>
  )
}

export function TextProperties({ layer, busy }: { layer: Layer; busy: boolean }) {
  const textFocus = useEditor((state) => state.textFocus)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const text = layer.text

  useEffect(() => {
    if (!text || !textFocus || textFocus.id !== layer.id || busy || layer.locked) return
    const node = textarea.current
    if (!node) return
    node.focus()
    node.select()
    useEditor.getState().consumeTextFocus(textFocus.seq)
  }, [text, textFocus, busy, layer.id, layer.locked])

  if (!text) return null

  const layerNow = () => useEditor.getState().project.layers.find((item) => item.id === layer.id)
  const change = (changes: Partial<TextData>) => {
    const current = layerNow()?.text
    if (current) useEditor.getState().setText(layer.id, { ...current, ...changes })
  }
  const live = (changes: Partial<TextData>) => {
    const current = layerNow()?.text
    if (current) useEditor.getState().updateTextDraft(layer.id, { ...current, ...changes })
  }
  const patch = (changes: Partial<Layer>) => useEditor.getState().patch(layer.id, changes)

  return (
    <section className="ps-properties ps-text-properties">
      <h2>
        <Type />
        文字属性
        <Button
          size="small"
          className="ps-back"
          disabled={busy}
          onClick={() => useEditor.getState().select(null)}
        >
          画布属性
        </Button>
      </h2>
      {layer.groupId && !layer.locked ? (
        <p className="ps-text-group-note">
          组内编辑：位置、旋转、不透明度只改当前文字；方向键、复制、删除、排序和对齐仍作用于整组。
        </p>
      ) : null}
      {layer.locked ? (
        <p>图层已锁定，在下方图层列表解锁后可编辑。</p>
      ) : (
        <fieldset className="ps-text-fieldset" disabled={busy}>
          <label className="ps-text-content">
            <span>文字内容</span>
            <textarea
              ref={textarea}
              aria-label="文字内容"
              rows={3}
              spellCheck={false}
              value={text.content}
              onFocus={() => useEditor.getState().beginTextEdit(layer.id)}
              onChange={(event) => live({ content: event.currentTarget.value })}
              onBlur={() => useEditor.getState().endTextEdit()}
            />
          </label>
          <div className="ps-fields">
            <label className="ps-field ps-text-select">
              <select
                aria-label="字体"
                value={text.fontFamily}
                onChange={(event) => change({ fontFamily: event.currentTarget.value })}
              >
                {!FONT_OPTIONS.some((option) => option.value === text.fontFamily) && (
                  <option value={text.fontFamily}>{text.fontFamily}</option>
                )}
                {FONT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <Field
              label="字号"
              prefix="字号"
              min={6}
              max={600}
              value={text.fontSize}
              commit={(fontSize) => change({ fontSize })}
            />
          </div>
          <div className="ps-text-style">
            <ColorControl
              label="文字颜色"
              value={text.color}
              commit={(color) => change({ color })}
            />
            <div className="ps-text-format" role="group" aria-label="文字样式">
              <Button
                hint="加粗"
                aria-pressed={text.bold}
                onClick={() => change({ bold: !text.bold })}
              >
                <Bold />
              </Button>
              <Button
                hint="斜体"
                aria-pressed={text.italic}
                onClick={() => change({ italic: !text.italic })}
              >
                <Italic />
              </Button>
              <Button
                hint="下划线"
                aria-pressed={text.underline}
                onClick={() => change({ underline: !text.underline })}
              >
                <Underline />
              </Button>
            </div>
          </div>
          <div className="ps-text-align ps-tabs">
            {textAligns.map(([value, label, Icon]) => (
              <Button
                key={value}
                size="small"
                hint={label}
                aria-pressed={text.align === value}
                onClick={() => change({ align: value })}
              >
                <Icon />
              </Button>
            ))}
          </div>
          <div className="ps-fields">
            <Field
              label="行间距"
              prefix="行间距"
              unit="×"
              min={0.6}
              max={4}
              value={text.lineHeight}
              commit={(lineHeight) => change({ lineHeight })}
            />
          </div>
          <div className="ps-text-effect">
            <label className="ps-text-toggle">
              <input
                type="checkbox"
                aria-label="文字背景"
                checked={text.background !== null}
                onChange={(event) =>
                  change({ background: event.currentTarget.checked ? '#000000' : null })
                }
              />
              <span>文字背景</span>
            </label>
            <div className="ps-fields">
              <ColorControl
                label="背景颜色"
                value={text.background ?? '#000000'}
                commit={(background) => change({ background })}
                disabled={text.background === null}
              />
            </div>
          </div>
          <div className="ps-text-effect">
            <label className="ps-text-toggle">
              <input
                type="checkbox"
                aria-label="文字描边"
                checked={text.stroke !== null}
                onChange={(event) =>
                  change({ stroke: event.currentTarget.checked ? '#000000' : null })
                }
              />
              <span>文字描边</span>
            </label>
            <div className="ps-fields">
              <ColorControl
                label="描边颜色"
                value={text.stroke ?? '#000000'}
                commit={(stroke) => change({ stroke })}
                disabled={text.stroke === null}
              />
            </div>
            <div className="ps-fields">
              <Field
                label="描边宽度"
                prefix="宽度"
                min={0}
                max={40}
                value={text.strokeWidth}
                commit={(strokeWidth) => change({ strokeWidth })}
                disabled={text.stroke === null}
              />
            </div>
          </div>
          <div className="ps-text-effect">
            <label className="ps-text-toggle">
              <input
                type="checkbox"
                aria-label="文字阴影"
                checked={text.shadow !== null}
                onChange={(event) =>
                  change({ shadow: event.currentTarget.checked ? '#000000' : null })
                }
              />
              <span>文字阴影</span>
            </label>
            <div className="ps-fields">
              <ColorControl
                label="阴影颜色"
                value={text.shadow ?? '#000000'}
                commit={(shadow) => change({ shadow })}
                disabled={text.shadow === null}
              />
            </div>
            <div className="ps-fields">
              <Field
                label="阴影模糊"
                prefix="模糊"
                min={0}
                max={100}
                value={text.shadowBlur}
                commit={(shadowBlur) => change({ shadowBlur })}
                disabled={text.shadow === null}
              />
            </div>
            <div className="ps-fields">
              <Field
                label="阴影水平偏移"
                prefix="水平"
                min={-100}
                max={100}
                value={text.shadowX}
                commit={(shadowX) => change({ shadowX })}
                disabled={text.shadow === null}
              />
              <Field
                label="阴影垂直偏移"
                prefix="垂直"
                min={-100}
                max={100}
                value={text.shadowY}
                commit={(shadowY) => change({ shadowY })}
                disabled={text.shadow === null}
              />
            </div>
          </div>
          <p className="ps-text-position">
            位置 <small>中心点</small>
          </p>
          <div className="ps-fields">
            <Field label="位置 X" prefix="X" value={layer.x} commit={(x) => patch({ x })} />
            <Field label="位置 Y" prefix="Y" value={layer.y} commit={(y) => patch({ y })} />
          </div>
          <div className="ps-fields">
            <Field
              label="旋转角度"
              prefix={<RotateCw />}
              unit="°"
              value={layer.rotation}
              commit={(rotation) => patch({ rotation })}
            />
            <Field
              label="不透明度"
              prefix="不透明度"
              unit="%"
              min={0}
              max={100}
              value={layer.opacity * 100}
              commit={(opacity) => patch({ opacity: opacity / 100 })}
            />
          </div>
          <Alignment count={1} />
        </fieldset>
      )}
    </section>
  )
}
