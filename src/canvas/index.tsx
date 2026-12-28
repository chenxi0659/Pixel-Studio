import { useLayoutEffect, useRef, useState } from 'react'
import { mountWorkspace } from './engine'

export function Workspace() {
  const host = useRef<HTMLDivElement>(null)
  const [missingMarker, setMissingMarker] = useState(false)
  useLayoutEffect(() => mountWorkspace(host.current!, setMissingMarker), [])
  return (
    <>
      <div
        ref={host}
        aria-label="画布工作区"
        style={{ position: 'absolute', inset: 0, overflow: 'hidden', touchAction: 'none' }}
      />
      {missingMarker && (
        <div role="status" className="ps-preview-warning">
          部分序号暂时无法预览，请缩放画布重试
        </div>
      )}
    </>
  )
}
