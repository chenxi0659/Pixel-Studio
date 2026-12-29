import { useLayoutEffect, useRef, useState } from 'react'
import { mountWorkspace } from './engine'

export function Workspace() {
  const host = useRef<HTMLDivElement>(null)
  const [missingLayer, setMissingLayer] = useState(false)
  useLayoutEffect(() => mountWorkspace(host.current!, setMissingLayer), [])
  return (
    <>
      <div
        ref={host}
        aria-label="画布工作区"
        style={{ position: 'absolute', inset: 0, overflow: 'hidden', touchAction: 'none' }}
      />
      {missingLayer && (
        <div role="status" className="ps-preview-warning">
          部分图层暂时无法预览，请缩放画布重试
        </div>
      )}
    </>
  )
}
