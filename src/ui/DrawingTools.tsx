import {
  Circle,
  Highlighter,
  ListOrdered,
  MoveUpRight,
  Pencil,
  Slash,
  Square,
  type LucideIcon,
} from 'lucide-react'
import { useEditor } from '../core/store'
import type { Annotation } from '../model'
import { Button } from './primitives'

type DrawingKind = Annotation['kind'] | 'marker'

export const drawingKinds = {
  arrow: { label: '箭头', Icon: MoveUpRight },
  line: { label: '直线', Icon: Slash },
  rect: { label: '矩形', Icon: Square },
  ellipse: { label: '椭圆', Icon: Circle },
  pen: { label: '自由画笔', Icon: Pencil },
  highlighter: { label: '荧光笔', Icon: Highlighter },
  marker: { label: '序号标记', Icon: ListOrdered },
} satisfies Record<DrawingKind, { label: string; Icon: LucideIcon }>

const kinds = Object.keys(drawingKinds) as DrawingKind[]

export function DrawingTools({ active }: { active: DrawingKind }) {
  function choose(kind: DrawingKind) {
    if (kind === active) return
    const { annotationStyle, configureAnnotation, setTool } = useEditor.getState()
    if (kind === 'marker') return setTool('marker')
    if (kind !== annotationStyle.kind) configureAnnotation({ kind })
    if (active === 'marker') setTool('annotate')
  }

  return (
    <div role="group" aria-label="绘制类型" className="ps-tabs ps-drawing-tools">
      {kinds.map((kind) => {
        const { Icon, label } = drawingKinds[kind]
        return (
          <Button
            key={kind}
            size="small"
            aria-label={label}
            aria-pressed={kind === active}
            onClick={() => choose(kind)}
          >
            <Icon />
            {label}
          </Button>
        )
      })}
    </div>
  )
}
