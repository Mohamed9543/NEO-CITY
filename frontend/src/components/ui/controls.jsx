import { Slider as S, Switch as W, Tabs as T, ToggleGroup } from 'radix-ui';
import { cn } from '@/lib/cn.js';

export function Slider({ label, value, onChange, onCommit, min = 0, max = 100, step = 1, format = String, className, ...props }) {
  return (
    <S.Root className={cn('relative flex h-5 w-full touch-none items-center select-none pointer-coarse:h-11', className)} value={[value]} min={min} max={max} step={step} onValueChange={([v]) => onChange?.(v)} onValueCommit={([v]) => onCommit?.(v)} {...props}>
      <S.Track className="relative h-1 grow rounded-full bg-line-strong"><S.Range className="absolute h-full rounded-full bg-primary" /></S.Track>
      <S.Thumb aria-label={label} aria-valuetext={format(value)} className="block size-4 rounded-full border-2 border-primary bg-bg shadow-md transition-transform hover:scale-115 disabled:opacity-50" />
    </S.Root>
  );
}

export function Switch({ label, checked, onChange, ...props }) {
  return (
    <W.Root aria-label={label} checked={checked} onCheckedChange={onChange} className="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors after:absolute after:-inset-3 disabled:opacity-45 data-[state=checked]:bg-primary" {...props}>
      <W.Thumb className="block size-4 translate-x-0.5 rounded-full bg-text transition-transform duration-150 data-[state=checked]:translate-x-4.5 data-[state=checked]:bg-bg" />
    </W.Root>
  );
}

// One choice from a few, always visible.
export function Segmented({ label, value, onChange, options, className, size = 'md' }) {
  return (
    <ToggleGroup.Root type="single" aria-label={label} value={String(value)} onValueChange={(v) => v && onChange(v)} className={cn('inline-flex rounded-md border border-line-strong bg-bg/60 p-0.5', className)}>
      {options.map((o) => (
        <ToggleGroup.Item key={o.value} value={String(o.value)} aria-label={o.ariaLabel} disabled={o.disabled} className={cn('flex flex-1 items-center justify-center gap-1.5 rounded-sm px-2.5 font-medium whitespace-nowrap text-muted transition-colors hover:text-text disabled:opacity-45 data-[state=on]:bg-raised data-[state=on]:text-text pointer-coarse:h-10 [&_svg]:size-4', size === 'sm' ? 'h-6.5 text-xs' : 'h-7.5 text-sm')}>
          {o.icon && <o.icon aria-hidden />}{o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

export function Tabs({ value, onChange, tabs, label, children }) {
  return (
    <T.Root value={value} onValueChange={onChange}>
      <T.List aria-label={label} className="flex gap-5 overflow-x-auto border-b">
        {tabs.map((t) => (
          <T.Trigger key={t.value} value={t.value} className="-mb-px h-10 border-b-2 border-transparent text-base font-medium whitespace-nowrap text-muted transition-colors hover:text-text focus-visible:-outline-offset-2 data-[state=active]:border-primary data-[state=active]:text-text pointer-coarse:h-11">{t.label}</T.Trigger>
        ))}
      </T.List>
      <T.Content key={value} value={value} className="pt-4 focus-visible:outline-offset-4">{children}</T.Content>
    </T.Root>
  );
}
