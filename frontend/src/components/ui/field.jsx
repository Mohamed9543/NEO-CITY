import { ChevronDown, Search } from 'lucide-react';
import { useId } from 'react';
import { cn } from '@/lib/cn.js';

const control = 'h-9 w-full rounded-md border border-line-strong bg-bg/60 px-3 text-base text-text transition-colors hover:border-muted/60 focus-visible:border-primary focus-visible:outline-1 focus-visible:outline-offset-0 disabled:opacity-50 aria-invalid:border-danger pointer-coarse:h-11 pointer-coarse:text-lg';

// Label, hint and error are tied to the control for assistive technology.
export function Field({ label, hint, error, className, children }) {
  const id = useId();
  const describedBy = error || hint ? `${id}-note` : undefined;
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-text">{label}</label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {(error || hint) && <p id={describedBy} role={error ? 'alert' : undefined} className={cn('text-sm', error ? 'text-[#ff8a99]' : 'text-muted')}>{error || hint}</p>}
    </div>
  );
}
export const Input = ({ className, ...props }) => <input className={cn(control, className)} {...props} />;
export const Textarea = ({ className, ...props }) => <textarea className={cn(control, 'h-auto min-h-20 py-2', className)} {...props} />;

export function Select({ options, placeholder, className, value, onChange, ...props }) {
  return (
    <span className={cn('relative block', className)}>
      <select className={cn(control, 'appearance-none truncate pr-8 [&>option]:bg-surface')} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
    </span>
  );
}

export function SearchInput({ label, className, ...props }) {
  return (
    <span className={cn('relative block', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <Input type="search" aria-label={label} placeholder={label} className="pl-8.5" autoComplete="off" {...props} />
    </span>
  );
}
