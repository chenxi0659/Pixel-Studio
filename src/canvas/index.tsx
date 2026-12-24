import { useLayoutEffect, useRef } from 'react'
import { mountWorkspace } from './engine'

export function Workspace() {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => mountWorkspace(host.current!), [])
  return (
    <div
      ref={host}
      aria-label="画布工作区"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', touchAction: 'none' }}
    />
  )
}
