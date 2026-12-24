import { cva } from 'class-variance-authority'
import { Slot, DropdownMenu, Tooltip } from 'radix-ui'
import type { ComponentProps, ReactNode } from 'react'

const button = cva('ps-button inline-flex shrink-0 items-center justify-center', {
  variants: {
    variant: { default: 'ps-primary', ghost: 'ps-ghost', outline: 'ps-outline' },
    size: { default: 'ps-normal', icon: 'ps-icon', small: 'ps-small' },
  },
  defaultVariants: { variant: 'ghost', size: 'icon' },
})

export function Button({
  asChild,
  variant,
  size,
  className,
  hint,
  ...props
}: ComponentProps<'button'> & {
  asChild?: boolean
  variant?: 'default' | 'ghost' | 'outline'
  size?: 'default' | 'icon' | 'small'
  hint?: string
}) {
  const Comp = asChild ? Slot.Root : 'button'
  const control = (
    <Comp
      type="button"
      aria-label={hint}
      className={button({ variant, size, className })}
      {...props}
    />
  )
  return hint ? (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{control}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="ps-tooltip">
          {hint}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  ) : (
    control
  )
}

export function Menu({
  trigger,
  children,
  align = 'start',
}: {
  trigger: ReactNode
  children: ReactNode
  align?: 'start' | 'end'
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="ps-menu" sideOffset={6} align={align} collisionPadding={8}>
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
export function Item({
  children,
  shortcut,
  disabled,
  action,
}: {
  children: ReactNode
  shortcut?: string
  disabled?: boolean
  action: () => void
}) {
  return (
    <DropdownMenu.Item className="ps-item" onSelect={action} disabled={disabled}>
      {children}
      {shortcut && <kbd>{shortcut}</kbd>}
    </DropdownMenu.Item>
  )
}
export function Divider() {
  return <DropdownMenu.Separator className="ps-divider" />
}
