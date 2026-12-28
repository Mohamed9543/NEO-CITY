import { useId } from 'react';
import { cn } from '@/lib/cn.js';

export function Panel({ title, note, actions, className, bodyClassName, children, as: Tag = 'section' }) {
  const id = useId();
  return (
    <Tag aria-labelledby={title ? id : undefined} className={cn('flex min-w-0 flex-col rounded-lg border bg-panel', className)}>
      {title && (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2">
          <div className="min-w-0"><h2 id={id} className="font-semibold">{title}</h2>{note && <p className="text-sm text-muted">{note}</p>}</div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('min-h-0 flex-1', bodyClassName)}>{children}</div>
    </Tag>
  );
}

export function PageHeader({ title, description, actions }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
      <div className="min-w-0"><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{description && <p className="mt-0.5 max-w-[70ch] text-muted">{description}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

// Label and value pairs.
export function Facts({ items, className }) {
  return (
    <dl className={cn('grid grid-cols-[auto_1fr] gap-x-6 gap-y-2', className)}>
      {items.filter((i) => i && i[1] !== undefined && i[1] !== null).map(([k, v]) => (
        <div key={k} className="col-span-2 grid grid-cols-subgrid"><dt className="text-muted">{k}</dt><dd className="num text-right font-medium break-words">{v}</dd></div>
      ))}
    </dl>
  );
}
