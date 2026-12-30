import { createContext, useContext } from 'react'
import { Sticker } from 'lucide-react'
import type { ArtFrame } from '../model'
import { catalog } from '../library/catalog'
import { useEditor } from '../core/store'
import { Button } from './primitives'

export interface LibraryRequest {
  origin: HTMLButtonElement
  frame?: ArtFrame
}

export const OpenLibrary = createContext<((request: LibraryRequest) => void) | null>(null)

export function MaterialButton({ frame }: { frame?: ArtFrame }) {
  const open = useContext(OpenLibrary)
  const locked = useEditor(
    (s) => !!(s.cropDraft || s.presetEdit || s.privacy || s.redactionGesture),
  )
  return (
    <Button
      hint={frame ? undefined : '素材库'}
      className={frame ? 'ps-recommend' : 'ps-library-trigger'}
      size={frame ? 'small' : 'icon'}
      variant={frame ? 'outline' : 'ghost'}
      disabled={locked || !open}
      aria-haspopup="dialog"
      onClick={(e) => open?.({ origin: e.currentTarget, frame })}
      onKeyDown={(e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return
        e.stopPropagation()
        if (e.repeat) e.preventDefault()
      }}
    >
      <Sticker />
      {frame && `推荐素材 · ${catalog.filter((item) => item.styles.includes(frame)).length}`}
    </Button>
  )
}
