import type { MouseEvent } from 'react'
import { ChevronRight, EyeOff, Folder, FolderOpen, Lock, ShieldAlert } from 'lucide-react'
import type { LayerTreeRow } from './layerTree'
import { Button } from './primitives'

interface BranchProps {
  expanded: boolean
  toggle: () => void
}

export function BranchToggle({ label, expanded, toggle }: BranchProps & { label: string }) {
  return (
    <Button
      className="ps-fold"
      hint={`${expanded ? '折叠' : '展开'}${label}`}
      aria-expanded={expanded}
      onClick={toggle}
      onKeyDown={(event) => {
        if (event.key === ' ') event.stopPropagation()
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        event.stopPropagation()
        if (expanded !== (event.key === 'ArrowRight')) toggle()
      }}
    >
      <ChevronRight />
    </Button>
  )
}

export function GroupRow({
  row: { group, top, bottom, segment },
  expanded,
  toggle,
  select,
  drop,
}: BranchProps & {
  row: Extract<LayerTreeRow, { kind: 'group' }>
  select: (event: MouseEvent) => void
  drop?: 'above' | 'below'
}) {
  const name = `组合 ${group.number}`
  const part = group.segments > 1 ? `第 ${segment}/${group.segments} 段` : ''
  const whole = group.selected === group.count
  const contains = !whole && (group.selected > 0 || group.containsActiveChild)
  const details = [
    name,
    part,
    `共 ${group.count} 层`,
    contains && '含选中项',
    group.locked > 0 && `${group.locked} 层锁定`,
    group.hidden > 0 && `${group.hidden} 层隐藏`,
    group.risk && '有隐藏的打码层',
  ]
    .filter(Boolean)
    .join(' · ')
  const Icon = expanded ? FolderOpen : Folder
  return (
    <div
      className="ps-row ps-group-row"
      data-group={group.id}
      data-top={top.id}
      data-bottom={bottom.id}
      data-drop={drop}
      data-risk={group.risk}
      data-selected={whole}
      data-contains={contains}
    >
      <BranchToggle label={name} expanded={expanded} toggle={toggle} />
      <button
        type="button"
        className="ps-group-name"
        title={details}
        aria-label={`选择${details}`}
        aria-pressed={whole}
        onClick={select}
        onKeyDown={(event) => {
          if (event.key === ' ') event.stopPropagation()
        }}
      >
        <Icon />
        <span>{name}</span>
        {part && <small>{part}</small>}
        <small className="ps-group-count">{group.count} 层</small>
        {group.locked > 0 && <Lock className={group.locked < group.count ? 'ps-partial' : ''} />}
        {group.hidden > 0 && <EyeOff className={group.hidden < group.count ? 'ps-partial' : ''} />}
        {group.risk && <ShieldAlert className="ps-risk" />}
      </button>
    </div>
  )
}
