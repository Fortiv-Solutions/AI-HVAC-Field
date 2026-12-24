import { Component, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { DropdownMenu, Dialog as RDialog, Popover as RPopover, Tooltip as RTooltip } from 'radix-ui'
import { Check, Search, X, type LucideIcon } from 'lucide-react'
import { cx, initials } from '@/lib/format'

/* ---------- actions ---------- */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger'; small?: boolean; icon?: LucideIcon; busy?: boolean; block?: boolean }
export function Button({ variant, small, icon: Icon, busy, block, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button type="button" className={cx('btn', variant && `btn-${variant}`, small && 'btn-s', block && 'btn-block', className)} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <span className="spin" /> : Icon ? <Icon size={15} strokeWidth={1.9} /> : null}
      {children}
    </button>
  )
}
export function IconButton({ icon: Icon, label, small, variant, tip = true, className, ...rest }: Omit<BtnProps, 'icon'> & { icon: LucideIcon; label: string; tip?: boolean }) {
  const b = (
    <button type="button" aria-label={label} className={cx('btn btn-icon', variant && `btn-${variant}`, small && 'btn-s', className)} {...rest}>
      <Icon size={16} strokeWidth={1.8} />
    </button>
  )
  return tip ? <Tip text={label}>{b}</Tip> : b
}
/** Merges its own props into the child, so the child's `className` must be a plain string, never a function. */
export function Tip({ text, side = 'top', children }: { text: string; side?: 'top' | 'right' | 'bottom'; children: ReactNode }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal><RTooltip.Content className="tooltip" side={side} sideOffset={7}>{text}</RTooltip.Content></RTooltip.Portal>
    </RTooltip.Root>
  )
}
export const TipProvider = RTooltip.Provider

export interface MenuEntry { label: string; note?: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean; disabled?: boolean; /** Set on every choice in a group; the chosen one gets a tick */ checked?: boolean }
export function Menu({ trigger, items, label, align = 'end' }: { trigger: ReactNode; items: (MenuEntry | { heading: string } | 'sep' | false | null)[]; label?: string; align?: 'start' | 'end' }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align={align} sideOffset={6} collisionPadding={12}>
          {label ? <DropdownMenu.Label className="menu-label">{label}</DropdownMenu.Label> : null}
          {items.map((it, i) => {
            if (!it) return null
            if (it === 'sep') return <DropdownMenu.Separator key={i} className="menu-sep" />
            if ('heading' in it) return <DropdownMenu.Label key={it.heading} className="menu-label">{it.heading}</DropdownMenu.Label>
            const Icon = it.icon
            if (it.checked !== undefined) return (
              <DropdownMenu.CheckboxItem key={it.label} className="menu-item" checked={it.checked} onSelect={it.onSelect}>
                <span className="grow">{it.label}{it.note ? <small>{it.note}</small> : null}</span><DropdownMenu.ItemIndicator><Check size={15} strokeWidth={2} /></DropdownMenu.ItemIndicator>
              </DropdownMenu.CheckboxItem>
            )
            return (
              <DropdownMenu.Item key={it.label} className={cx('menu-item', it.danger && 'bad')} disabled={it.disabled} onSelect={it.onSelect}>
                {Icon ? <Icon size={15} strokeWidth={1.8} /> : null}{it.label}
              </DropdownMenu.Item>
            )
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function Popover({ trigger, label, open, onOpenChange, children }: { trigger: ReactNode; label: string; open: boolean; onOpenChange: (o: boolean) => void; children: ReactNode }) {
  return (
    <RPopover.Root open={open} onOpenChange={onOpenChange}>
      <RPopover.Trigger asChild>{trigger}</RPopover.Trigger>
      <RPopover.Portal><RPopover.Content className="popover" aria-label={label} align="start" sideOffset={8} collisionPadding={12}>{children}</RPopover.Content></RPopover.Portal>
    </RPopover.Root>
  )
}

/* ---------- display ---------- */
export const Count = ({ n }: { n: number }) => <span className="count">{n}</span>
export const Tag = ({ tone, children }: { tone?: 'hot' | 'good'; children: ReactNode }) => <span className={cx('tag', tone)}>{children}</span>
export const Avatar = ({ name, tone, size = 34 }: { name: string; tone: number; size?: number }) => (
  <span className={`avatar tone-${tone}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">{initials(name)}</span>
)
export const Headline = ({ fact, rest }: { fact: string; rest?: string }) => <h1 className="headline">{fact}{rest ? <> <span>{rest}</span></> : null}</h1>
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children ? <p>{children}</p> : null}{action}</div>
}
/** For a page or section the signed-in role may not open. */
export const NoAccess = ({ what, who }: { what: string; who: string }) => <Empty title={`${what} not part of your role`}>Ask {who} if you need them.</Empty>
export function PageSkeleton() {
  return (
    <div className="page" role="status" aria-label="Loading">
      <div className="skel" style={{ width: 'min(300px, 70%)', height: 30 }} />
      <div className="skel" style={{ width: 'min(420px, 90%)', height: 30, marginTop: 10 }} />
      <div className="stack" style={{ marginTop: 48, gap: 10 }}>{Array.from({ length: 7 }, (_, i) => <div key={i} className="skel" style={{ height: 48 }} />)}</div>
    </div>
  )
}
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidUpdate(prev: { resetKey?: string }) { if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false }) }
  render() {
    if (!this.state.failed) return this.props.children
    return <Empty title="This page could not be drawn" action={<Button variant="primary" onClick={() => location.reload()}>Reload</Button>}>Your records are safe. Reload to try again.</Empty>
  }
}

/* ---------- inputs ---------- */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  )
}
export function SearchField({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={cx('search', className)}>
      <Search size={15} strokeWidth={1.8} />
      <input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}
export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (p: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string; className: string }) => ReactNode }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, className: 'input', 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? `${id}-d` : undefined })}
      {error ? <span className="field-error" id={`${id}-d`} role="alert">{error}</span> : hint ? <span className="field-hint" id={`${id}-d`}>{hint}</span> : null}
    </div>
  )
}
/** Keeps what was typed, commits whole dollars. */
export function MoneyInput({ value, onChange, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <input inputMode="numeric" value={text ?? String(value)} onFocus={(e) => e.target.select()} onBlur={() => setText(null)} {...rest}
    onChange={(e) => { const t = e.target.value.replace(/[^\d]/g, '').slice(0, 7); setText(t); onChange(Number(t || 0)) }} />
}

/* ---------- layers ---------- */
interface LayerProps { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; foot?: ReactNode; size?: 'slim' | 'wide' }
export function Dialog({ open, onClose, title, description, children, foot, size }: LayerProps) {
  return (
    <RDialog.Root open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <RDialog.Portal>
        <RDialog.Overlay className="scrim" />
        <RDialog.Content className={cx('dialog', size && `dialog-${size}`)} {...(description ? {} : { 'aria-describedby': undefined })}>
          <div className="dialog-head">
            <div className="grow"><RDialog.Title asChild><h2>{title}</h2></RDialog.Title>{description ? <RDialog.Description>{description}</RDialog.Description> : null}</div>
            <RDialog.Close asChild><IconButton icon={X} label="Close" variant="ghost" small tip={false} /></RDialog.Close>
          </div>
          <div className="dialog-body">{children}</div>
          {foot ? <div className="dialog-foot">{foot}</div> : null}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <RDialog.Root open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <RDialog.Portal>
        <RDialog.Overlay className="scrim" />
        <RDialog.Content className="sheet" aria-describedby={undefined}><RDialog.Title className="sr">{title}</RDialog.Title>{children}</RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}
