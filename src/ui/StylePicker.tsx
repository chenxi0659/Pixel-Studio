import { useState } from 'react'
import { Dialog } from 'radix-ui'
import { Paintbrush } from 'lucide-react'
import type { StyleField, StyleSnapshot } from '../core/layerStyle'
import { Button } from './primitives'

export interface CopiedStyle {
  snapshot: StyleSnapshot
  fields: StyleField[]
}

const labels: Record<StyleField, string> = {
  radius: '圆角',
  stroke: '描边',
  shadow: '阴影',
  opacity: '透明度',
  exposure: '曝光',
  saturation: '饱和度',
  temperature: '色温',
}

export function StylePicker({
  source,
  origin,
  finish,
}: {
  source: CopiedStyle
  origin?: HTMLElement | null
  finish: (style?: CopiedStyle) => void
}) {
  const [picked, setPicked] = useState(source.fields)
  return (
    <Dialog.Root open onOpenChange={(open) => !open && finish()}>
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Dialog.Content
          className="ps-style-picker"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (origin?.isConnected && !origin.closest('[inert]'))
              origin.focus({ preventScroll: true })
          }}
        >
          <Dialog.Title>
            <Paintbrush />
            复制样式
          </Dialog.Title>
          <Dialog.Description>
            选择要复制的属性。右键目标图层，选择「粘贴样式」。不同类型之间只传递透明度。
          </Dialog.Description>
          <div className="ps-style-fields">
            {source.fields.map((field) => (
              <label key={field}>
                <input
                  type="checkbox"
                  checked={picked.includes(field)}
                  onChange={(e) =>
                    setPicked(
                      e.target.checked ? [...picked, field] : picked.filter((key) => key !== field),
                    )
                  }
                />
                {labels[field]}
              </label>
            ))}
          </div>
          <div className="ps-style-actions">
            <Button size="small" onClick={() => setPicked(source.fields)}>
              全选
            </Button>
            <Button size="small" onClick={() => setPicked([])}>
              清空
            </Button>
            <Button size="small" variant="outline" onClick={() => finish()}>
              取消
            </Button>
            <Button
              size="small"
              variant="default"
              disabled={!picked.length}
              onClick={() => finish({ snapshot: source.snapshot, fields: picked })}
            >
              确认复制
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
