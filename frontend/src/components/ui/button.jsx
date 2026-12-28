import { cva } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/cn.js';
import { Tooltip } from './tooltip.jsx';

const styles = cva(
  'relative inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 select-none active:translate-y-px disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-bg hover:bg-[#4fe0ff]',
        outline: 'border border-line-strong bg-surface text-text hover:border-muted/60 hover:bg-raised',
        ghost: 'text-muted hover:bg-raised hover:text-text aria-pressed:bg-raised aria-pressed:text-primary',
        danger: 'border border-danger/50 bg-danger/12 text-[#ff8a99] hover:bg-danger/20',
        ai: 'bg-ai text-bg hover:bg-[#b39bff]',
      },
      size: { sm: 'h-8 px-2.5 text-sm', md: 'h-9 px-3.5 text-base', lg: 'h-11 px-5 text-lg', icon: 'size-9', 'icon-sm': 'size-8' },
    },
    defaultVariants: { variant: 'outline', size: 'md' },
  },
);

export function Button({ variant, size, asChild, busy, className, children, disabled, type = 'button', ...props }) {
  const Tag = asChild ? Slot.Root : 'button';
  if (asChild) return <Tag className={cn(styles({ variant, size }), className)} {...props}>{children}</Tag>;
  return (
    <Tag type={type} className={cn(styles({ variant, size }), className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </Tag>
  );
}

export function IconButton({ label, icon: Icon, side, size = 'icon', variant = 'ghost', ...props }) {
  return (
    <Tooltip content={label} side={side}>
      <Button variant={variant} size={size} aria-label={label} {...props}><Icon aria-hidden /></Button>
    </Tooltip>
  );
}
