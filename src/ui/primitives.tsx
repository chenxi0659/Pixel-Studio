import { cva } from 'class-variance-authority'
import { Slot, DropdownMenu, Tooltip } from 'radix-ui'
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
} from 'react'

// A brief hover must not replace the keyboard hint. Keep one cancellable
// timer per editor, separate from the button currently described by Radix.
type SetHint = (open: boolean) => void
function createHints() {
  let active: SetHint | undefined
  let pending: { target: SetHint; timer: number } | undefined
  function cancelPending() {
    if (pending) window.clearTimeout(pending.timer)
    pending = undefined
  }
  function show(target: SetHint) {
    cancelPending()
    if (active === target) return
    active?.(false)
    active = target
    target(true)
  }
  return {
    show,
    cancelPending,
    hover(target: SetHint) {
      cancelPending()
      if (active !== target) pending = { target, timer: window.setTimeout(() => show(target), 350) }
    },
    hide(target: SetHint) {
      if (pending?.target === target) cancelPending()
      if (active !== target) return
      active = undefined
      target(false)
    },
  }
}
const Hints = createContext(createHints())

export function HintProvider({ children }: { children: ReactNode }) {
  const [hints] = useState(createHints)
  useEffect(() => {
    const cancel = hints.cancelPending
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel()
    }
    document.addEventListener('focusin', cancel, true)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('focusin', cancel, true)
      document.removeEventListener('keydown', escape, true)
      cancel()
    }
  }, [hints])
  return (
    <Hints.Provider value={hints}>
      <Tooltip.Provider disableHoverableContent>{children}</Tooltip.Provider>
    </Hints.Provider>
  )
}

function Hint({ children, label }: { children: ReactNode; label: string }) {
  const hints = useContext(Hints)
  const [open, setOpen] = useState(false)
  useEffect(() => () => hints.hide(setOpen), [hints])
  const hide = () => hints.hide(setOpen)
  return (
    <Tooltip.Root open={open} onOpenChange={(next) => (next ? hints.show(setOpen) : hide())}>
      <Tooltip.Trigger
        asChild
        // Suppress Radix's second timer, including after Escape within the same button.
        onPointerMove={(event) => event.preventDefault()}
        onPointerEnter={(event) => {
          if (!event.buttons && event.pointerType !== 'touch') hints.hover(setOpen)
        }}
        onPointerLeave={hide}
        onPointerDown={hide}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="ps-tooltip">
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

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
  return hint ? <Hint label={hint}>{control}</Hint> : control
}

// Radix synthesizes a click when a press ends over a different menu item.
export function guardMenuRelease(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary) event.stopPropagation()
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
        <DropdownMenu.Content
          className="ps-menu"
          sideOffset={6}
          align={align}
          collisionPadding={8}
          onPointerUpCapture={guardMenuRelease}
        >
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
