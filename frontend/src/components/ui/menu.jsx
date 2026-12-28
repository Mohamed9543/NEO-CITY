import { DropdownMenu as M, Popover as P } from 'radix-ui';
import { cn } from '@/lib/cn.js';

const surface = 'z-50 origin-(--radix-popper-transform-origin) animate-pop rounded-lg border border-line-strong bg-surface shadow-pop';

export function Menu({ trigger, items, header, align = 'end' }) {
  return (
    <M.Root>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content align={align} sideOffset={6} collisionPadding={8} className={cn(surface, 'min-w-48 p-1')}>
          {header && <><div className="px-2.5 py-2">{header}</div><M.Separator className="mx-1 mb-1 h-px bg-line-strong" /></>}
          {items.filter(Boolean).map(({ label, icon: Icon, onSelect, danger, disabled }) => (
            <M.Item key={label} onSelect={onSelect} disabled={disabled} className={cn('flex h-8.5 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-base outline-none data-disabled:pointer-events-none data-disabled:opacity-45 data-highlighted:bg-raised pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:text-muted', danger && 'text-[#ff8a99] [&_svg]:text-[#ff8a99]')}>
              {Icon && <Icon aria-hidden />}{label}
            </M.Item>
          ))}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

export function Popover({ trigger, children, align = 'end', side, className, ...props }) {
  return (
    <P.Root {...props}>
      <P.Trigger asChild>{trigger}</P.Trigger>
      <P.Portal><P.Content align={align} side={side} sideOffset={8} collisionPadding={8} className={cn(surface, 'max-h-(--radix-popover-content-available-height) overflow-y-auto focus:outline-none', className)}>{children}</P.Content></P.Portal>
    </P.Root>
  );
}
